from io import BytesIO

from pypdf import PageObject, PdfReader

from app.core.errors import MLServiceError
from app.parsers.base import ParsedText, normalize_text


def open_pdf(data: bytes, max_pages: int) -> PdfReader:
    if not data.startswith(b"%PDF-"):
        raise MLServiceError("invalid_document", "Файл не является PDF.")
    reader = PdfReader(BytesIO(data))
    if reader.is_encrypted:
        raise MLServiceError(
            "encrypted_pdf", "PDF защищён паролем. Загрузите незашифрованный файл."
        )
    if len(reader.pages) > max_pages:
        raise MLServiceError("too_many_pages", "Превышен лимит страниц PDF.", 413)
    return reader


def extract_page_text(page: PageObject, max_stream_bytes: int) -> str:
    stream = page.get_contents()
    if stream is not None and len(stream.get_data()) > max_stream_bytes:
        raise MLServiceError("pdf_page_too_large", "Содержимое страницы PDF слишком велико.", 413)
    return page.extract_text() or ""


def parse_pdf(data: bytes, *, max_chars: int, max_pages: int, max_stream_bytes: int) -> ParsedText:
    try:
        reader = open_pdf(data, max_pages)
        parts = []
        empty_pages = []
        extracted_chars = 0
        for number, page in enumerate(reader.pages, start=1):
            text = extract_page_text(page, max_stream_bytes)
            extracted_chars += len(text)
            if extracted_chars > max_chars:
                raise MLServiceError(
                    "document_too_long", "Превышен лимит извлечённого текста.", 413
                )
            if not text.strip():
                empty_pages.append(number)
            parts.append(text)
        if not any(part.strip() for part in parts):
            raise MLServiceError(
                "ocr_required", "В PDF нет текстового слоя. Сначала выполните OCR."
            )
        warnings = []
        if empty_pages:
            warnings.append("Страницы без извлечённого текста: " + ", ".join(map(str, empty_pages)))
        return ParsedText(
            normalize_text("\n\n".join(parts), max_chars), len(parts), warnings, tuple(parts)
        )
    except MLServiceError:
        raise
    except Exception as exc:
        # Parser exceptions depend on how a damaged PDF is structured.
        raise MLServiceError("invalid_document", "Не удалось прочитать PDF.") from exc
