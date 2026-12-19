from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import pytest
from pypdf import PdfReader, PdfWriter

from app.core.errors import MLServiceError
from app.parsers.documents import parse_document
from tests.conftest import make_docx, make_pdf


@pytest.mark.parametrize("encoding", ["utf-8", "utf-8-sig", "utf-16", "cp1251"])
def test_txt_encodings_and_metadata(settings, encoding):
    data = "  Тема\r\n\r\nТекст   материала  ".encode(encoding)
    parsed, source = parse_document(data, "folder\\lesson.TXT", settings)
    assert parsed.text == "Тема\n\nТекст материала"
    assert source.filename == "lesson.TXT"
    assert source.sha256 == sha256(data).hexdigest()
    assert source.text_characters == len(parsed.text)


def test_docx_preserves_table_order_and_nested_cells(settings):
    parsed, source = parse_document(make_docx("Введение", table=True), "lecture.docx", settings)
    assert [line for line in parsed.text.splitlines() if line] == [
        "Введение",
        "Ключ",
        "Значение",
        "Вложенная таблица",
        "Заключение",
    ]
    assert source.format == "docx"


def test_pdf_text_and_page_count(settings):
    parsed, source = parse_document(make_pdf(), "lecture.pdf", settings)
    assert "TCP provides reliable delivery." in parsed.text
    assert source.page_count == 1


def test_mixed_pdf_reports_unreadable_pages(settings):
    writer = PdfWriter()
    writer.append(PdfReader(BytesIO(make_pdf())))
    writer.add_blank_page(width=600, height=800)
    stream = BytesIO()
    writer.write(stream)
    parsed, source = parse_document(stream.getvalue(), "mixed.pdf", settings)
    assert parsed.page_count == 2
    assert source.warnings == ["Страницы без извлечённого текста: 2"]


@pytest.mark.parametrize(
    "data,filename,code,status",
    [
        (b"", "empty.txt", "empty_document", 422),
        (b"  \r\n", "empty.txt", "empty_document", 422),
        (b"text", "notes.exe", "unsupported_format", 415),
        (b"text", "", "invalid_filename", 422),
        (b"\x98", "bad.txt", "invalid_encoding", 422),
        (b"\xef\xbb\xbf\xff", "bad.txt", "invalid_encoding", 422),
        (b"\xff\xfe\x00", "bad.txt", "invalid_encoding", 422),
        (b"\x01binary", "bad.txt", "invalid_document", 422),
        (b"\x00\xff", "bad.txt", "invalid_document", 422),
        (b"fake", "bad.pdf", "invalid_document", 422),
        (b"%PDF-1.7\nbroken", "bad.pdf", "invalid_document", 422),
        (b"broken", "bad.docx", "invalid_document", 422),
    ],
)
def test_invalid_inputs(settings, data, filename, code, status):
    with pytest.raises(MLServiceError) as caught:
        parse_document(data, filename, settings)
    assert (caught.value.code, caught.value.status_code) == (code, status)


def test_empty_docx(settings):
    with pytest.raises(MLServiceError, match="не содержит текста"):
        parse_document(make_docx(""), "empty.docx", settings)


def test_image_only_pdf_requires_ocr(settings):
    with pytest.raises(MLServiceError) as caught:
        parse_document(make_pdf(blank=True), "scan.pdf", settings)
    assert caught.value.code == "ocr_required"


def test_encrypted_pdf(settings):
    writer = PdfWriter()
    writer.add_blank_page(width=600, height=800)
    writer.encrypt("password")
    output = BytesIO()
    writer.write(output)
    with pytest.raises(MLServiceError) as caught:
        parse_document(output.getvalue(), "private.pdf", settings)
    assert caught.value.code == "encrypted_pdf"


@pytest.mark.parametrize(
    "field,value,data,filename,code",
    [
        ("max_upload_bytes", 3, b"long text", "a.txt", "file_too_large"),
        ("max_document_chars", 3, b"long text", "a.txt", "document_too_long"),
        ("max_document_chars", 3, make_docx(), "a.docx", "document_too_long"),
        ("max_document_chars", 3, make_pdf(), "a.pdf", "document_too_long"),
        ("max_pdf_stream_bytes", 1, make_pdf(), "a.pdf", "pdf_page_too_large"),
        ("max_docx_uncompressed_bytes", 1, make_docx(), "a.docx", "docx_too_large"),
    ],
)
def test_resource_limits(settings, field, value, data, filename, code):
    settings = settings.model_copy(update={field: value})
    with pytest.raises(MLServiceError) as caught:
        parse_document(data, filename, settings)
    assert caught.value.code == code
    assert caught.value.status_code == 413


def test_pdf_page_limit(settings):
    writer = PdfWriter()
    for _ in range(2):
        writer.add_blank_page(width=600, height=800)
    output = BytesIO()
    writer.write(output)
    with pytest.raises(MLServiceError) as caught:
        parse_document(
            output.getvalue(), "many.pdf", settings.model_copy(update={"max_pdf_pages": 1})
        )
    assert caught.value.code == "too_many_pages"


def test_zip_is_not_necessarily_docx(settings):
    stream = BytesIO()
    with ZipFile(stream, "w") as archive:
        archive.writestr("hello.txt", "Not a Word document")
    with pytest.raises(MLServiceError) as caught:
        parse_document(stream.getvalue(), "archive.docx", settings)
    assert caught.value.code == "invalid_document"


@pytest.mark.parametrize("path", sorted((Path(__file__).parent / "fixtures/documents").glob("*.*")))
def test_curated_document_corpus(settings, path):
    parsed, source = parse_document(path.read_bytes(), path.name, settings)
    assert len(parsed.text.split()) >= 30
    assert source.format == path.suffix[1:]
