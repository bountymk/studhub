from io import BytesIO
from zipfile import ZipFile

from docx import Document
from docx.oxml.ns import qn
from docx.parts.image import ImagePart
from docx.table import Table
from docx.text.paragraph import Paragraph

from app.core.errors import MLServiceError
from app.parsers.base import ParsedText, normalize_text
from app.parsers.ocr import recognize_images

OCR_IMAGE_TYPES = {"image/png", "image/jpeg", "image/tiff"}
MAX_OCR_IMAGE_PIXELS = 16_000_000
MAX_OCR_IMAGES = 64


def _blocks(container):
    for block in container.iter_inner_content():
        if isinstance(block, Paragraph):
            yield block.text
        elif isinstance(block, Table):
            for row in block.rows:
                seen = set()
                for cell in row.cells:
                    if cell._tc not in seen:
                        seen.add(cell._tc)
                        yield from _blocks(cell)


def _scan_images(document):
    seen = set()
    for node in document.element.body.xpath(".//a:blip"):
        ref = node.get(qn("r:embed"))
        if not ref or ref in seen:
            continue
        part = document.part.related_parts.get(ref)
        if not isinstance(part, ImagePart) or part.content_type not in OCR_IMAGE_TYPES:
            continue
        seen.add(ref)
        if len(seen) > MAX_OCR_IMAGES:
            raise MLServiceError("too_many_images", "В DOCX слишком много сканов.", 413)
        image = part.image
        if image.px_width * image.px_height > MAX_OCR_IMAGE_PIXELS:
            raise MLServiceError("image_too_large", "Изображение в DOCX слишком велико.", 413)
        yield part.blob


def parse_docx(
    data: bytes, *, max_chars: int, max_uncompressed_bytes: int, ocr_deadline: float | None = None
) -> ParsedText:
    try:
        with ZipFile(BytesIO(data)) as archive:
            if sum(entry.file_size for entry in archive.infolist()) > max_uncompressed_bytes:
                raise MLServiceError("docx_too_large", "Распакованный DOCX слишком велик.", 413)
            if "word/document.xml" not in archive.namelist():
                raise MLServiceError("invalid_document", "В файле нет документа Word.")
        document = Document(BytesIO(data))
        parts = []
        count = 0
        for text in _blocks(document):
            count += len(text) + 1
            if count > max_chars:
                raise MLServiceError(
                    "document_too_long", "Превышен лимит извлечённого текста.", 413
                )
            parts.append(text)
        if ocr_deadline is not None and not any(part.strip() for part in parts):
            recognized = recognize_images(_scan_images(document), ocr_deadline, max_chars=max_chars)
            if recognized:
                return ParsedText(
                    normalize_text("\n\n".join(recognized), max_chars),
                    warnings=[f"Распознан текст на изображениях: {len(recognized)}."],
                )
        return ParsedText(normalize_text("\n".join(parts), max_chars))
    except MLServiceError:
        raise
    except Exception as exc:
        raise MLServiceError("invalid_document", "Не удалось прочитать DOCX.") from exc
