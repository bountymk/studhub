import json
import logging

from app.observability import JsonFormatter, RequestLoggingMiddleware
from fastapi import FastAPI
from fastapi.testclient import TestClient


def test_request_logs_template_and_redacts_exception_and_request_data(caplog):
    app = FastAPI()
    app.add_middleware(RequestLoggingMiddleware)

    @app.get("/sample/{identifier}")
    def example(identifier: str):
        raise RuntimeError("synthetic-exception-secret")

    @app.get("/health")
    def health():
        return {"status": "ok"}

    client = TestClient(app, raise_server_exceptions=False)
    with caplog.at_level(logging.INFO, logger="app.http"):
        assert client.get("/health").status_code == 200
        assert client.get("/sample/synthetic-id?token=synthetic-query-secret",
                          headers={"Authorization": "Bearer synthetic-header-secret"}).status_code == 500
    formatter = JsonFormatter("studyhub-backend")
    entries = [formatter.format(record) for record in caplog.records if record.name == "app.http"]
    assert len(entries) == 1
    assert "synthetic" not in entries[0]
    entry = json.loads(entries[0])
    assert entry["route"] == "/sample/{identifier}"
    assert entry["status_code"] == 500
    assert entry["error_type"] == "RuntimeError"


def test_library_logs_do_not_include_messages_or_tracebacks():
    try:
        raise ValueError("synthetic-driver-password")
    except ValueError as error:
        record = logging.LogRecord(
            "uvicorn.error", logging.ERROR, "", 0, "synthetic-request-url", (),
            (type(error), error, error.__traceback__),
        )
    line = JsonFormatter("studyhub-backend").format(record)
    assert "synthetic" not in line
    assert json.loads(line)["error_type"] == "ValueError"
