from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, UploadFile
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings, get_settings
from app.core.errors import MLServiceError
from app.schemas.common import ErrorResponse
from app.schemas.documents import DocumentAnalysisV2, SummaryLength, SummaryOptions
from app.services.documents import process_document

router = APIRouter(prefix="/v1", tags=["documents"])


@router.post(
    "/documents/analyze",
    response_model=DocumentAnalysisV2,
    responses={status: {"model": ErrorResponse} for status in (413, 415, 422, 502, 503, 504)},
)
async def analyze_document(
    file: Annotated[UploadFile, File()],
    settings: Annotated[Settings, Depends(get_settings)],
    material_id: Annotated[UUID | None, Form()] = None,
    length: Annotated[SummaryLength, Form()] = "short",
    max_words: Annotated[int | None, Form(ge=10, le=2000)] = None,
    language: Annotated[str, Form(pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]+)*$", max_length=35)] = "ru",
) -> DocumentAnalysisV2:
    try:
        data = await file.read(settings.max_upload_bytes + 1)
    finally:
        await file.close()
    if len(data) > settings.max_upload_bytes:
        raise MLServiceError("file_too_large", "Превышен лимит размера файла.", 413)
    return await run_in_threadpool(
        process_document,
        data,
        file.filename or "",
        material_id=material_id,
        options=SummaryOptions(length=length, max_words=max_words, language=language),
        settings=settings,
    )
