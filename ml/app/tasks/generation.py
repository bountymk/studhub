"""Celery entry point for generation jobs, with a deadline that includes queue time."""

from time import monotonic, time
from uuid import UUID

from app.core.celery_app import celery_app
from app.core.config import get_settings
from app.core.errors import MLServiceError, generation_timeout
from app.schemas.test_generation import BatchTestOptions, TestGenerationOptions
from app.services.tests import GENERATION_SECONDS, generate_test, generate_test_from_materials


@celery_app.task(
    bind=True, name="studyhub.generate_test", time_limit=GENERATION_SECONDS, track_started=False
)
def generate_test_job(
    self, data: bytes | list[bytes], filename: str | list[str], options: dict, deadline: float
) -> dict:
    job_id = self.request.id
    try:
        remaining = deadline - time()
        if remaining <= 0:
            raise generation_timeout()
        local_deadline = monotonic() + remaining
        self.update_state(state="RUNNING", meta={"deadline": deadline})
        if isinstance(data, list) and isinstance(filename, list):
            result = generate_test_from_materials(
                list(zip(data, filename, strict=True)),
                test_id=UUID(job_id),
                options=BatchTestOptions.model_validate(options),
                settings=get_settings(),
                deadline=local_deadline,
            )
        elif isinstance(data, bytes) and isinstance(filename, str):
            result = generate_test(
                data,
                filename,
                test_id=UUID(job_id),
                options=TestGenerationOptions.model_validate(options),
                settings=get_settings(),
                deadline=local_deadline,
            )
        else:
            raise ValueError("Invalid queued file arguments")
        test = result.model_dump(mode="json")
        if monotonic() >= local_deadline:
            raise generation_timeout()
        return {"job_id": job_id, "status": "succeeded", "test": test}
    except MLServiceError as exc:
        error = generation_timeout() if time() >= deadline else exc
        return {
            "job_id": job_id,
            "status": "failed",
            "error": {"code": error.code, "message": error.message},
        }
