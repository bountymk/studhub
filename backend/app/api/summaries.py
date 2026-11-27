import hashlib
import logging
import uuid
from contextlib import ExitStack
from datetime import datetime, timezone

from fastapi import APIRouter, Body, Depends, HTTPException, Response
from pydantic import ValidationError
from reportlab.pdfbase.ttfonts import TTFError
from reportlab.platypus.doctemplate import LayoutError
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.materials import FILE_TYPES, _get_material_file_path
from app.api.spaces import _get_own_space
from app.core.config import settings
from app.core.database import get_db
from app.core.material_access import accessible_material_query
from app.core.security import CurrentUser, get_current_user
from app.core.summary_ml import SummaryUpload, generate_space_summary
from app.core.summary_pdf import render_summary_pdf
from app.models import Material, SpaceSummary
from app.schemas.space_summary import SpaceSummaryRead, SummaryGenerate

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/spaces", tags=["summaries"])
ERRORS = {
    401: {"description": "Требуется авторизация"},
    404: {"description": "Своё пространство или сохранённая выжимка не найдены"},
    409: {"description": "Генерация уже идёт или состав/доступность материалов изменились"},
    503: {"description": "БД или ML-сервис недоступны"},
}


def _materials(space_id, user, db):
    return list(db.scalars(accessible_material_query(user, db, space_id).order_by(Material.id)))


def _source_ids(space_id, user, db):
    return set(db.scalars(accessible_material_query(user, db, space_id).with_only_columns(Material.id)))


def _stale():
    return HTTPException(status_code=409, detail="Состав или доступность материалов изменились. Создайте выжимку заново")


@router.post(
    "/{space_id}/summary/generate", response_model=SpaceSummaryRead,
    summary="Создать и сохранить общую выжимку своего пространства",
    description="Синхронно вызывает ML по всем доступным оригиналам и привязкам. JWT в ML не передаётся. "
    "Повторная успешная генерация заменяет сохранённую выжимку. Ошибка сохраняет предыдущий результат.",
    responses={**ERRORS, 400: {"description": "Нет доступных материалов"}, 413: {"description": "Превышены лимиты"},
               415: {"description": "Неподдерживаемый формат"}, 502: {"description": "Ошибка контракта ML"},
               504: {"description": "Истекло время генерации"}},
)
def generate_summary(
    space_id: uuid.UUID,
    options: SummaryGenerate | None = Body(default=None),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    options = options or SummaryGenerate()
    try:
        _get_own_space(space_id, user, db)
        # Блокировка отдельная для каждого пространства, снимается при commit/rollback.
        lock_key = int.from_bytes(hashlib.sha256(b"space-summary:" + space_id.bytes).digest()[:8], "big", signed=True)
        if not db.scalar(select(func.pg_try_advisory_xact_lock(lock_key))):
            raise HTTPException(status_code=409, detail="Генерация выжимки этого пространства уже идёт")
        materials = _materials(space_id, user, db)
        if not materials:
            raise HTTPException(status_code=400, detail="В пространстве нет доступных материалов")
        if len(materials) > settings.SUMMARY_MAX_MATERIALS:
            raise HTTPException(status_code=413, detail="Слишком много материалов для одной выжимки")
        with ExitStack() as stack:
            uploads, total = [], 0
            for material in materials:
                path = _get_material_file_path(material)
                if path.is_symlink():
                    raise HTTPException(status_code=409, detail="Файл материала недоступен для генерации")
                file = stack.enter_context(path.open("rb"))
                digest, size = hashlib.sha256(), 0
                while chunk := file.read(1024 * 1024):
                    size += len(chunk)
                    total += len(chunk)
                    if size > settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024 or total > settings.SUMMARY_MAX_TOTAL_SIZE_MB * 1024 * 1024:
                        raise HTTPException(status_code=413, detail="Материалы превышают допустимый размер")
                    digest.update(chunk)
                if not size:
                    raise HTTPException(status_code=422, detail="Файл материала пуст")
                file.seek(0)
                name = "".join(c for c in material.title if c >= " ").replace("/", "_").replace("\\", "_").replace('"', "_")[:190]
                uploads.append(SummaryUpload(
                    material.id, f"{name or material.id}.{material.file_type}",
                    FILE_TYPES[material.file_type], file, digest.hexdigest(), size, material.file_type,
                ))
            result = generate_space_summary(space_id, uploads, options)
        _get_own_space(space_id, user, db)
        if _source_ids(space_id, user, db) != {item.material_id for item in result.materials}:
            raise _stale()
        statement = insert(SpaceSummary).values(
            id=result.id, space_id=space_id, payload=result.model_dump(mode="json"),
            created_at=datetime.now(timezone.utc),
        )
        db.execute(statement.on_conflict_do_update(
            constraint="space_summary_space_id_key",
            set_={"id": statement.excluded.id, "payload": statement.excluded.payload,
                  "created_at": statement.excluded.created_at},
        ))
        db.commit()
        return result
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось сохранить выжимку: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось сохранить выжимку") from None
    except OSError:
        db.rollback()
        raise HTTPException(status_code=503, detail="Не удалось прочитать файлы материалов") from None
    except HTTPException:
        db.rollback()
        raise


@router.get(
    "/{space_id}/summary/export-pdf",
    summary="Скачать сохранённую общую выжимку своего пространства",
    description="Использует сохранённый результат без повторного вызова ML. "
    "При изменении состава или закрытии доступа к источникам нужна новая генерация.",
    responses={**ERRORS, 200: {"content": {"application/pdf": {"schema": {"type": "string", "format": "binary"}}}}},
    response_class=Response,
)
def export_summary_pdf(
    space_id: uuid.UUID,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        space = _get_own_space(space_id, user, db)
        saved = db.scalar(select(SpaceSummary).where(SpaceSummary.space_id == space_id))
        if saved is None:
            raise HTTPException(status_code=404, detail="Выжимка ещё не создана")
        result = SpaceSummaryRead.model_validate(saved.payload)
        if result.space_id != space_id or result.id != saved.id:
            raise ValueError("Invalid stored summary")
        if _source_ids(space_id, user, db) != {item.material_id for item in result.materials}:
            raise _stale()
        content = render_summary_pdf(space.title, result)
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось получить выжимку: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось получить выжимку") from None
    except (ValidationError, ValueError, OSError, TTFError, LayoutError):
        raise HTTPException(status_code=503, detail="Не удалось сформировать PDF") from None
    return Response(content, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="summary_{space_id}.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    })
