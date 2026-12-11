from time import monotonic, time
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api import tests as tests_api
from app.core.errors import generation_timeout
from app.main import app
from app.services.tests import GENERATION_SECONDS
from tests.conftest import make_pdf
from tests.test_test_generation import StubQuestions


@pytest.fixture
def worker_task(monkeypatch):
    from celery import Celery

    from app.tasks import generation

    fake_queue = Celery(
        "test_queue",
        broker="memory://",
        backend="cache+memory://",
        task_always_eager=True,
        task_store_eager_result=True,
        set_as_current=False,
    )
    task = fake_queue.task(bind=True, name="test.generate_test", shared=False)(
        generation.generate_test_job.run.__func__
    )
    monkeypatch.setattr(tests_api, "_generation_task", lambda: task)
    monkeypatch.setattr("app.services.tests.DeepSeekProvider", lambda settings: StubQuestions())
    monkeypatch.setattr(StubQuestions, "close", lambda self: None, raising=False)
    yield task
    fake_queue.close()


def test_job_submission_and_polling(worker_task):
    material = str(uuid4())
    with TestClient(app) as client:
        accepted = client.post(
            "/v1/tests/jobs",
            files={
                "file": ("lecture.txt", b"Transactions isolate concurrent database operations.")
            },
            data={
                "material_id": material,
                "source_url": "https://studyhub.example/materials/lecture",
                "count": 5,
            },
        )
        assert accepted.status_code == 202
        job_id = accepted.json()["job_id"]
        assert accepted.json()["status"] == "queued"
        response = client.get(f"/v1/tests/jobs/{job_id}")
    assert response.status_code == 200
    assert response.json()["status"] == "succeeded"
    assert response.json()["test"]["id"] == job_id
    assert response.json()["test"]["metadata"]["material_id"] == material
    assert len(response.json()["test"]["questions"]) == 5


def test_queue_states_and_missing_id(worker_task):
    assert GENERATION_SECONDS == 30
    job_id = str(uuid4())
    worker_task.backend.store_result(job_id, {"deadline": time() + GENERATION_SECONDS}, "QUEUED")
    with TestClient(app) as client:
        assert client.get(f"/v1/tests/jobs/{job_id}").json()["status"] == "queued"
        worker_task.backend.store_result(
            job_id, {"deadline": time() + GENERATION_SECONDS}, "RUNNING"
        )
        assert client.get(f"/v1/tests/jobs/{job_id}").json()["status"] == "running"
        worker_task.backend.store_result(job_id, {"deadline": time() - 1}, state="RUNNING")
        response = client.get(f"/v1/tests/jobs/{job_id}")
        assert response.json()["error"]["code"] == "TIMEOUT_EXCEEDED"
        assert response.json()["retryable"] is True
        assert client.get(f"/v1/tests/jobs/{uuid4()}").status_code == 404


def test_expired_job_does_not_enter_generation(worker_task, monkeypatch):
    def unexpected(*args, **kwargs):
        pytest.fail("Generation was called after the job expired")

    monkeypatch.setattr("app.tasks.generation.generate_test", unexpected)
    job_id = str(uuid4())
    result = worker_task.apply(args=(b"data", "document.txt", {}, time() - 1), task_id=job_id).get()
    assert result["status"] == "failed"
    assert result["error"]["code"] == "TIMEOUT_EXCEEDED"


def test_job_reports_parser_error(worker_task):
    with TestClient(app) as client:
        accepted = client.post(
            "/v1/tests/jobs",
            files={"file": ("lecture.exe", b"invalid")},
            data={"material_id": str(uuid4()), "source_url": "https://studyhub.example/lecture"},
        )
        response = client.get(f"/v1/tests/jobs/{accepted.json()['job_id']}")
    assert response.status_code == 200
    assert response.json()["error"]["code"] == "unsupported_format"


def test_batch_uses_only_selected_materials_and_can_resubmit_after_timeout(
    worker_task, monkeypatch
):
    class FailOnce(StubQuestions):
        def generate_questions(self, excerpts, *, counts, difficulty, deadline):
            attempts.append((dict(excerpts), counts, difficulty))
            assert 0 < deadline - monotonic() <= GENERATION_SECONDS
            if len(attempts) == 1:
                raise generation_timeout()
            result = super().generate_questions(
                excerpts, counts=counts, difficulty=difficulty, deadline=deadline
            )
            result["questions"][-1]["source_id"] = next(reversed(excerpts))
            return result

    attempts = []
    monkeypatch.setattr("app.services.tests.DeepSeekProvider", lambda settings: FailOnce())
    ids = [str(uuid4()), str(uuid4())]
    urls = ["https://studyhub.example/tcp", "https://studyhub.example/sql"]
    files = [
        ("files", ("tcp.pdf", make_pdf("TCP provides reliable delivery."))),
        ("files", ("sql.txt", b"SQL operates on relational data.")),
    ]
    data = {"material_ids": ids, "source_urls": urls, "count": 5, "difficulty": "hard"}
    with TestClient(app) as client:
        first = client.post("/v1/tests/jobs/batch", data=data, files=files)
        assert first.status_code == 202, first.text
        failed = client.get(f"/v1/tests/jobs/{first.json()['job_id']}").json()
        assert failed["status"] == "failed"
        assert failed["error"]["code"] == "TIMEOUT_EXCEEDED"
        assert failed["retryable"] is True
        second = client.post("/v1/tests/jobs/batch", data=data, files=files)
        assert second.status_code == 202, second.text
        assert first.json()["job_id"] != second.json()["job_id"]
        completed = client.get(f"/v1/tests/jobs/{second.json()['job_id']}").json()

    assert completed["status"] == "succeeded", completed
    assert len(attempts) == 2
    assert attempts[0] == attempts[1]
    assert list(attempts[0][0].values()) == [
        "TCP provides reliable delivery.",
        "SQL operates on relational data.",
    ]
    assert attempts[0][1:] == ({"single": 2, "multiple": 2, "matching": 1}, "hard")
    assert completed["test"]["metadata"]["material_ids"] == ids
    assert completed["test"]["metadata"]["material_id"] is None
    questions = completed["test"]["questions"]
    first_section, last_section = [questions[index]["source"]["section"] for index in (0, -1)]
    assert first_section["id"] != last_section["id"]
    assert first_section["material_id"] == ids[0]
    assert first_section["url"] == urls[0] + "#page=1"
    assert first_section["page_number"] == 1
    assert last_section["material_id"] == ids[1]
    assert last_section["url"] == urls[1] + "#section-1"


@pytest.mark.parametrize("batch", [False, True])
def test_scan_returns_no_text_layer_without_model_call(worker_task, monkeypatch, batch):
    def unexpected(*args, **kwargs):
        pytest.fail("The model was configured for an unreadable scan")

    monkeypatch.setattr("app.services.tests.DeepSeekProvider", unexpected)
    material_id = str(uuid4())
    source_url = "https://studyhub.example/scan"
    with TestClient(app) as client:
        accepted = client.post(
            "/v1/tests/jobs/batch" if batch else "/v1/tests/jobs",
            files={"files" if batch else "file": ("scan.pdf", make_pdf(blank=True))},
            data=(
                {"material_ids": [material_id], "source_urls": [source_url]}
                if batch
                else {"material_id": material_id, "source_url": source_url}
            ),
        )
        assert accepted.status_code == 202, accepted.text
        response = client.get(f"/v1/tests/jobs/{accepted.json()['job_id']}")
    assert response.status_code == 200
    assert response.json()["error"]["code"] == "NO_TEXT_LAYER"
    assert "текстового слоя" in response.json()["error"]["message"]
    assert response.json()["retryable"] is False


def test_batch_rejects_duplicate_ids_and_extra_unselected_file(worker_task):
    material_id = str(uuid4())
    urls = ["https://studyhub.example/one", "https://studyhub.example/two"]
    files = [("files", ("one.txt", b"abc")), ("files", ("two.txt", b"def"))]
    with TestClient(app) as client:
        duplicate = client.post(
            "/v1/tests/jobs/batch",
            data={"material_ids": [material_id, material_id], "source_urls": urls},
            files=files,
        )
        extra = client.post(
            "/v1/tests/jobs/batch",
            data={"material_ids": [material_id], "source_urls": urls[:1]},
            files=files,
        )
    assert duplicate.status_code == extra.status_code == 422
    assert duplicate.json()["error"]["code"] == "invalid_request"
    assert extra.json()["error"]["code"] == "invalid_material_selection"


def test_job_errors_and_batch_multipart_are_described_in_swagger():
    with TestClient(app) as client:
        spec = client.get("/openapi.json").json()
        bad = client.post("/v1/tests/jobs/batch")
    assert bad.status_code == 422
    assert set(bad.json()) == {"error"}
    paths = spec["paths"]
    batch = paths["/v1/tests/jobs/batch"]["post"]
    ref = batch["requestBody"]["content"]["multipart/form-data"]["schema"]["$ref"]
    body = spec["components"]["schemas"][ref.split("/")[-1]]
    assert set(body["required"]) == {"files", "material_ids", "source_urls"}
    assert body["properties"]["material_ids"]["items"]["format"] == "uuid"
    for path, method, status in [
        ("/v1/tests/jobs", "post", "422"),
        ("/v1/tests/jobs/batch", "post", "422"),
        ("/v1/tests/jobs/{job_id}", "get", "404"),
        ("/v1/tests/review", "post", "422"),
    ]:
        schema = paths[path][method]["responses"][status]["content"]["application/json"]["schema"]
        assert schema["$ref"].endswith("/ErrorResponse")
    assert spec["components"]["schemas"]["JobFailed"]["properties"]["retryable"]["readOnly"]
