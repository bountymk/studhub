from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.core import summary_ml, test_ml
from app.core.ml_errors import GenerationUnavailable
from app.main import app
from app.schemas.space_summary import SummaryGenerate


@pytest.mark.parametrize("service", [summary_ml, test_ml])
@pytest.mark.parametrize("code,status", [
    ("provider_timeout", 504),
    ("provider_model_unavailable", 503),
    ("TIMEOUT_EXCEEDED", 504),
    ("provider_rate_limited", 503),
    ("provider_unavailable", 503),
    ("ml_timeout", 504),
    ("ml_unavailable", 503),
])
def test_generation_error_reaches_browser(monkeypatch, service, code, status):
    def upstream(request):
        if code == "ml_timeout":
            raise httpx.ReadTimeout("private", request=request)
        if code == "ml_unavailable":
            raise httpx.ConnectError("private", request=request)
        return httpx.Response(
            status, json={"error": {"code": code, "message": "private"}, "retryable": True}
        )

    monkeypatch.setattr(service, "_ml_client", lambda: httpx.Client(transport=httpx.MockTransport(upstream)))
    api = FastAPI(exception_handlers={GenerationUnavailable: app.exception_handlers[GenerationUnavailable]})

    @api.post("/generate")
    def generate():
        if service is summary_ml:
            return summary_ml.generate_space_summary(uuid4(), [], SummaryGenerate())
        return test_ml.request_ml("POST", "/v1/tests/generate/batch")

    with TestClient(api) as client:
        response = client.post("/generate")
    assert response.status_code == status
    assert response.json()["code"] == code
    retryable = code != "provider_model_unavailable"
    assert response.json()["retryable"] is retryable
    assert ("позже" if retryable else "администратору") in response.json()["detail"]
    assert "private" not in response.text


@pytest.mark.parametrize("body", [b"private", b"x" * 5000, b'{"error":{"code":["private"]}}'])
def test_untrusted_failure_body_keeps_generic_error(monkeypatch, body):
    transport = httpx.MockTransport(lambda _: httpx.Response(503, content=body))
    monkeypatch.setattr(test_ml, "_ml_client", lambda: httpx.Client(transport=transport))
    with pytest.raises(HTTPException) as caught:
        test_ml.request_ml("POST", "/v1/tests/generate/batch")
    assert caught.value.status_code == 503
    assert "private" not in caught.value.detail


@pytest.mark.parametrize("code,status,retryable", [
    ("ocr_required", 422, False),
    ("ocr_timeout", 504, False),
    ("ocr_busy", 503, True),
    ("invalid_encoding", 422, False),
    ("invalid_model_response", 502, True),
])
def test_summary_failure_has_safe_job_message(monkeypatch, code, status, retryable):
    from app.core.background_jobs import error_from_exception

    transport = httpx.MockTransport(
        lambda _: httpx.Response(status, json={"error": {"code": code, "message": "private"}})
    )
    monkeypatch.setattr(summary_ml, "_ml_client", lambda: httpx.Client(transport=transport))
    with pytest.raises(GenerationUnavailable) as caught:
        summary_ml.generate_space_summary(uuid4(), [], SummaryGenerate())
    error = error_from_exception(caught.value)
    assert (error["code"], error["http_status"], error["retryable"]) == (code, status, retryable)
    assert "private" not in error["message"]
