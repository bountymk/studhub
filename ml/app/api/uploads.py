from fastapi import UploadFile

from app.core.config import Settings
from app.core.errors import MLServiceError


async def read_uploads(files: list[UploadFile], settings: Settings) -> list[tuple[bytes, str]]:
    remaining = settings.max_upload_bytes
    uploads = []
    try:
        for file in files:
            data = await file.read(remaining + 1)
            if not data:
                raise MLServiceError("empty_document", "Передайте непустой файл.")
            if len(data) > remaining:
                raise MLServiceError("file_too_large", "Превышен общий лимит размера файлов.", 413)
            uploads.append((data, file.filename or ""))
            remaining -= len(data)
    finally:
        for file in files:
            await file.close()
    return uploads
