"""Explicit background alternatives; existing website contracts remain unchanged."""

import logging
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Response
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core import background_jobs as queue
from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.models import SpaceSummary
from app.schemas.background_job import BackgroundJobRead, MaterialParseResult
from app.schemas.space_summary import SpaceSummaryRead, SummaryGenerate
from app.schemas.test import TestGenerate, TestRead

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["background-jobs"])
ERRORS = {
    401: {"description": "Требуется действующий JWT"},
    404: {"description": "Свой объект или задача не найдены"},
    409: {"description": "Уже есть активная задача или изменились источники"},
    410: {"description": "Срок хранения задачи истёк"},
    429: {"description": "Превышено число активных задач пользователя"},
    503: {"description": "Очередь или хранилище недоступны"},
}
START = {"status_code": 202, "response_model": BackgroundJobRead, "responses": ERRORS}


def accepted(response, result):
    response.headers.update(
        {"Cache-Control": "no-store", "Location": result.status_url, "Retry-After": "1"}
    )
    return result


@router.post(
    "/spaces/{space_id}/summary/jobs", summary="Поставить генерацию выжимки в фон", **START
)
def queue_summary(
    space_id: UUID,
    response: Response,
    options: Annotated[SummaryGenerate | None, Body()] = None,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """202 только ставит задачу. Документы отправляются в ML отдельным worker после повторной проверки прав."""
    result = queue.enqueue(
        db,
        user,
        "summary",
        space_id=space_id,
        options=(options or SummaryGenerate()).model_dump(mode="json"),
    )
    return accepted(response, result)


@router.post("/spaces/{space_id}/tests/jobs", summary="Поставить генерацию теста в фон", **START)
def queue_test(
    space_id: UUID,
    options: TestGenerate,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return accepted(
        response,
        queue.enqueue(db, user, "test", space_id=space_id, options=options.model_dump(mode="json")),
    )


@router.post(
    "/spaces/{space_id}/summary/pdf-jobs",
    summary="Поставить PDF-экспорт сохранённой выжимки в фон",
    **START,
)
def queue_pdf(
    space_id: UUID,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Не запускает ML повторно; PDF создаётся только из текущей сохранённой выжимки."""
    return accepted(response, queue.enqueue(db, user, "summary_pdf", space_id=space_id))


@router.post(
    "/materials/{material_id}/parse-jobs",
    summary="Поставить разбор структуры своего материала в фон",
    **START,
)
def queue_parse(
    material_id: UUID,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Локальный разбор PDF/DOCX/TXT в worker; без вызова ML-провайдера."""
    return accepted(response, queue.enqueue(db, user, "material_parse", material_id=material_id))


def unavailable(db, error):
    db.rollback()
    logger.error("Background job read failed: %s", type(error).__name__)
    return HTTPException(
        status_code=503, detail="Не удалось получить задачу", headers={"Cache-Control": "no-store"}
    )


@router.get(
    "/jobs/{job_id}",
    response_model=BackgroundJobRead,
    responses=ERRORS,
    summary="Получить статус своей фоновой задачи",
)
def job_status(
    job_id: UUID,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """queued → running → succeeded/failed. Проверяется владелец задачи и доступ к её объекту."""
    response.headers["Cache-Control"] = "no-store"
    response.headers["Retry-After"] = "1"
    try:
        return BackgroundJobRead.model_validate(queue.load_job(job_id, user, db))
    except (SQLAlchemyError, ValidationError, ValueError) as error:
        raise unavailable(db, error) from None


@router.get(
    "/jobs/{job_id}/result",
    response_model=None,
    summary="Получить результат своей завершённой задачи",
    responses={
        **ERRORS,
        200: {
            "model": SpaceSummaryRead | TestRead | MaterialParseResult,
            "content": {"application/pdf": {"schema": {"type": "string", "format": "binary"}}},
        },
        202: {"model": BackgroundJobRead, "description": "Результат ещё не готов"},
    },
)
def job_result(
    job_id: UUID,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """202 — ждать; 200 — JSON/PDF; 409 — задача failed или результат устарел; 410 — истёк срок хранения."""
    response.headers["Cache-Control"] = "no-store"
    try:
        job = queue.load_job(job_id, user, db)
        if job.status in queue.ACTIVE:
            response.status_code = 202
            response.headers["Retry-After"] = "1"
            return BackgroundJobRead.model_validate(job)
        if job.status == "failed":
            raise HTTPException(status_code=409, detail={"job_id": str(job.id), "error": job.error})
        queue.validate_scope(job, user, db, sources=True)
        if job.kind == "summary_pdf":
            return FileResponse(
                queue.artifact_path(job.id),
                media_type="application/pdf",
                filename=f"summary_{job.space_id}.pdf",
                headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
            )
        if job.kind == "test":
            from app.api.tests import get_test

            return get_test(UUID(job.result["id"]), response=response, user=user, db=db)
        if job.kind == "summary":
            saved = db.scalar(select(SpaceSummary.id).where(SpaceSummary.space_id == job.space_id))
            if str(saved) != job.result["id"]:
                raise HTTPException(status_code=409, detail="Сохранённая выжимка изменилась")
            return SpaceSummaryRead.model_validate(job.result)
        return MaterialParseResult.model_validate(job.result)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="Файл результата не найден") from None
    except (SQLAlchemyError, ValidationError, ValueError, KeyError, OSError) as error:
        raise unavailable(db, error) from None
