from base64 import b64decode
from io import BytesIO
from uuid import uuid4

import pytest
from docx import Document
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator, FormatChecker

from app.core.config import get_settings
from app.main import create_app
from app.schemas.export import contracts
from app.services.documents import process_space
from tests.conftest import make_docx, make_pdf


@pytest.fixture
def space_client(settings, provider, monkeypatch):
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings

    def summarize(*args, **kwargs):
        return process_space(*args, **kwargs, provider=provider)

    monkeypatch.setattr("app.api.documents.process_space", summarize)
    with TestClient(app) as client:
        yield client


@pytest.mark.parametrize("long_source", [False, True])
def test_space_summary_uses_every_material(space_client, settings, provider, long_source):
    settings.summary_chunk_chars = 2000
    space_id = str(uuid4())
    material_ids = [str(uuid4()) for _ in range(3)]
    body = "SQL uses indexes. " * (140 if long_source else 1) + "SQL_TAIL"
    response = space_client.post(
        f"/v1/spaces/{space_id}/summary",
        files=[
            ("files", ("networks.pdf", make_pdf("TCP provides reliable delivery. TCP_MARKER"))),
            ("files", ("database.txt", body.encode())),
            ("files", ("testing.docx", make_docx("TESTING_MARKER"))),
        ],
        data={"material_ids": material_ids},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    Draft202012Validator(
        contracts()["space-summary.v1.schema.json"], format_checker=FormatChecker()
    ).validate(result)
    assert result["space_id"] == space_id
    assert [item["material_id"] for item in result["materials"]] == material_ids
    assert [item["source"]["format"] for item in result["materials"]] == ["pdf", "txt", "docx"]
    assert result["summary"]["length"] == "detailed"
    assert result["summary"]["sections"]
    assert result["generation"]["kind"] == "space_summary"

    chunks = result["generation"]["parameters"]["source_chunks"]
    assert (chunks > 1) == long_source
    source_text = "\n".join(call["text"] for call in provider.calls[:chunks])
    assert all(marker in source_text for marker in ("TCP_MARKER", "SQL_TAIL", "TESTING_MARKER"))
    assert all(len(call["text"]) <= settings.summary_chunk_chars for call in provider.calls)


@pytest.mark.parametrize("duplicate_id", [False, True])
def test_space_summary_rejects_invalid_material_list(space_client, provider, duplicate_id):
    material_id = str(uuid4())
    response = space_client.post(
        f"/v1/spaces/{uuid4()}/summary",
        files=[("files", ("first.txt", b"first")), ("files", ("second.txt", b"second"))],
        data={"material_ids": [material_id] * (2 if duplicate_id else 1)},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_material_selection"
    assert not provider.calls


def test_space_summary_accepts_windows_1251_txt(space_client, provider):
    text = "Конспект: транзакция объединяет SQL-операции."
    raw = text.encode("cp1251")
    response = space_client.post(
        f"/v1/spaces/{uuid4()}/summary",
        files=[("files", ("Конспект.txt", raw, "text/plain"))],
        data={"material_ids": str(uuid4())},
    )
    assert response.status_code == 200, response.text
    result = response.json()
    source = result["materials"][0]["source"]
    assert source["size_bytes"] == len(raw)
    assert source["text_characters"] == len(text)
    assert text in provider.calls[0]["text"]


def test_space_summary_reports_bad_material_without_a_partial_summary(space_client, provider):
    bad_id = str(uuid4())
    response = space_client.post(
        f"/v1/spaces/{uuid4()}/summary",
        files=[("files", ("first.txt", b"first")), ("files", ("scan.pdf", make_pdf(blank=True)))],
        data={"material_ids": [str(uuid4()), bad_id]},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "ocr_required"
    assert bad_id in response.json()["error"]["message"]
    assert not provider.calls


def test_space_summary_reports_combined_chunk_limit_before_model_call(
    space_client, settings, provider
):
    settings.summary_chunk_chars = 2000
    settings.summary_max_chunks = 1
    source = b"Text from the lecture. " * 60
    response = space_client.post(
        f"/v1/spaces/{uuid4()}/summary",
        files=[("files", ("first.txt", source)), ("files", ("second.txt", source))],
        data={"material_ids": [str(uuid4()), str(uuid4())]},
    )
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "too_many_chunks"
    assert not provider.calls


def test_space_summary_recognizes_pdf_pages_without_text(space_client, provider, monkeypatch):
    source = make_pdf("1")

    def recognize(data, pages, deadline):
        assert data == source
        assert pages == [1]
        return {1: "Распознанный текст OCR_MARKER"}

    monkeypatch.setattr("app.parsers.pdf.recognize_pages", recognize)
    material_id = str(uuid4())
    response = space_client.post(
        f"/v1/spaces/{uuid4()}/summary",
        files=[("files", ("scan.pdf", source, "application/pdf"))],
        data={"material_ids": [material_id]},
    )
    assert response.status_code == 200, response.text
    metadata = response.json()["materials"][0]["source"]
    assert metadata["warnings"] == ["Страницы с распознанным текстом: 1"]
    assert "OCR_MARKER" in provider.calls[0]["text"]


def test_space_summary_recognizes_images_in_textless_docx(space_client, provider, monkeypatch):
    image = b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8"
        "/x8AAwMCAO+aXV0AAAAASUVORK5CYII="
    )
    document = Document()
    document.add_picture(BytesIO(image))
    stream = BytesIO()
    document.save(stream)

    def recognize(images, deadline, *, max_chars):
        assert list(images) == [image]
        return ["Текст со скана WORD_OCR"]

    monkeypatch.setattr("app.parsers.docx.recognize_images", recognize)
    response = space_client.post(
        f"/v1/spaces/{uuid4()}/summary",
        files=[("files", ("scan.docx", stream.getvalue()))],
        data={"material_ids": [str(uuid4())]},
    )
    assert response.status_code == 200, response.text
    metadata = response.json()["materials"][0]["source"]
    assert metadata["warnings"] == ["Распознан текст на изображениях: 1."]
    assert "WORD_OCR" in provider.calls[0]["text"]
