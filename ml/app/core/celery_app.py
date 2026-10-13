from celery import Celery

from app.core.config import get_settings

settings = get_settings()
celery_app = Celery(
    "studyhub_ml",
    broker=settings.redis_url,
    backend=settings.celery_result_backend,
    include=["app.tasks.generation"],
)
celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_track_started=True,
    result_expires=86400,
    timezone="UTC",
    enable_utc=True,
)
