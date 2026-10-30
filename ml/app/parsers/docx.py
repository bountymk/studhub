from io import BytesIO
from zipfile import ZipFile

from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph

from app.core.errors import MLServiceError
from app.parsers.base import ParsedText, normalize_text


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


def parse_docx(data: bytes, *, max_chars: int, max_uncompressed_bytes: int) -> ParsedText:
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
        return ParsedText(normalize_text("\n".join(parts), max_chars))
    except MLServiceError:
        raise
    except Exception as exc:
        raise MLServiceError("invalid_document", "Не удалось прочитать DOCX.") from exc
