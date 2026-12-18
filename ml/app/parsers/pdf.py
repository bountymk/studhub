from io import BytesIO

from pypdf import PdfReader

from app.core.errors import MLServiceError
from app.parsers.base import ParsedText, normalize_text
from app.parsers.ocr import recognize_pages


def parse_pdf(
    data: bytes,
    *,
    max_chars: int,
    max_pages: int,
    max_stream_bytes: int,
    ocr_deadline: float | None = None,
) -> ParsedText:
    if not data.startswith(b"%PDF-"):
        raise MLServiceError("invalid_document", "Файл не является PDF.")
    try:
        reader = PdfReader(BytesIO(data))
        if reader.is_encrypted:
            raise MLServiceError(
                "encrypted_pdf", "PDF защищён паролем. Загрузите незашифрованный файл."
            )
        if len(reader.pages) > max_pages:
            raise MLServiceError("too_many_pages", "Превышен лимит страниц PDF.", 413)
        parts = []
        scan_pages = []
        extracted_chars = 0
        for number, page in enumerate(reader.pages, start=1):
            stream = page.get_contents()
            if stream is not None and len(stream.get_data()) > max_stream_bytes:
                raise MLServiceError(
                    "pdf_page_too_large", "Содержимое страницы PDF слишком велико.", 413
                )
            text = page.extract_text() or ""
            extracted_chars += len(text)
            if extracted_chars > max_chars:
                raise MLServiceError(
                    "document_too_long", "Превышен лимит извлечённого текста.", 413
                )
            # A scanned page can include a page number in an otherwise empty text layer.
            if (
                ocr_deadline is not None
                and stream is not None
                and not any(character.isalpha() for character in text)
            ):
                scan_pages.append(number)
            parts.append(text)
        warnings = []
        if scan_pages and ocr_deadline is not None:
            recognized = recognize_pages(data, scan_pages, ocr_deadline)
            for number, text in recognized.items():
                parts[number - 1] = text
            if recognized:
                warnings.append(
                    "Страницы с распознанным текстом: " + ", ".join(map(str, recognized))
                )
        if not any(part.strip() for part in parts):
            raise MLServiceError(
                "ocr_required", "В PDF нет текстового слоя. Сначала выполните OCR."
            )
        empty_pages = [number for number, text in enumerate(parts, 1) if not text.strip()]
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
