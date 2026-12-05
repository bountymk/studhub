from hashlib import sha256
from pathlib import PurePosixPath

from app.core.config import Settings
from app.core.errors import MLServiceError
from app.parsers.base import ParsedText
from app.parsers.docx import parse_docx
from app.parsers.pdf import parse_pdf
from app.parsers.txt import parse_txt
from app.schemas.documents import SourceDocument


def document_name(data: bytes, filename: str, settings: Settings) -> str:
    if not isinstance(data, bytes) or not data:
        raise MLServiceError("empty_document", "Передайте непустой файл как bytes.")
    if len(data) > settings.max_upload_bytes:
        raise MLServiceError("file_too_large", "Превышен лимит размера файла.", 413)
    # The original filename is metadata, never a storage path.
    name = PurePosixPath(filename.replace("\\", "/")).name if isinstance(filename, str) else ""
    if not name or len(name) > 255:
        raise MLServiceError("invalid_filename", "Некорректное имя файла.")
    return name


def parse_document(
    data: bytes, filename: str, settings: Settings
) -> tuple[ParsedText, SourceDocument]:
    name = document_name(data, filename, settings)
    extension = PurePosixPath(name).suffix.lower()
    if extension == ".txt":
        parsed = parse_txt(data, max_chars=settings.max_document_chars)
    elif extension == ".pdf":
        parsed = parse_pdf(
            data,
            max_chars=settings.max_document_chars,
            max_pages=settings.max_pdf_pages,
            max_stream_bytes=settings.max_pdf_stream_bytes,
        )
    elif extension == ".docx":
        parsed = parse_docx(
            data,
            max_chars=settings.max_document_chars,
            max_uncompressed_bytes=settings.max_docx_uncompressed_bytes,
        )
    else:
        raise MLServiceError("unsupported_format", "Поддерживаются только PDF, DOCX и TXT.", 415)
    return parsed, SourceDocument(
        filename=name,
        format=extension[1:],
        sha256=sha256(data).hexdigest(),
        size_bytes=len(data),
        text_characters=len(parsed.text),
        page_count=parsed.page_count,
        warnings=parsed.warnings,
    )
