from io import BytesIO

import pytest
from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfWriter

from app.core.config import get_settings
from app.main import create_app
from tests.conftest import make_pdf


@pytest.fixture
def client(settings):
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: settings
    with TestClient(app) as test_client:
        yield test_client


def extract(client, name, data):
    return client.post("/v1/documents/structure", files={"file": (name, data)})


def test_pdf_bookmarks_use_physical_pages_even_without_text(client):
    writer = PdfWriter()
    for _ in range(3):
        writer.add_blank_page(width=200, height=200)
    parent = writer.add_outline_item("Часть первая", 0)
    writer.add_outline_item("Теория", 2, parent=parent)
    target = BytesIO()
    writer.write(target)
    response = extract(client, "scan.pdf", target.getvalue())
    assert response.status_code == 200, response.text
    assert response.json() == {
        "format": "pdf",
        "page_count": 3,
        "sections": [
            {"title": "Часть первая", "level": 1, "page": 1, "line": None},
            {"title": "Теория", "level": 2, "page": 3, "line": None},
        ],
        "pages": None,
    }


def test_pdf_text_headings_are_used_when_bookmarks_are_absent(client):
    data = make_pdf("Chapter 1: Routing\nRouters forward packets.")
    response = extract(client, "lesson.pdf", data)
    assert response.status_code == 200, response.text
    assert response.json()["sections"] == [
        {"title": "Chapter 1: Routing", "level": 1, "page": 1, "line": None}
    ]


def test_docx_preserves_heading_levels_and_page_breaks(client):
    document = Document()
    document.add_heading("Устройство сети", level=1)
    document.add_paragraph("Маршрутизатор передаёт пакеты.")
    document.add_page_break()
    document.add_heading("Протокол TCP", level=2)
    table = document.add_table(rows=1, cols=1)
    table.cell(0, 0).text = "В таблице есть данные"
    target = BytesIO()
    document.save(target)
    response = extract(client, "lecture.docx", target.getvalue())
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["page_count"] == 2
    assert result["sections"] == [
        {"title": "Устройство сети", "level": 1, "page": 1, "line": 0},
        {"title": "Протокол TCP", "level": 2, "page": 2, "line": 0},
    ]
    assert "В таблице есть данные" in result["pages"][1]


def test_utf16_txt_keeps_one_page_and_points_to_source_lines(client):
    text = "# Учебник\r\nПервая строка\f## Подраздел\nСодержание"
    response = extract(client, "notes.txt", text.encode("utf-16"))
    assert response.status_code == 200, response.text
    assert response.json() == {
        "format": "txt",
        "page_count": 1,
        "sections": [
            {"title": "Учебник", "level": 1, "page": 1, "line": 0},
            {"title": "Подраздел", "level": 2, "page": 1, "line": 2},
        ],
        "pages": ["# Учебник\nПервая строка\n## Подраздел\nСодержание"],
    }


@pytest.mark.parametrize(
    ("name", "data", "status"),
    [
        ("bad.pdf", b"invalid", 422),
        ("bad.docx", b"invalid", 422),
        ("bad.txt", b"\x00", 422),
        ("other.html", b"<p>text</p>", 415),
        ("large.txt", b"A" * 24, 413),
    ],
)
def test_preview_structure_returns_file_errors(client, settings, name, data, status):
    settings.max_upload_bytes = 16
    assert extract(client, name, data).status_code == status
