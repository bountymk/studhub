"""Integration checks against temporary PostgreSQL; artificial files and mock ML only."""

import json
import os
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from app.core import background_jobs as queue
from app.core import job_executor
from app.core.config import settings
from app.core.database import SessionLocal, engine
from app.models import (
    BackgroundJob,
    Material,
    Space,
    SpaceMaterial,
    SpaceSummary,
    Subject,
)
from sqlalchemy import delete, select, update

from tests.conftest import auth_header, make_token
from tests.test_summaries import ml_stub as ml_stub  # noqa: PLC0414 -- register pytest fixture
from tests.test_tests_api import ml as quiz_ml  # noqa: F401 -- register pytest fixture


@pytest.fixture
def data(tmp_path, monkeypatch):
    if engine is None:
        pytest.skip("DATABASE_URL required")
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(settings, "JOB_MAX_PENDING_PER_USER", 5)
    owner, other = uuid4(), uuid4()
    with SessionLocal() as db:
        subject = Subject(name=f"background-{uuid4()}")
        db.add(subject)
        db.flush()
        space = Space(user_id=owner, subject_id=subject.id, title="Synthetic jobs", is_public=False)
        foreign = Space(user_id=other, subject_id=subject.id, title="Foreign", is_public=True)
        db.add_all([space, foreign])
        db.flush()
        content = b"# SYNTHETIC LECTURE\nTransactions either commit or roll back.\n"
        identifier = uuid4()
        material = Material(
            id=identifier,
            user_id=owner,
            space_id=space.id,
            subject_id=subject.id,
            title="Synthetic lecture",
            is_public=False,
            file_type="txt",
            file_url=f"/materials/{identifier}/file",
            file_size_bytes=len(content),
        )
        db.add(material)
        db.commit()
        values = SimpleNamespace(
            owner=owner,
            other=other,
            space=space.id,
            foreign=foreign.id,
            material=material.id,
            subject=subject.id,
            folder=tmp_path,
            content=content,
        )
    (tmp_path / f"{identifier}.txt").write_bytes(content)
    try:
        yield values
    finally:
        with SessionLocal() as db:
            db.execute(delete(BackgroundJob).where(BackgroundJob.user_id.in_((owner, other))))
            db.execute(delete(Space).where(Space.user_id.in_((owner, other))))
            db.execute(delete(Material).where(Material.user_id.in_((owner, other))))
            db.execute(delete(Subject).where(Subject.id == values.subject))
            db.commit()


def headers(data, other=False):
    return auth_header(make_token(data.other if other else data.owner))


def start(client, data, kind="material_parse", *, other=False, **kwargs):
    path = {
        "material_parse": f"/api/v1/materials/{data.material}/parse-jobs",
        "summary": f"/api/v1/spaces/{data.space}/summary/jobs",
        "test": f"/api/v1/spaces/{data.space}/tests/jobs",
        "summary_pdf": f"/api/v1/spaces/{data.space}/summary/pdf-jobs",
    }[kind]
    if kind == "test" and "json" not in kwargs:
        kwargs["json"] = {"material_ids": [str(data.material)], "count": 6}
    return client.post(path, headers=headers(data, other), **kwargs)


def claim_and_run(job_id):
    with SessionLocal() as db:
        claim = queue.claim_next(db)
    assert claim is not None and claim[0] == UUID(job_id)
    return job_executor.execute_claimed(*claim)


@pytest.mark.parametrize("kind", ["material_parse", "summary", "test", "summary_pdf"])
@pytest.mark.parametrize("token", [None, "invalid", make_token(expires_in=-60)])
def test_starts_require_auth(client, kind, token):
    paths = {
        "material_parse": f"/api/v1/materials/{uuid4()}/parse-jobs",
        "summary": f"/api/v1/spaces/{uuid4()}/summary/jobs",
        "test": f"/api/v1/spaces/{uuid4()}/tests/jobs",
        "summary_pdf": f"/api/v1/spaces/{uuid4()}/summary/pdf-jobs",
    }
    payload = {"material_ids": [str(uuid4())]} if kind == "test" else None
    response = client.post(paths[kind], json=payload, headers=auth_header(token) if token else {})
    assert response.status_code == 401


@pytest.mark.parametrize("kind", ["material_parse", "summary", "test", "summary_pdf"])
def test_foreign_targets_do_not_enqueue(client, data, kind):
    response = start(client, data, kind, other=True)
    assert response.status_code == 404
    with SessionLocal() as db:
        assert (
            db.scalar(select(BackgroundJob.id).where(BackgroundJob.user_id == data.other)) is None
        )


def test_enqueue_is_metadata_only_and_returns_polling_contract(client, data, monkeypatch):
    def forbidden(*args, **kwargs):
        pytest.fail("Enqueue must not parse, read uploaded files, render PDF or invoke ML")

    monkeypatch.setattr(job_executor, "dispatch", forbidden)
    monkeypatch.setattr("app.api.summaries.generate_space_summary", forbidden)
    monkeypatch.setattr("app.api.summaries.render_summary_pdf", forbidden)
    monkeypatch.setattr("app.core.material_structure.extract_structure", forbidden)
    response = start(client, data, "summary")
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["status"] == "queued" and body["error"] is None
    assert response.headers["Location"] == body["status_url"]
    assert response.headers["Retry-After"] == "1"
    assert response.headers["Cache-Control"] == "no-store"
    assert not {"payload", "result", "run_token", "user_id"} & body.keys()
    with SessionLocal() as db:
        stored = db.get(BackgroundJob, UUID(body["id"]))
        text = json.dumps(stored.payload)
        assert data.content.decode() not in text and "Bearer" not in text and "eyJ" not in text
    pending = client.get(body["result_url"], headers=headers(data))
    assert pending.status_code == 202 and pending.json()["status"] == "queued"


@pytest.mark.parametrize("suffix", ["", "/result"])
def test_status_and_result_are_owner_scoped(client, data, suffix):
    job = start(client, data).json()
    path = job["status_url"] + suffix
    assert client.get(path).status_code == 401
    assert client.get(path, headers=headers(data, True)).status_code == 404
    assert client.get(f"/api/v1/jobs/{uuid4()}{suffix}", headers=headers(data)).status_code == 404


def test_parse_lifecycle_and_saved_index(client, data):
    job = start(client, data).json()
    assert claim_and_run(job["id"]) is True
    status = client.get(job["status_url"], headers=headers(data))
    assert status.status_code == 200 and status.json()["status"] == "succeeded"
    assert status.json()["started_at"] and status.json()["finished_at"]
    result = client.get(job["result_url"], headers=headers(data))
    assert result.status_code == 200 and result.json()["status"] == "ready"
    assert result.json()["material_id"] == str(data.material)
    with SessionLocal() as db:
        material = db.get(Material, data.material)
        assert material.preview_structure["status"] == "ready" and material.page_count >= 1
    assert (data.folder / f"{data.material}.txt").read_bytes() == data.content


def test_summary_lifecycle_uses_mock_ml_and_saves_result(client, data, ml_stub):
    job = start(client, data, "summary", json={"length": "short", "max_words": 50}).json()
    assert not ml_stub.calls
    assert claim_and_run(job["id"])
    result = client.get(job["result_url"], headers=headers(data))
    assert result.status_code == 200, result.text
    assert result.json()["space_id"] == str(data.space)
    assert len(ml_stub.calls) == 1
    with SessionLocal() as db:
        assert (
            str(db.scalar(select(SpaceSummary.id).where(SpaceSummary.space_id == data.space)))
            == result.json()["id"]
        )


def test_test_generation_result_has_no_answer_keys(client, data, quiz_ml):  # noqa: F811
    job = start(client, data, "test").json()
    assert claim_and_run(job["id"])
    result = client.get(job["result_url"], headers=headers(data))
    assert result.status_code == 200, result.text
    assert len(result.json()["questions"]) == 6
    for forbidden in (
        "correct_answer_ids",
        "correct_pairs",
        "Private explanation",
        "Private source quote",
        "hidden-key",
    ):
        assert forbidden not in result.text
    assert len(quiz_ml.calls) == 1


def test_pdf_result_is_binary_and_does_not_repeat_ml(client, data, ml_stub):
    generated = start(client, data, "summary").json()
    assert claim_and_run(generated["id"])
    pdf = start(client, data, "summary_pdf").json()
    assert claim_and_run(pdf["id"])
    response = client.get(pdf["result_url"], headers=headers(data))
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["Cache-Control"] == "no-store"
    assert response.content.startswith(b"%PDF")
    assert len(ml_stub.calls) == 1


def test_duplicate_active_target_and_user_queue_bound(client, data, monkeypatch):
    job = start(client, data)
    assert job.status_code == 202
    assert start(client, data).status_code == 409
    monkeypatch.setattr(settings, "JOB_MAX_PENDING_PER_USER", 1)
    limited = start(client, data, "summary")
    assert limited.status_code == 429 and limited.headers["Retry-After"] == "10"
    assert claim_and_run(job.json()["id"])
    assert start(client, data, "summary").status_code == 202


@pytest.mark.parametrize(
    "kind,payload",
    [
        ("summary", {"max_words": 1}),
        ("summary", {"length": "unknown"}),
        ("test", {"material_ids": [], "count": 9}),
        ("test", {"material_ids": [str(uuid4())], "count": 100}),
        ("test", {"material_ids": [str(uuid4())], "user_id": str(uuid4())}),
    ],
)
def test_invalid_options_rejected_before_enqueue(client, data, kind, payload):
    assert start(client, data, kind, json=payload).status_code == 422


def test_inaccessible_source_and_missing_summary_are_rejected(client, data):
    assert start(client, data, "test", json={"material_ids": [str(uuid4())]}).status_code == 404
    assert start(client, data, "summary_pdf").status_code == 404


def test_removed_target_blocks_execution_and_read(client, data, ml_stub):
    job = start(client, data, "summary").json()
    with SessionLocal() as db:
        db.execute(delete(Space).where(Space.id == data.space))
        db.commit()
    assert claim_and_run(job["id"]) is False
    assert not ml_stub.calls
    assert client.get(job["status_url"], headers=headers(data)).status_code == 404


def test_changed_source_set_fails_before_sending_to_ml(client, data, ml_stub):
    job = start(client, data, "summary").json()
    with SessionLocal() as db:
        db.add(
            Material(
                user_id=data.owner,
                space_id=data.space,
                subject_id=data.subject,
                title="Added later",
                is_public=False,
            )
        )
        db.commit()
    assert claim_and_run(job["id"]) is False
    assert not ml_stub.calls
    response = client.get(job["status_url"], headers=headers(data))
    assert (
        response.json()["status"] == "failed"
        and response.json()["error"]["code"] == "sources_changed"
    )


def test_outer_transaction_rolls_back_domain_commit_if_job_fails(
    client, data, ml_stub, monkeypatch, caplog
):
    job = start(client, data, "summary").json()
    original = job_executor.dispatch

    def fail_after_handler_commits(row, db):
        original(row, db)
        raise RuntimeError("PRIVATE_DOCUMENT_AND_API_KEY")

    monkeypatch.setattr(job_executor, "dispatch", fail_after_handler_commits)
    assert claim_and_run(job["id"]) is False
    with SessionLocal() as db:
        assert db.scalar(select(SpaceSummary.id).where(SpaceSummary.space_id == data.space)) is None
    result = client.get(job["result_url"], headers=headers(data))
    assert result.status_code == 409 and result.json()["detail"]["error"]["code"] == "job_failed"
    assert "PRIVATE_DOCUMENT_AND_API_KEY" not in result.text + caplog.text


def test_failed_ml_job_has_safe_retryable_error(client, data, ml_stub):
    ml_stub.status = 503
    job = start(client, data, "summary").json()
    assert claim_and_run(job["id"]) is False
    status = client.get(job["status_url"], headers=headers(data)).json()
    assert status["status"] == "failed" and status["error"]["http_status"] == 503
    assert status["error"]["retryable"] is True
    assert "do-not-expose-db-details" not in json.dumps(status)


def test_expired_jobs_and_safe_cleanup(client, data):
    job = start(client, data).json()
    assert claim_and_run(job["id"])
    artifact = queue.result_directory(create=True) / f"{job['id']}.pdf"
    artifact.write_bytes(b"synthetic expired artifact")
    temporary = artifact.parent / f"{job['id']}-incomplete.tmp"
    temporary.write_bytes(b"interrupted PDF write")
    untouched = data.folder / "keep.txt"
    untouched.write_bytes(b"keep")
    with SessionLocal() as db:
        db.execute(
            update(BackgroundJob)
            .where(BackgroundJob.id == UUID(job["id"]))
            .values(expires_at=queue.now() - timedelta(seconds=1))
        )
        db.commit()
    assert client.get(job["status_url"], headers=headers(data)).status_code == 410
    assert client.get(job["result_url"], headers=headers(data)).status_code == 410
    with SessionLocal() as db:
        db.execute(
            update(BackgroundJob)
            .where(BackgroundJob.id == UUID(job["id"]))
            .values(expires_at=queue.now() - timedelta(days=2))
        )
        db.commit()
        assert queue.cleanup_expired(db) == 1
    assert not artifact.exists() and not temporary.exists() and untouched.read_bytes() == b"keep"


def test_expired_active_slot_can_be_used_without_waiting_for_worker(client, data):
    previous = start(client, data).json()
    with SessionLocal() as db:
        db.execute(
            update(BackgroundJob)
            .where(BackgroundJob.id == UUID(previous["id"]))
            .values(expires_at=queue.now() - timedelta(seconds=1))
        )
        db.commit()
    replacement = start(client, data)
    assert replacement.status_code == 202 and replacement.json()["id"] != previous["id"]


def test_process_timeout_is_enforced_before_database_maintenance(monkeypatch):
    from app import job_worker

    class Process:
        code = None

        def poll(self):
            return self.code

        def terminate(self):
            self.code = -15

        def wait(self, timeout):
            return self.code

    expired, healthy = Process(), Process()
    expired_id, healthy_id = uuid4(), uuid4()
    monkeypatch.setattr(job_worker.time, "monotonic", lambda: 100)
    monkeypatch.setattr(settings, "JOB_TIMEOUT_SECONDS", 10)
    active = {expired_id: (expired, uuid4(), 0), healthy_id: (healthy, uuid4(), 99)}
    retired = job_worker.retire_finished(active)
    assert expired.poll() == -15 and healthy.poll() is None
    assert set(active) == {healthy_id}
    assert retired[0][0] == expired_id and retired[0][2]["code"] == "job_timeout"


def test_competing_claims_are_distinct_and_stale_runs_are_not_requeued(client, data):
    first = start(client, data).json()
    second = start(client, data, "summary").json()

    def claim():
        with SessionLocal() as db:
            return queue.claim_next(db)

    with ThreadPoolExecutor(max_workers=2) as pool:
        claims = list(pool.map(lambda _: claim(), range(2)))
    assert {str(value[0]) for value in claims} == {first["id"], second["id"]}
    assert claim() is None
    with SessionLocal() as db:
        db.execute(
            update(BackgroundJob)
            .where(BackgroundJob.user_id == data.owner)
            .values(heartbeat_at=queue.now() - timedelta(hours=1))
        )
        db.commit()
        assert queue.recover_stale(db) == 2
        assert queue.claim_next(db) is None
    assert job_executor.execute_claimed(*claims[0]) is False
    assert (
        client.get(first["status_url"], headers=headers(data)).json()["error"]["code"]
        == "worker_interrupted"
    )


def test_completed_result_rechecks_source_access(client, data, ml_stub):
    with SessionLocal() as db:
        foreign = Material(
            user_id=data.other,
            space_id=data.foreign,
            subject_id=data.subject,
            title="Borrowed synthetic",
            is_public=True,
            file_type="txt",
            id=uuid4(),
        )
        foreign.file_url = f"/materials/{foreign.id}/file"
        db.add(foreign)
        db.flush()
        db.add(SpaceMaterial(space_id=data.space, material_id=foreign.id))
        foreign_id = foreign.id
        db.commit()
    (data.folder / f"{foreign_id}.txt").write_bytes(b"Synthetic borrowed lesson")
    job = start(client, data, "summary").json()
    assert claim_and_run(job["id"])
    assert client.get(job["result_url"], headers=headers(data)).status_code == 200
    with SessionLocal() as db:
        db.execute(update(Material).where(Material.id == foreign_id).values(is_public=False))
        db.commit()
    assert client.get(job["result_url"], headers=headers(data)).status_code == 409


def test_worker_process_keeps_api_responsive_and_enforces_deadline(client, data):
    entered, release = threading.Event(), threading.Event()

    class MockML(BaseHTTPRequestHandler):
        def do_POST(self):
            self.rfile.read(int(self.headers.get("Content-Length", 0)))
            entered.set()
            release.wait(20)
            body = b'{"error":{"code":"provider_unavailable","message":"synthetic error"}}'
            try:
                self.send_response(503)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), MockML)
    server.daemon_threads = True
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    env = {
        **os.environ,
        "UPLOAD_DIR": str(data.folder),
        "JOB_TIMEOUT_SECONDS": "10",
        "ML_TIMEOUT_SECONDS": "30",
        "JOB_POLL_INTERVAL": "0.1",
        "JOB_WORKER_CONCURRENCY": "1",
        "ML_SERVICE_URL": f"http://127.0.0.1:{server.server_port}",
    }
    job = start(client, data, "summary").json()
    worker = subprocess.Popen(
        [sys.executable, "-m", "app.job_worker"],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        assert entered.wait(10), "Worker did not reach synthetic mock ML"
        assert client.get("/health").status_code == 200
        status = client.get(job["status_url"], headers=headers(data))
        assert status.status_code == 200 and status.json()["status"] == "running"
        assert client.get(job["result_url"], headers=headers(data)).status_code == 202
        assert not release.is_set()  # API returned while heavy work is still blocked.
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            status = client.get(job["status_url"], headers=headers(data)).json()
            if status["status"] == "failed":
                break
            time.sleep(0.1)
        assert status["status"] == "failed" and status["error"]["code"] == "job_timeout"
        with SessionLocal() as db:
            assert (
                db.scalar(select(SpaceSummary.id).where(SpaceSummary.space_id == data.space))
                is None
            )
    finally:
        release.set()
        worker.terminate()
        try:
            worker.wait(timeout=10)
        except subprocess.TimeoutExpired:
            worker.kill()
            worker.wait(timeout=5)
        server.shutdown()
        server.server_close()
        thread.join(timeout=3)


def test_swagger_documents_async_lifecycle_and_binary_result(client):
    schema = client.get("/openapi.json").json()
    prefix = "/api/v1"
    for path in (
        "/spaces/{space_id}/summary/jobs",
        "/spaces/{space_id}/tests/jobs",
        "/spaces/{space_id}/summary/pdf-jobs",
        "/materials/{material_id}/parse-jobs",
    ):
        operation = schema["paths"][prefix + path]["post"]
        assert "202" in operation["responses"] and operation["security"] == [{"HTTPBearer": []}]
    result = schema["paths"][prefix + "/jobs/{job_id}/result"]["get"]
    assert "application/pdf" in result["responses"]["200"]["content"]
    assert "202" in result["responses"] and "410" in result["responses"]
