"""Celery entry point for generation jobs, with a deadline that includes queue time."""

from time import monotonic, time
from uuid import UUID

from app.core.celery_app import celery_app
from app.core.config import get_settings
from app.core.errors import MLServiceError
from app.schemas.test_generation import TestGenerationOptions
from app.services.tests import GENERATION_SECONDS, generate_test

TASK_TIMEOUT = {"code": "generation_timeout", "message": "Истекло время генерации теста."}


@celery_app.task(
    bind=True, name="studyhub.generate_test", time_limit=GENERATION_SECONDS, track_started=False
)
def generate_test_job(self, data: bytes, filename: str, options: dict, deadline: float) -> dict:
    job_id = self.request.id
    remaining = deadline - time()
    if remaining <= 0:
        return {"job_id": job_id, "status": "failed", "error": TASK_TIMEOUT}
    local_deadline = monotonic() + remaining
    self.update_state(state="RUNNING", meta={"deadline": deadline})
    try:
        result = generate_test(
            data,
            filename,
            test_id=UUID(job_id),
            options=TestGenerationOptions.model_validate(options),
            settings=get_settings(),
            deadline=local_deadline,
        )
        return {"job_id": job_id, "status": "succeeded", "test": result.model_dump(mode="json")}
    except MLServiceError as exc:
        return {
            "job_id": job_id,
            "status": "failed",
            "error": {"code": exc.code, "message": exc.message},
        }
