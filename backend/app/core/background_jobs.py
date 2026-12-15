"""PostgreSQL queue and access rules; API calls never perform heavy work."""

import hashlib
import logging
import stat
import uuid
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.spaces import _get_own_space
from app.core.config import settings
from app.core.material_access import accessible_material_query
from app.core.ml_errors import GenerationUnavailable
from app.core.security import CurrentUser
from app.models import BackgroundJob, Material, SpaceSummary

logger = logging.getLogger(__name__)
ACTIVE = ("queued", "running")
MAX_RESULT_BYTES = 16 * 1024 * 1024


def now():
    return datetime.now(UTC)


def safe_error(code, message, http_status=500, retryable=False):
    return {"code": code, "message": message, "http_status": http_status, "retryable": retryable}


def error_from_exception(error):
    if isinstance(error, GenerationUnavailable):
        return safe_error(error.code, error.detail, error.status_code, error.retryable)
    status = (
        error.status_code
        if isinstance(error, HTTPException)
        else (
            404
            if isinstance(error, FileNotFoundError)
            else 503
            if isinstance(error, OSError)
            else 500
        )
    )
    messages = {
        400: ("invalid_input", "Проверьте выбранные материалы и параметры."),
        401: ("access_revoked", "Доступ к операции изменился."),
        403: ("access_revoked", "Доступ к операции изменился."),
        404: ("source_unavailable", "Пространство или материал больше не доступны."),
        409: ("sources_changed", "Источники изменились или операция уже выполняется."),
        413: ("input_too_large", "Материалы превышают допустимый размер."),
        415: ("invalid_input", "Формат материала не поддерживается."),
        422: ("invalid_input", "Не удалось обработать материалы с заданными параметрами."),
        502: ("ml_invalid_response", "Сервис генерации вернул некорректный результат."),
        503: ("service_unavailable", "Сервис временно недоступен. Повторите попытку позже."),
        504: ("job_timeout", "Время выполнения истекло. Повторите попытку позже."),
    }
    code, message = messages.get(status, ("job_failed", "Не удалось выполнить фоновую операцию."))
    return safe_error(code, message, status, status in (502, 503, 504))


def source_ids(space_id, user, db):
    return set(
        db.scalars(accessible_material_query(user, db, space_id).with_only_columns(Material.id))
    )


def own_material(material_id, user, db):
    if material_id is None:
        raise HTTPException(status_code=404, detail="Свой материал не найден")
    material = db.get(Material, material_id)
    if material is None or material.user_id != user.id or material.space_id is None:
        raise HTTPException(status_code=404, detail="Свой материал не найден")
    _get_own_space(material.space_id, user, db)
    return material


def validate_scope(job, user, db, *, sources=False):
    if job.kind == "material_parse":
        own_material(job.material_id, user, db)
        return
    if job.space_id is None:
        raise HTTPException(status_code=404, detail="Пространство больше не доступно")
    _get_own_space(job.space_id, user, db)
    if not sources:
        return
    expected = {uuid.UUID(value) for value in job.payload["source_ids"]}
    current = source_ids(job.space_id, user, db)
    if not expected <= current or (job.kind != "test" and expected != current):
        raise HTTPException(status_code=409, detail="Состав или доступность материалов изменились")
    if job.kind == "summary_pdf":
        saved = db.scalar(select(SpaceSummary.id).where(SpaceSummary.space_id == job.space_id))
        if str(saved) != job.payload["summary_id"]:
            raise HTTPException(status_code=409, detail="Сохранённая выжимка изменилась")


def enqueue(db: Session, user: CurrentUser, kind, *, space_id=None, material_id=None, options=None):
    """Only cheap database checks; no uploaded bytes, parsing, PDF or provider calls."""
    payload = {"options": options or {}}
    try:
        if kind == "material_parse":
            own_material(material_id, user, db)
        else:
            _get_own_space(space_id, user, db)
            available = source_ids(space_id, user, db)
            if kind == "test":
                selected = {uuid.UUID(value) for value in payload["options"]["material_ids"]}
                if not selected <= available:
                    raise HTTPException(status_code=404, detail="Материалы не найдены")
            else:
                selected = available
                if kind == "summary" and not selected:
                    raise HTTPException(
                        status_code=400, detail="В пространстве нет доступных материалов"
                    )
                if kind == "summary" and len(selected) > settings.SUMMARY_MAX_MATERIALS:
                    raise HTTPException(status_code=413, detail="Слишком много материалов")
            payload["source_ids"] = sorted(str(value) for value in selected)
            if kind == "summary_pdf":
                saved = db.scalar(select(SpaceSummary.id).where(SpaceSummary.space_id == space_id))
                if saved is None:
                    raise HTTPException(status_code=404, detail="Выжимка ещё не создана")
                payload["summary_id"] = str(saved)
        lock_key = int.from_bytes(
            hashlib.sha256(f"background-queue:{user.id}".encode()).digest()[:8], "big", signed=True
        )
        db.execute(select(func.pg_advisory_xact_lock(lock_key)))
        db.execute(
            update(BackgroundJob)
            .where(
                BackgroundJob.user_id == user.id,
                BackgroundJob.status.in_(ACTIVE),
                BackgroundJob.expires_at <= now(),
            )
            .values(
                status="failed",
                run_token=None,
                finished_at=now(),
                error=safe_error("job_expired", "Срок ожидания задачи истёк.", 410),
            )
        )
        pending = db.scalar(
            select(func.count())
            .select_from(BackgroundJob)
            .where(
                BackgroundJob.user_id == user.id,
                BackgroundJob.status.in_(ACTIVE),
                BackgroundJob.expires_at > now(),
            )
        )
        if pending >= settings.JOB_MAX_PENDING_PER_USER:
            raise HTTPException(
                status_code=429,
                detail="Слишком много ожидающих задач",
                headers={"Retry-After": "10"},
            )
        job = BackgroundJob(
            id=uuid.uuid4(),
            user_id=user.id,
            kind=kind,
            status="queued",
            space_id=space_id,
            material_id=material_id,
            payload=payload,
            expires_at=now() + timedelta(seconds=settings.JOB_TTL_SECONDS),
        )
        db.add(job)
        db.flush()
        # Serialize before commit so a successfully queued request needs no extra DB read.
        from app.schemas.background_job import BackgroundJobRead

        result = BackgroundJobRead.model_validate(job)
        db.commit()
        return result
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError as error:
        db.rollback()
        if (
            isinstance(error, IntegrityError)
            and (getattr(error.orig, "sqlstate", None) or getattr(error.orig, "pgcode", None))
            == "23505"
        ):
            raise HTTPException(
                status_code=409, detail="Для этого объекта уже есть активная задача"
            ) from None
        logger.error("Cannot enqueue background job: %s", type(error).__name__)
        raise HTTPException(status_code=503, detail="Очередь задач недоступна") from None


def load_job(job_id, user, db):
    job = db.scalar(
        select(BackgroundJob).where(BackgroundJob.id == job_id, BackgroundJob.user_id == user.id)
    )
    if job is None:
        raise HTTPException(status_code=404, detail="Задача не найдена")
    if job.expires_at <= now():
        raise HTTPException(status_code=410, detail="Срок хранения задачи истёк")
    validate_scope(job, user, db)
    return job


def claim_next(db):
    job = db.scalar(
        select(BackgroundJob)
        .where(
            BackgroundJob.status == "queued",
            BackgroundJob.expires_at > now(),
        )
        .order_by(BackgroundJob.created_at, BackgroundJob.id)
        .with_for_update(skip_locked=True)
        .limit(1)
    )
    if job is None:
        db.rollback()
        return None
    job.status, job.run_token = "running", uuid.uuid4()
    job.started_at = job.heartbeat_at = now()
    claim = (job.id, job.run_token)
    db.commit()
    return claim


def heartbeat(db, job_id, token):
    changed = db.execute(
        update(BackgroundJob)
        .where(
            BackgroundJob.id == job_id,
            BackgroundJob.run_token == token,
            BackgroundJob.status == "running",
        )
        .values(heartbeat_at=now())
    ).rowcount
    db.commit()
    return bool(changed)


def fail_job(db, job_id, token, error):
    changed = db.execute(
        update(BackgroundJob)
        .where(
            BackgroundJob.id == job_id,
            BackgroundJob.run_token == token,
            BackgroundJob.status == "running",
        )
        .values(status="failed", error=error, finished_at=now(), run_token=None)
    ).rowcount
    db.commit()
    return bool(changed)


def recover_stale(db):
    """Never automatically repeat a potentially billable ML request after a crash."""
    interrupted = safe_error(
        "worker_interrupted",
        "Выполнение прервано. Проверьте результат и запустите новую задачу при необходимости.",
        503,
        True,
    )
    expired = safe_error("job_expired", "Срок ожидания задачи истёк.", 410)
    changed = db.execute(
        update(BackgroundJob)
        .where(
            BackgroundJob.status == "running",
            BackgroundJob.heartbeat_at < now() - timedelta(seconds=settings.JOB_LEASE_SECONDS),
        )
        .values(status="failed", error=interrupted, finished_at=now(), run_token=None)
    ).rowcount
    changed += db.execute(
        update(BackgroundJob)
        .where(
            BackgroundJob.status.in_(ACTIVE),
            BackgroundJob.expires_at <= now(),
        )
        .values(status="failed", error=expired, finished_at=now(), run_token=None)
    ).rowcount
    db.commit()
    return changed


def result_directory(*, create=False):
    directory = settings.upload_dir_path / ".jobs"
    if directory.is_symlink():
        raise OSError("Job result directory must not be a symbolic link")
    if create:
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    return directory


def artifact_path(job_id):
    identifier = uuid.UUID(str(job_id))
    directory = result_directory()
    path = directory / f"{identifier}.pdf"
    if not stat.S_ISREG(path.lstat().st_mode) or path.resolve().parent != directory.resolve():
        raise FileNotFoundError()
    return path


def cleanup_expired(db):
    """Keep expired metadata for one extra day; remove only known job artifacts."""
    jobs = db.scalars(
        select(BackgroundJob)
        .where(
            BackgroundJob.status.in_(("succeeded", "failed")),
            BackgroundJob.expires_at < now() - timedelta(days=1),
        )
        .order_by(BackgroundJob.expires_at)
        .limit(100)
    ).all()
    for job in jobs:
        (result_directory() / f"{job.id}.pdf").unlink(missing_ok=True)
        for temporary in result_directory().glob(f"{job.id}-*.tmp"):
            temporary.unlink(missing_ok=True)
        db.execute(delete(BackgroundJob).where(BackgroundJob.id == job.id))
    db.commit()
    return len(jobs)
