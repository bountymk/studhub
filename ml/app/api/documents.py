from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, UploadFile
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings, get_settings
from app.core.errors import MLServiceError
from app.schemas.common import ErrorResponse
from app.schemas.documents import DocumentAnalysisV2, SpaceSummary, SummaryLength, SummaryOptions
from app.services.documents import SpaceMaterial, process_document, process_space
from app.services.preview import DocumentStructure, extract_structure

router = APIRouter(prefix="/v1", tags=["documents"])
SUMMARY_ERRORS = {status: {"model": ErrorResponse} for status in (413, 415, 422, 502, 503, 504)}


@router.post(
    "/documents/structure",
    response_model=DocumentStructure,
    responses={status: {"model": ErrorResponse} for status in (413, 415, 422)},
)
async def document_structure(
    file: Annotated[UploadFile, File()],
    settings: Annotated[Settings, Depends(get_settings)],
) -> DocumentStructure:
    try:
        data = await file.read(settings.max_upload_bytes + 1)
    finally:
        await file.close()
    return await run_in_threadpool(extract_structure, data, file.filename or "", settings)


@router.post(
    "/documents/analyze",
    response_model=DocumentAnalysisV2,
    responses=SUMMARY_ERRORS,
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


@router.post("/spaces/{space_id}/summary", response_model=SpaceSummary, responses=SUMMARY_ERRORS)
async def summarize_space(
    space_id: UUID,
    settings: Annotated[Settings, Depends(get_settings)],
    files: Annotated[list[UploadFile], File(min_length=1)],
    material_ids: Annotated[list[UUID], Form(min_length=1)],
    length: Annotated[SummaryLength, Form()] = "detailed",
    max_words: Annotated[int | None, Form(ge=10, le=2000)] = None,
    language: Annotated[str, Form(pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]+)*$", max_length=35)] = "ru",
) -> SpaceSummary:
    """Summarize the complete set of materials supplied for the space by Backend."""
    try:
        if len(files) != len(material_ids):
            raise MLServiceError(
                "invalid_material_selection", "Для каждого файла укажите один material_id."
            )
        return await run_in_threadpool(
            process_space,
            space_id,
            [
                SpaceMaterial(material_id, file.filename or "", file.file)
                for material_id, file in zip(material_ids, files, strict=True)
            ],
            options=SummaryOptions(length=length, max_words=max_words, language=language),
            settings=settings,
        )
    finally:
        for file in files:
            await file.close()
