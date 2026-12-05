import re
from pathlib import PurePosixPath
from typing import Literal

from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph
from pydantic import Field
from pypdf import PdfReader

from app.core.config import Settings
from app.core.errors import MLServiceError
from app.parsers.documents import document_name
from app.parsers.docx import iter_paragraphs, open_docx
from app.parsers.pdf import extract_page_text, open_pdf
from app.parsers.txt import decode_txt
from app.schemas.common import ContractModel

MAX_SECTIONS = 200
MAX_DOCX_PAGES = 200
DOCX_PAGE_CHARS = 2500
MARKDOWN_HEADING = re.compile(r"^(#{1,6})\s+(.+)$")
CHAPTER_HEADING = re.compile(r"^(глава|раздел|часть|chapter|section|part)\s+\w", re.I)
HEADING_STYLE = re.compile(r"Heading_?([1-9])", re.I)


class PreviewSection(ContractModel):
    title: str = Field(min_length=1, max_length=200)
    level: int = Field(ge=1, le=9)
    page: int = Field(ge=1)
    line: int | None = Field(default=None, ge=0)


class DocumentStructure(ContractModel):
    format: Literal["pdf", "docx", "txt"]
    page_count: int = Field(ge=1)
    sections: list[PreviewSection] = Field(max_length=MAX_SECTIONS)
    pages: list[str] | None = None


def extract_structure(data: bytes, filename: str, settings: Settings) -> DocumentStructure:
    extension = PurePosixPath(document_name(data, filename, settings)).suffix.lower()
    if extension == ".txt":
        text = decode_txt(data).replace("\f", "\n").replace("\r\n", "\n").replace("\r", "\n")
        _check_size(len(text), settings.max_document_chars)
        return DocumentStructure(
            format="txt", page_count=1, sections=_text_sections(text, 1), pages=[text]
        )
    try:
        if extension == ".pdf":
            return _pdf_structure(data, settings)
        if extension == ".docx":
            return _docx_structure(data, settings)
    except MLServiceError:
        raise
    except Exception as exc:
        # Low-level exceptions vary with the type and location of document corruption.
        raise MLServiceError(
            "invalid_document", "Не удалось прочитать структуру документа."
        ) from exc
    raise MLServiceError("unsupported_format", "Поддерживаются только PDF, DOCX и TXT.", 415)


def _check_size(size: int, maximum: int) -> None:
    if size > maximum:
        raise MLServiceError("document_too_long", "Превышен лимит текста предпросмотра.", 413)


def _text_sections(
    text: str, page: int, *, pdf: bool = False, line_offset: int = 0
) -> list[PreviewSection]:
    sections = []
    for line, raw in enumerate(text.split("\n"), start=line_offset):
        title = raw.strip()
        if not title or len(title) > 200:
            continue
        markdown = MARKDOWN_HEADING.fullmatch(title)
        if markdown:
            title, level = markdown[2], len(markdown[1])
        elif CHAPTER_HEADING.match(title):
            level = 1
        else:
            continue
        sections.append(
            PreviewSection(title=title, level=level, page=page, line=None if pdf else line)
        )
        if len(sections) == MAX_SECTIONS:
            break
    return sections


def _pdf_outline(reader: PdfReader, items: list, level: int = 1):
    for item in items:
        if isinstance(item, list):
            if level < 9:
                yield from _pdf_outline(reader, item, level + 1)
            continue
        page = reader.get_destination_page_number(item)
        title = " ".join(item.title.split())[:200]
        if page is not None and 0 <= page < len(reader.pages) and title:
            yield PreviewSection(title=title, level=level, page=page + 1)


def _pdf_structure(data: bytes, settings: Settings) -> DocumentStructure:
    reader = open_pdf(data, settings.max_pdf_pages)
    sections = []
    for section in _pdf_outline(reader, reader.outline):
        sections.append(section)
        if len(sections) == MAX_SECTIONS:
            break
    if not sections:
        scanned = 0
        for page, source in enumerate(reader.pages, start=1):
            try:
                text = extract_page_text(source, settings.max_pdf_stream_bytes)
            except MLServiceError:
                continue
            scanned += len(text)
            if scanned > settings.max_document_chars:
                break
            sections.extend(_text_sections(text, page, pdf=True)[: MAX_SECTIONS - len(sections)])
            if len(sections) == MAX_SECTIONS:
                break
    return DocumentStructure(format="pdf", page_count=len(reader.pages), sections=sections)


def _heading_level(paragraph: Paragraph) -> int | None:
    settings = paragraph._p.pPr
    outline = settings.find(qn("w:outlineLvl")) if settings is not None else None
    if outline is not None:
        value = outline.get(qn("w:val"), "")
        if len(value) == 1 and value in "012345678":
            return int(value) + 1
    style_id = paragraph._p.style
    match = HEADING_STYLE.fullmatch(style_id) if style_id else None
    return int(match[1]) if match else None


def _paragraph_text(paragraph: Paragraph) -> str:
    page_break = qn("w:lastRenderedPageBreak")
    line_break = qn("w:br")
    break_type = qn("w:type")
    carriage_return = qn("w:cr")
    tab = qn("w:tab")
    text = qn("w:t")
    parts = []
    for node in paragraph._p.iter():
        if node.tag == text:
            parts.append(node.text or "")
        elif node.tag == page_break or (node.tag == line_break and node.get(break_type) == "page"):
            parts.append("\f")
        elif node.tag in (line_break, carriage_return):
            parts.append("\n")
        elif node.tag == tab:
            parts.append("\t")
    return "".join(parts)


def _docx_structure(data: bytes, settings: Settings) -> DocumentStructure:
    document = open_docx(data, settings.max_docx_uncompressed_bytes)
    pages: list[list[str]] = [[]]
    sections = []
    size = page_size = 0
    for paragraph in iter_paragraphs(document):
        text = _paragraph_text(paragraph)
        size += len(text) + 1
        _check_size(size, settings.max_document_chars)
        page_break_before = bool(paragraph.paragraph_format.page_break_before)
        level = _heading_level(paragraph)
        for fragment in text.split("\f"):
            if pages[-1] and (
                page_break_before or (page_size and page_size + len(fragment) > DOCX_PAGE_CHARS)
            ):
                if len(pages) >= MAX_DOCX_PAGES:
                    raise MLServiceError(
                        "too_many_pages", "Превышен лимит страниц предпросмотра.", 413
                    )
                pages.append([])
                page_size = 0
            if fragment.strip() and len(sections) < MAX_SECTIONS:
                line = len(pages[-1])
                title = " ".join(fragment.split())[:200]
                matches = (
                    [PreviewSection(title=title, level=level, page=len(pages), line=line)]
                    if level
                    else _text_sections(fragment, len(pages), line_offset=line)
                )
                sections.extend(matches[: MAX_SECTIONS - len(sections)])
            if fragment or not page_break_before:
                pages[-1].extend(fragment.split("\n"))
                page_size += len(fragment) + 1
            level = None
            page_break_before = True
    return DocumentStructure(
        format="docx",
        page_count=len(pages),
        sections=sections,
        pages=["\n".join(page) for page in pages],
    )
