from collections import Counter
from time import monotonic
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.api import tests as tests_api
from app.core.config import get_settings
from app.main import create_app
from app.schemas.test_generation import TestGenerationOptions
from app.services.tests import generate_test
from tests.test_test_generation import StubQuestions


@pytest.mark.parametrize(
    "types",
    [
        ["single"],
        ["multiple"],
        ["matching"],
        ["single", "multiple"],
        ["single", "multiple", "matching"],
    ],
)
def test_sync_generation_without_queue(settings, monkeypatch, types):
    from app.services import tests as service

    class Provider(StubQuestions):
        def close(self):
            pass

    def no_queue(*args, **kwargs):
        pytest.fail("Synchronous generation must not access Celery or Redis")

    monkeypatch.setattr(tests_api, "_generation_task", no_queue)
    monkeypatch.setattr(service, "DeepSeekProvider", lambda settings: Provider())
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    test_id, material_id = uuid4(), uuid4()
    with TestClient(app) as client:
        response = client.post(
            "/v1/tests/generate/batch",
            data={
                "test_id": str(test_id),
                "material_ids": [str(material_id)],
                "source_urls": [f"https://studyhub.example/materials/{material_id}/file"],
                "count": "7",
                "types": types,
            },
            files=[
                (
                    "files",
                    ("lecture.txt", b"Transactions isolate database operations.", "text/plain"),
                )
            ],
        )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["id"] == str(test_id)
    assert result["metadata"]["material_ids"] == [str(material_id)]
    assert len(result["questions"]) == 7
    assert {q["type"] for q in result["questions"]} == set(types)


@pytest.mark.parametrize("extension", ["txt", "pdf", "docx"])
def test_sync_batch_parses_real_documents(settings, monkeypatch, extension):
    from pathlib import Path

    from app.services import tests as service

    class Provider(StubQuestions):
        def close(self):
            pass

    monkeypatch.setattr(service, "DeepSeekProvider", lambda settings: Provider())
    fixture = next((Path(__file__).parent / "fixtures/documents").glob(f"*.{extension}"))
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    ids = [str(uuid4()), str(uuid4())]
    with TestClient(app) as client:
        response = client.post(
            "/v1/tests/generate/batch",
            data={
                "test_id": str(uuid4()),
                "material_ids": ids,
                "source_urls": [f"https://studyhub.example/materials/{i}/file" for i in ids],
                "count": "5",
                "types": ["single"],
            },
            files=[
                ("files", (fixture.name, fixture.read_bytes())),
                ("files", ("extra.txt", b"A transaction is atomic.")),
            ],
        )
    assert response.status_code == 200, response.text
    assert response.json()["metadata"]["material_ids"] == ids


def test_sync_rejects_mismatched_selection_before_generation(settings, monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("Invalid selection must not reach generation")

    monkeypatch.setattr(tests_api, "generate_test_from_materials", forbidden)
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    with TestClient(app) as client:
        result = client.post(
            "/v1/tests/generate/batch",
            data={
                "test_id": str(uuid4()),
                "material_ids": [str(uuid4()), str(uuid4())],
                "source_urls": ["https://studyhub.example/material"],
            },
            files=[("files", ("lecture.txt", b"Lecture text"))],
        )
    assert result.status_code == 422


@pytest.mark.parametrize(
    "types",
    [
        ["single"],
        ["multiple"],
        ["matching"],
        ["single", "multiple"],
        ["single", "matching"],
        ["multiple", "matching"],
        ["single", "multiple", "matching"],
    ],
)
def test_only_requested_question_types_are_generated(settings, types):
    options = TestGenerationOptions(
        material_id=uuid4(),
        source_url="https://studyhub.example/materials/source",
        count=7,
        types=types,
    )
    result = generate_test(
        b"Transactions isolate database operations.",
        "lecture.txt",
        test_id=uuid4(),
        options=options,
        settings=settings,
        deadline=monotonic() + 20,
        provider=StubQuestions(),
    )
    assert len(result.questions) == 7
    assert set(question.type for question in result.questions) == set(types)
    counts = Counter(question.type for question in result.questions)
    assert max(counts.values()) - min(counts.values()) <= 1
    assert result.metadata.generation.parameters["types"] == types


@pytest.mark.parametrize("types", [[], ["single", "single"], ["essay"]])
def test_invalid_type_selection_is_rejected(types):
    with pytest.raises(ValidationError):
        TestGenerationOptions(
            material_id=uuid4(),
            source_url="https://studyhub.example/materials/source",
            types=types,
        )


@pytest.mark.parametrize("batch", [False, True])
def test_types_are_forwarded_from_http(settings, monkeypatch, batch):
    seen = []

    def enqueue(data, filename, options, deadline):
        seen.append(options.types)
        return tests_api.JobPending(job_id=uuid4(), status="queued")

    monkeypatch.setattr(tests_api, "enqueue_test", enqueue)
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    data = {"types": ["single", "multiple"]}
    if batch:
        data.update(material_ids=[str(uuid4())], source_urls=["https://studyhub.example/source"])
    else:
        data.update(material_id=str(uuid4()), source_url="https://studyhub.example/source")
    with TestClient(app) as client:
        response = client.post(
            "/v1/tests/jobs/batch" if batch else "/v1/tests/jobs",
            data=data,
            files={"files" if batch else "file": ("source.txt", b"Source text.")},
        )
        assert response.status_code == 202
        data["types"] = ["single", "single"]
        assert (
            client.post(
                "/v1/tests/jobs/batch" if batch else "/v1/tests/jobs",
                data=data,
                files={"files" if batch else "file": ("source.txt", b"Source text.")},
            ).status_code
            == 422
        )
    assert seen == [["single", "multiple"]]
