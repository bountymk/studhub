from pathlib import Path
from time import monotonic
from uuid import uuid4

import pytest
from jsonschema import Draft202012Validator, FormatChecker

from app.core.errors import MLServiceError
from app.schemas.export import contracts
from app.schemas.test_generation import TestGenerationOptions
from app.services.tests import generate_test

SOURCE_URL = "https://studyhub.example/materials/example"
SOURCE_TEXT = "Первичный ключ однозначно идентифицирует запись."


class StubQuestions:
    provider_name = "stub"
    model_name = "offline-test"

    def __init__(self):
        self.received = None

    def generate_questions(self, sections, *, counts, difficulty, deadline):
        self.received = sections, counts, difficulty
        section, text = next(iter(sections.items()))
        questions = []
        for kind, count in counts.items():
            for index in range(count):
                question = {
                    "id": f"{kind}-{index}",
                    "type": kind,
                    "prompt": f"Контрольный вопрос {index}",
                    "explanation": "Пояснение из учебного материала.",
                    "source": {"section_id": section, "quote": text.strip().splitlines()[0][:160]},
                }
                if kind == "matching":
                    question.update(
                        terms=[{"id": "t1", "text": "Термин 1"}, {"id": "t2", "text": "Термин 2"}],
                        definitions=[
                            {"id": "d2", "text": "Значение 2"},
                            {"id": "d1", "text": "Значение 1"},
                        ],
                        correct_pairs=[
                            {"term_id": "t1", "definition_id": "d1"},
                            {"term_id": "t2", "definition_id": "d2"},
                        ],
                    )
                else:
                    question.update(
                        options=[
                            {"id": "a", "text": "Вариант 1"},
                            {"id": "b", "text": "Вариант 2"},
                            {"id": "c", "text": "Вариант 3"},
                        ],
                        correct_answer_ids=["a"] if kind == "single" else ["a", "c"],
                    )
                questions.append(question)
        return {"questions": questions}


def build_test(settings, provider, data=None, filename="lecture.txt", **overrides):
    options = TestGenerationOptions(
        material_id=uuid4(),
        source_url=SOURCE_URL,
        count=5,
        difficulty="hard",
    )
    arguments = {
        "test_id": uuid4(),
        "options": options,
        "settings": settings,
        "deadline": monotonic() + 15,
        "provider": provider,
        **overrides,
    }
    return generate_test(data if data is not None else SOURCE_TEXT.encode(), filename, **arguments)


@pytest.mark.parametrize(
    "filename",
    sorted((Path(__file__).parent / "fixtures" / "documents").iterdir()),
    ids=lambda path: path.name,
)
def test_generation_contract_with_control_documents(settings, filename):
    provider = StubQuestions()
    result = build_test(settings, provider, filename.read_bytes(), filename.name)
    payload = result.model_dump(mode="json")
    validator = Draft202012Validator(
        contracts()["test.v2.schema.json"], format_checker=FormatChecker()
    )
    validator.validate(payload)
    sections, counts, difficulty = provider.received
    assert counts == {"single": 2, "multiple": 2, "matching": 1}
    assert len(result.questions) == 5
    assert difficulty == "hard"
    for question in result.questions:
        assert question.source.quote in sections[question.source.section.id]
        url = str(question.source.section.url)
        if filename.suffix == ".pdf":
            assert question.source.section.page is not None
            assert url == f"{SOURCE_URL}#page={question.source.section.page}"
        else:
            assert question.source.section.page is None
            assert url == f"{SOURCE_URL}#{question.source.section.id}"


@pytest.mark.parametrize(
    "mutation,code",
    [
        ("unknown_section", "invalid_citation"),
        ("invented_quote", "invalid_citation"),
        ("missing_questions", "invalid_question_counts"),
        ("unusable_document", "insufficient_source"),
        ("duplicate_definitions", "invalid_model_response"),
        ("missing_pair", "invalid_model_response"),
        ("open_input", "invalid_model_response"),
    ],
)
def test_reject_invalid_draft(settings, mutation, code):
    class BadProvider(StubQuestions):
        def generate_questions(self, *args, **kwargs):
            payload = super().generate_questions(*args, **kwargs)
            first, last = payload["questions"][0], payload["questions"][-1]
            if mutation == "unknown_section":
                first["source"]["section_id"] = "imaginary"
            elif mutation == "invented_quote":
                first["source"]["quote"] = "Полностью выдуманная цитата."
            elif mutation == "missing_questions":
                payload["questions"].pop()
            elif mutation == "unusable_document":
                payload["questions"] = []
            elif mutation == "duplicate_definitions":
                last["correct_pairs"][0]["definition_id"] = last["correct_pairs"][1][
                    "definition_id"
                ]
            elif mutation == "missing_pair":
                last["correct_pairs"].pop()
            elif mutation == "open_input":
                first["type"] = "open_input"
            return payload

    with pytest.raises(MLServiceError) as exc:
        build_test(settings, BadProvider())
    assert exc.value.code == code


def test_generation_ignores_expired_jobs(settings):
    provider = StubQuestions()
    with pytest.raises(MLServiceError) as exc:
        build_test(settings, provider, deadline=monotonic() - 1)
    assert exc.value.code == "generation_timeout"
    assert provider.received is None
