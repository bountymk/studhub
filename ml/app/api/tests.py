"""Internal Backend-facing endpoints for test generation and review."""

from time import time
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Form, UploadFile
from pydantic import Field, HttpUrl, TypeAdapter, ValidationError
from starlette.concurrency import run_in_threadpool

from app.core.config import Settings, get_settings
from app.core.errors import MLServiceError
from app.schemas.common import ContractModel, ErrorDetail
from app.schemas.test_generation import Difficulty, TestDocumentV2, TestGenerationOptions
from app.schemas.test_review import ReviewRequest, ReviewResult
from app.services.test_review import review_test
from app.services.tests import GENERATION_SECONDS

router = APIRouter(prefix="/v1/tests", tags=["tests"])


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


def enqueue_test(data: bytes, filename: str, options: TestGenerationOptions, deadline: float):
    task = _generation_task()
    from kombu.exceptions import OperationalError
    from redis.exceptions import RedisError

    job_id = uuid4()
    remaining = deadline - time()
    if remaining <= 0:
        raise MLServiceError("generation_timeout", "Истекло время генерации теста.", 504)
    try:
        task.backend.store_result(str(job_id), {"deadline": deadline}, state="QUEUED")
        task.apply_async(
            args=(data, filename, options.model_dump(mode="json"), deadline),
            task_id=str(job_id),
            expires=remaining,
            retry=False,
            argsrepr="(<document>, <filename>, <options>, <deadline>)",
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
            return job_result.validate_python(result)
        except ValidationError as exc:
            raise MLServiceError(
                "invalid_job_result", "Некорректный результат задания.", 500
            ) from exc
    if state in ("QUEUED", "RUNNING", "REVOKED") or isinstance(result, TimeLimitExceeded):
        error = ErrorDetail(code="generation_timeout", message="Истекло время генерации теста.")
    else:
        error = ErrorDetail(code="generation_failed", message="Не удалось сгенерировать тест.")
    return JobFailed(job_id=job_id, status="failed", error=error)


@router.post("/jobs", status_code=202, response_model=JobPending)
async def start_generation(
    file: UploadFile,
    material_id: Annotated[UUID, Form()],
    source_url: Annotated[HttpUrl, Form()],
    count: Annotated[int, Form(ge=5, le=15)] = 9,
    difficulty: Annotated[Difficulty, Form()] = "medium",
    settings: Settings = Depends(get_settings),
) -> JobPending:
    deadline = time() + GENERATION_SECONDS
    try:
        data = await file.read(settings.max_upload_bytes + 1)
    finally:
        await file.close()
    if not data:
        raise MLServiceError("empty_document", "Передайте непустой файл.")
    if len(data) > settings.max_upload_bytes:
        raise MLServiceError("file_too_large", "Превышен лимит размера файла.", 413)
    options = TestGenerationOptions(
        material_id=material_id, source_url=source_url, count=count, difficulty=difficulty
    )
    return await run_in_threadpool(enqueue_test, data, file.filename or "", options, deadline)


@router.get("/jobs/{job_id}", response_model=JobStatus)
def generation_status(job_id: UUID) -> JobStatus:
    return read_test_job(job_id)


@router.post("/review", response_model=ReviewResult)
def submit_attempt(request: ReviewRequest) -> ReviewResult:
    return review_test(request)
