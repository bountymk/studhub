from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app
from app.services.documents import process_document
from tests.conftest import make_docx, make_pdf


@pytest.fixture
def client(settings, provider, monkeypatch):
    application = create_app()
    application.dependency_overrides[get_settings] = lambda: settings

    def process(*args, **kwargs):
        return process_document(*args, **kwargs, provider=provider)

    monkeypatch.setattr("app.api.documents.process_document", process)
    with TestClient(application) as instance:
        yield instance


@pytest.mark.parametrize(
    "name,data",
    [
        ("lesson.txt", "Учебный материал".encode()),
        ("lesson.docx", make_docx()),
        ("lesson.pdf", make_pdf()),
    ],
)
def test_upload_each_format(client, name, data):
    material_id = str(uuid4())
    response = client.post(
        "/v1/documents/analyze",
        files={"file": (name, data)},
        data={"material_id": material_id, "length": "medium", "max_words": "30", "language": "ru"},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["material_id"] == material_id
    assert result["topic"] == "Учебная тема"
    assert result["summary"]["word_count"] <= result["summary"]["max_words"]
    assert result["generation"]["provider"] == "stub"


@pytest.mark.parametrize(
    "name,data,status,code",
    [
        ("a.txt", b"", 422, "empty_document"),
        ("a.txt", b"  ", 422, "empty_document"),
        ("a.exe", b"abc", 415, "unsupported_format"),
        ("a.pdf", b"broken", 422, "invalid_document"),
        ("a.pdf", make_pdf(blank=True), 422, "ocr_required"),
    ],
)
def test_public_file_errors(client, provider, name, data, status, code):
    response = client.post("/v1/documents/analyze", files={"file": (name, data)})
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert provider.calls == []


@pytest.mark.parametrize(
    "fields",
    [
        {"material_id": "bad"},
        {"length": "huge"},
        {"max_words": 0},
        {"max_words": 2001},
        {"language": "<invalid>"},
    ],
)
def test_invalid_request_fields(client, provider, fields):
    response = client.post(
        "/v1/documents/analyze", files={"file": ("a.txt", b"source text")}, data=fields
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"
    assert provider.calls == []


def test_missing_file(client):
    response = client.post("/v1/documents/analyze")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_request"


def test_upload_size_limit(settings, provider, client):
    settings.max_upload_bytes = 8
    response = client.post("/v1/documents/analyze", files={"file": ("a.txt", b"x" * 9)})
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "file_too_large"
    assert provider.calls == []


def test_missing_api_key_returns_503_without_affecting_health(settings):
    application = create_app()
    application.dependency_overrides[get_settings] = lambda: settings
    with TestClient(application) as client:
        response = client.post("/v1/documents/analyze", files={"file": ("a.txt", b"source text")})
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "provider_not_configured"
        assert client.get("/health").status_code == 200
