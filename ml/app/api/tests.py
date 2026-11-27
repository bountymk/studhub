"""Internal Backend-facing endpoints for test generation and review."""

from time import monotonic, time
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, UploadFile
from pydantic import Field, HttpUrl, TypeAdapter, ValidationError, computed_field
from starlette.concurrency import run_in_threadpool

from app.api.uploads import read_uploads
from app.core.config import Settings, get_settings
from app.core.errors import NO_TEXT_LAYER, TIMEOUT_EXCEEDED, MLServiceError, generation_timeout
from app.schemas.common import ContractModel, ErrorDetail, ErrorResponse, MaterialIds
from app.schemas.test_generation import (
    BatchTestOptions,
    Difficulty,
    QuestionTypes,
    TestDocumentV2,
    TestGenerationOptions,
)
from app.schemas.test_review import ReviewRequest, ReviewResult
from app.services.test_review import review_test
from app.services.tests import GENERATION_SECONDS, generate_test_from_materials

router = APIRouter(prefix="/v1/tests", tags=["tests"])
SUBMISSION_ERRORS = {status: {"model": ErrorResponse} for status in (413, 422, 503, 504)}


class JobPending(ContractModel):
    job_id: UUID
    status: Literal["queued", "running"]


class JobSucceeded(ContractModel):
    job_id: UUID
    status: Literal["succeeded"]
    test: TestDocumentV2


class JobFailed(ContractModel):
    job_id: UUID
    status: Literal["failed"]
    error: ErrorDetail

    @computed_field
    @property
    def retryable(self) -> bool:
        return self.error.code in {
            TIMEOUT_EXCEEDED,
            "provider_timeout",
            "provider_unavailable",
            "provider_rate_limited",
        }


JobStatus = Annotated[JobPending | JobSucceeded | JobFailed, Field(discriminator="status")]
job_result = TypeAdapter(JobStatus)


def _queue_unavailable() -> MLServiceError:
    return MLServiceError("queue_unavailable", "Очередь генерации временно недоступна.", 503)


def _generation_task():
    try:
        from app.tasks.generation import generate_test_job
    except ModuleNotFoundError as exc:
        if exc.name not in {"celery", "redis"}:
            raise
        raise _queue_unavailable() from exc
    return generate_test_job


def enqueue_test(
    data: bytes | list[bytes],
    filename: str | list[str],
    options: TestGenerationOptions | BatchTestOptions,
    deadline: float,
) -> JobPending:
    task = _generation_task()
    from kombu.exceptions import OperationalError
    from redis.exceptions import RedisError

    job_id = uuid4()
    remaining = deadline - time()
    if remaining <= 0:
        raise generation_timeout()
    try:
        task.backend.store_result(str(job_id), {"deadline": deadline}, state="QUEUED")
        task.apply_async(
            args=(data, filename, options.model_dump(mode="json"), deadline),
            task_id=str(job_id),
            expires=remaining,
            retry=False,
            argsrepr="(<uploads>, <filenames>, <options>, <deadline>)",
        )
    except (OperationalError, RedisError, OSError) as exc:
        raise _queue_unavailable() from exc
    return JobPending(job_id=job_id, status="queued")


def read_test_job(job_id: UUID) -> JobStatus:
    task = _generation_task()
    from celery.exceptions import TimeLimitExceeded
    from redis.exceptions import RedisError

    try:
        meta = task.backend.get_task_meta(str(job_id))
    except (RedisError, OSError) as exc:
        raise _queue_unavailable() from exc
    state, result = meta["status"], meta["result"]
    if state == "PENDING":
        raise MLServiceError("job_not_found", "Задание не найдено или срок хранения истёк.", 404)
    if state in ("QUEUED", "RUNNING") and result["deadline"] > time():
        return JobPending(job_id=job_id, status="queued" if state == "QUEUED" else "running")
    if state == "SUCCESS":
        try:
            if isinstance(result, dict) and result.get("status") == "failed":
                error = ErrorDetail.model_validate(result.get("error"))
                if error.code == "generation_timeout":
                    error = _timeout_detail()
                elif error.code == "ocr_required":
                    error.code = NO_TEXT_LAYER
                result = {**result, "error": error}
            return job_result.validate_python(result)
        except ValidationError as exc:
            raise MLServiceError(
                "invalid_job_result", "Некорректный результат задания.", 500
            ) from exc
    if state in ("QUEUED", "RUNNING", "REVOKED") or isinstance(result, TimeLimitExceeded):
        error = _timeout_detail()
    else:
        error = ErrorDetail(code="generation_failed", message="Не удалось сгенерировать тест.")
    return JobFailed(job_id=job_id, status="failed", error=error)


def _timeout_detail() -> ErrorDetail:
    error = generation_timeout()
    return ErrorDetail(code=error.code, message=error.message)


@router.post("/jobs", status_code=202, response_model=JobPending, responses=SUBMISSION_ERRORS)
async def start_generation(
    file: UploadFile,
    material_id: Annotated[UUID, Form()],
    source_url: Annotated[HttpUrl, Form()],
    count: Annotated[int, Form(ge=5, le=15)] = 9,
    difficulty: Annotated[Difficulty, Form()] = "medium",
    types: Annotated[QuestionTypes | None, Form()] = None,
    settings: Settings = Depends(get_settings),
) -> JobPending:
    deadline = time() + GENERATION_SECONDS
    [(data, filename)] = await read_uploads([file], settings)
    options = TestGenerationOptions(
        material_id=material_id,
        source_url=source_url,
        count=count,
        difficulty=difficulty,
        **({"types": types} if types is not None else {}),
    )
    return await run_in_threadpool(enqueue_test, data, filename, options, deadline)


@router.post("/jobs/batch", status_code=202, response_model=JobPending, responses=SUBMISSION_ERRORS)
async def start_batch_generation(
    files: Annotated[list[UploadFile], File(min_length=1)],
    material_ids: Annotated[MaterialIds, Form()],
    source_urls: Annotated[list[HttpUrl], Form(min_length=1)],
    count: Annotated[int, Form(ge=5, le=15)] = 9,
    difficulty: Annotated[Difficulty, Form()] = "medium",
    types: Annotated[QuestionTypes | None, Form()] = None,
    settings: Settings = Depends(get_settings),
) -> JobPending:
    """Submit the authorized files, material IDs and source URLs in the same order."""
    deadline = time() + GENERATION_SECONDS
    if len(files) != len(material_ids) or len(source_urls) != len(material_ids):
        raise MLServiceError(
            "invalid_material_selection", "Для каждого material_id нужны один файл и одна ссылка."
        )
    uploads = await read_uploads(files, settings)
    data, filenames = zip(*uploads, strict=True)
    options = BatchTestOptions(
        material_ids=material_ids,
        source_urls=source_urls,
        count=count,
        difficulty=difficulty,
        **({"types": types} if types is not None else {}),
    )
    return await run_in_threadpool(enqueue_test, list(data), list(filenames), options, deadline)


@router.post("/generate/batch", response_model=TestDocumentV2, responses=SUBMISSION_ERRORS)
async def generate_batch_sync(
    files: Annotated[list[UploadFile], File(min_length=1)],
    test_id: Annotated[UUID, Form()],
    material_ids: Annotated[MaterialIds, Form()],
    source_urls: Annotated[list[HttpUrl], Form(min_length=1)],
    count: Annotated[int, Form(ge=5, le=15)] = 9,
    difficulty: Annotated[Difficulty, Form()] = "medium",
    types: Annotated[QuestionTypes | None, Form()] = None,
    settings: Settings = Depends(get_settings),
) -> TestDocumentV2:
    """Synchronous internal contract: no Celery task, worker or Redis connection."""
    deadline = monotonic() + GENERATION_SECONDS
    if len(files) != len(material_ids) or len(source_urls) != len(material_ids):
        raise MLServiceError(
            "invalid_material_selection", "Для каждого material_id нужны один файл и одна ссылка."
        )
    uploads = await read_uploads(files, settings)
    options = BatchTestOptions(
        material_ids=material_ids,
        source_urls=source_urls,
        count=count,
        difficulty=difficulty,
        **({"types": types} if types is not None else {}),
    )
    return await run_in_threadpool(
        generate_test_from_materials,
        uploads,
        test_id=test_id,
        options=options,
        settings=settings,
        deadline=deadline,
    )


@router.get(
    "/jobs/{job_id}",
    response_model=JobStatus,
    responses={
        200: {"description": "Job state, including NO_TEXT_LAYER and TIMEOUT_EXCEEDED failures"},
        **{status: {"model": ErrorResponse} for status in (404, 422, 500, 503)},
    },
)
def generation_status(job_id: UUID) -> JobStatus:
    return read_test_job(job_id)


@router.post("/review", response_model=ReviewResult, responses={422: {"model": ErrorResponse}})
def submit_attempt(request: ReviewRequest) -> ReviewResult:
    return review_test(request)
