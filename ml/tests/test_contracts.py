import copy
import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from pydantic import ValidationError

from app.schemas.documents import DocumentAnalysis
from app.schemas.export import SCHEMA_DIRECTORY, contracts
from app.schemas.tests import TestDocument
from app.services.storage import AnalysisStore

EXAMPLE = Path(__file__).resolve().parents[1] / "schemas/examples/test.v1.json"


@pytest.fixture
def test_payload():
    return json.loads(EXAMPLE.read_text(encoding="utf-8"))


def validator():
    schema = contracts()["test.v1.schema.json"]
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=FormatChecker())


def test_schema_artifacts_match_models():
    for filename, schema in contracts().items():
        Draft202012Validator.check_schema(schema)
        assert json.loads((SCHEMA_DIRECTORY / filename).read_text(encoding="utf-8")) == schema


def test_example_validates_and_roundtrips(test_payload):
    validator().validate(test_payload)
    document = TestDocument.model_validate(test_payload)
    encoded = document.model_dump_json()
    validator().validate(json.loads(encoded))
    assert TestDocument.model_validate_json(encoded) == document


def test_document_analysis_example_is_valid_and_clearly_synthetic(tmp_path):
    payload = json.loads(
        (SCHEMA_DIRECTORY / "examples/document-analysis.v1.json").read_text(encoding="utf-8")
    )
    schema = contracts()["document-analysis.v1.schema.json"]
    Draft202012Validator(schema, format_checker=FormatChecker()).validate(payload)
    result = DocumentAnalysis.model_validate(payload)
    assert result.generation.provider == "manual-example"
    assert result.summary.word_count == len(result.summary.content.split())
    store = AnalysisStore(tmp_path)
    store.save(result)
    assert store.load(result.id) == result


@pytest.mark.parametrize(
    "change",
    [
        lambda p: p.update(schema_version="2.0"),
        lambda p: p.update(id="not-a-uuid"),
        lambda p: p.update(questions=[]),
        lambda p: p.update(unknown=True),
        lambda p: p["metadata"].update(created_at="2026-10-30T08:00:00"),
        lambda p: p["questions"][0].update(type="unsupported"),
        lambda p: p["questions"][0].update(correct_answer_ids=["a", "b"]),
        lambda p: p["questions"][0].update(correct_answer_ids=[]),
        lambda p: p["questions"][0].update(explanation="   "),
        lambda p: p["questions"][1].update(correct_answer_ids=["a"]),
        lambda p: p["questions"][1].update(correct_answer_ids=["a", "a"]),
    ],
)
def test_schema_and_model_reject_bad_structure(test_payload, change):
    change(test_payload)
    assert list(validator().iter_errors(test_payload))
    with pytest.raises(ValidationError):
        TestDocument.model_validate(test_payload)


@pytest.mark.parametrize("issue", ["missing_option", "duplicate_option", "duplicate_question"])
def test_semantic_validation(test_payload, issue):
    if issue == "missing_option":
        test_payload["questions"][0]["correct_answer_ids"] = ["absent"]
    elif issue == "duplicate_option":
        test_payload["questions"][0]["options"][1]["id"] = "a"
    else:
        test_payload["questions"].append(copy.deepcopy(test_payload["questions"][0]))
    # Cross-object ID references cannot be expressed in standard JSON Schema.
    validator().validate(test_payload)
    with pytest.raises(ValidationError):
        TestDocument.model_validate(test_payload)


def test_namespaced_extensions_allow_future_generation_metadata(test_payload):
    test_payload["extensions"] = {"studyhub.adaptive": {"enabled": True, "revision": 2}}
    test_payload["metadata"]["generation"]["kind"] = "adaptive_practice"
    validator().validate(test_payload)
    assert TestDocument.model_validate(test_payload).extensions["studyhub.adaptive"]["enabled"]
