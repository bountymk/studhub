from time import time
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api import tests as tests_api
from app.main import app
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
    job_id = str(uuid4())
    worker_task.backend.store_result(job_id, {"deadline": time() + 15}, state="QUEUED")
    with TestClient(app) as client:
        assert client.get(f"/v1/tests/jobs/{job_id}").json()["status"] == "queued"
        worker_task.backend.store_result(job_id, {"deadline": time() + 15}, state="RUNNING")
        assert client.get(f"/v1/tests/jobs/{job_id}").json()["status"] == "running"
        worker_task.backend.store_result(job_id, {"deadline": time() - 1}, state="RUNNING")
        response = client.get(f"/v1/tests/jobs/{job_id}")
        assert response.json()["error"]["code"] == "generation_timeout"
        assert client.get(f"/v1/tests/jobs/{uuid4()}").status_code == 404


def test_expired_job_does_not_enter_generation(worker_task, monkeypatch):
    def unexpected(*args, **kwargs):
        pytest.fail("Generation was called after the job expired")

    monkeypatch.setattr("app.tasks.generation.generate_test", unexpected)
    job_id = str(uuid4())
    result = worker_task.apply(args=(b"data", "document.txt", {}, time() - 1), task_id=job_id).get()
    assert result["status"] == "failed"
    assert result["error"]["code"] == "generation_timeout"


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
