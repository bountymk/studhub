from io import BytesIO
from textwrap import wrap

import pytest
from docx import Document
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from app.core.config import Settings
from app.schemas.documents import StructuredSummaryDraft, SummaryDraft


def pytest_make_parametrize_id(config, val, argname):
    # Binary fixture contents otherwise exceed Windows' environment-variable limit.
    if isinstance(val, bytes):
        return f"{argname}-{len(val)}bytes"
    return None


def make_pdf(text: str = "TCP provides reliable delivery.", *, blank: bool = False) -> bytes:
    writer = PdfWriter()
    page = writer.add_blank_page(width=600, height=800)
    if not blank:
        font = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})}
        )
        lines = []
        for paragraph in text.splitlines():
            for line in wrap(paragraph, width=80):
                escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
                lines.append(f"({escaped}) Tj T*")
        stream = DecodedStreamObject()
        stream.set_data(("BT /F1 12 Tf 14 TL 40 750 Td " + " ".join(lines) + " ET").encode("ascii"))
        page[NameObject("/Contents")] = writer._add_object(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def make_docx(text: str = "Учебный материал", *, table: bool = False) -> bytes:
    doc = Document()
    doc.add_paragraph(text)
    if table:
        cells = doc.add_table(rows=1, cols=2).rows[0].cells
        cells[0].text = "Ключ"
        cells[1].text = "Значение"
        nested = cells[1].add_table(rows=1, cols=1)
        nested.cell(0, 0).text = "Вложенная таблица"
        doc.add_paragraph("Заключение")
    stream = BytesIO()
    doc.save(stream)
    return stream.getvalue()


class StubProvider:
    provider_name = "stub"
    model_name = "offline-test"

    def __init__(self):
        self.calls = []

    def summarize(self, text, *, max_words, max_chars, language, repair=False):
        self.calls.append(
            {"text": text, "max_words": max_words, "max_chars": max_chars, "repair": repair}
        )
        return SummaryDraft(topic="Учебная тема", summary="Краткая выжимка.")

    def summarize_structured(self, text, *, max_words, language, repair=False):
        self.calls.append({"text": text, "max_words": max_words, "repair": repair})
        return StructuredSummaryDraft(
            topic="Учебная тема",
            sections=[{"heading": "Тема", "key_points": ["Тезис."]}],
            key_definitions=[],
            conclusions=["Итог."],
        )


@pytest.fixture
def settings():
    return Settings(_env_file=None, deepseek_api_key="")


@pytest.fixture
def provider():
    return StubProvider()
