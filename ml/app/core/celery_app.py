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
    worker_prefetch_multiplier=1,
    broker_transport_options={"socket_connect_timeout": 1, "socket_timeout": 2},
    redis_socket_connect_timeout=1,
    redis_socket_timeout=2,
    result_backend_transport_options={"retry_policy": {"max_retries": 0}},
    result_expires=86400,
    timezone="UTC",
    enable_utc=True,
)
