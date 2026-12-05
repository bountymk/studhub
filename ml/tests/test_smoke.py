from fastapi.testclient import TestClient

from app.main import app


def test_health_without_external_services():
    with TestClient(app) as client:
        response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "studyhub-ml"}


def test_openapi_contains_health():
    with TestClient(app) as client:
        response = client.get("/openapi.json")
    assert response.status_code == 200
    assert set(response.json()["paths"]) == {
        "/health",
        "/v1/documents/analyze",
        "/v1/documents/structure",
        "/v1/spaces/{space_id}/summary",
        "/v1/tests/jobs",
        "/v1/tests/jobs/batch",
        "/v1/tests/generate/batch",
        "/v1/tests/jobs/{job_id}",
        "/v1/tests/review",
    }
