"""Авторизованная потоковая отдача оригинала для предпросмотра."""

import logging
import stat
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.materials import FILE_TYPES, _get_material_file_path
from app.core.config import settings
from app.core.database import get_db
from app.core.material_access import can_read_material
from app.core.security import CurrentUser, get_current_user
from app.models import Material

router = APIRouter(prefix="/api/v1/catalog/materials", tags=["catalog"])
logger = logging.getLogger(__name__)
PREVIEW_HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'",
}
BINARY_CONTENT = {
    media: {"schema": {"type": "string", "format": "binary"}}
    for media in FILE_TYPES.values()
}


def _previewable_material(db: Session, material_id: UUID, user: CurrentUser) -> Material:
    material = db.get(Material, material_id)
    if material is None:
        raise HTTPException(
            status_code=404, detail="Материал не найден", headers=PREVIEW_HEADERS
        )
    if not can_read_material(material, user, db):
        raise HTTPException(
            status_code=403,
            detail="Нет доступа к материалу",
            headers=PREVIEW_HEADERS,
        )
    return material


@router.get(
    "/{material_id}/preview-structure",
    summary="Получить страницы и оглавление материала",
)
def preview_structure(
    material_id: UUID,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        material = _previewable_material(db, material_id, user)
        if not stat.S_ISREG(_get_material_file_path(material).lstat().st_mode):
            raise FileNotFoundError()
        return JSONResponse(material.preview_structure or {"status": "pending"}, headers=PREVIEW_HEADERS)
    except FileNotFoundError:
        raise HTTPException(
            status_code=404, detail="Файл материала не найден", headers=PREVIEW_HEADERS
        ) from None
    except (SQLAlchemyError, OSError) as exc:
        logger.error("Не удалось прочитать структуру материала: %s", type(exc).__name__)
        raise HTTPException(
            status_code=503, detail="Не удалось получить структуру материала", headers=PREVIEW_HEADERS
        ) from None


@router.get(
    "/{material_id}/preview",
    response_class=FileResponse,
    summary="Безопасно просмотреть файл материала целиком или по диапазону байтов",
    description=(
        "Доступен автору либо при material.is_public=true. JWT проверяется при каждом запросе, "
        "включая Range. Публичность пространства, подписка или привязка не открывают приватный "
        "материал. Возвращает исходный PDF/DOCX/TXT потоком с inline Content-Disposition, "
        "без внутренних путей или перенаправления в хранилище. Range: bytes=0-65535 позволяет "
        "запросить часть файла (206); без Range возвращается весь файл потоком (200). "
        "Преобразование DOCX в страницы этим методом не выполняется."
    ),
    responses={
        200: {"description": "Оригинал файла потоком", "content": BINARY_CONTENT},
        206: {
            "description": "Запрошенная часть файла, Content-Range указывает границы",
            "content": BINARY_CONTENT,
        },
        400: {"description": "Неверный синтаксис Range"},
        401: {"description": "Требуется действующий JWT"},
        403: {"description": "Чужой приватный материал"},
        404: {"description": "Материал или его локальный файл не найден"},
        416: {"description": "Range выходит за границы файла"},
        422: {"description": "Неверный UUID или слишком длинные заголовки"},
        503: {"description": "Ошибка чтения БД или хранилища"},
    },
)
def preview_material(
    material_id: UUID,
    # FileResponse обрабатывает Range/If-Range; параметры описывают их в Swagger.
    range_header: str | None = Header(default=None, alias="Range", max_length=8192),
    if_range: str | None = Header(default=None, alias="If-Range", max_length=256),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        material = _previewable_material(db, material_id, user)
        path = _get_material_file_path(material)
        # Не следуем символьным ссылкам и не отдаём ничего вне папки загрузки.
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode):
            raise HTTPException(
                status_code=404,
                detail="Файл материала не найден",
                headers=PREVIEW_HEADERS,
            )
        root = settings.upload_dir_path.resolve(strict=True)
        resolved = path.resolve(strict=True)
        if resolved.parent != root:
            raise HTTPException(
                status_code=404,
                detail="Файл материала не найден",
                headers=PREVIEW_HEADERS,
            )
        # Проверяем возможность чтения до отправки HTTP-заголовков; содержимое не читаем.
        with resolved.open("rb"):
            pass
        return FileResponse(
            resolved,
            stat_result=info,
            media_type=FILE_TYPES[material.file_type],
            filename=f"material_{material.id}.{material.file_type}",
            content_disposition_type="inline",
            headers=PREVIEW_HEADERS,
        )
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error(
            "Не удалось прочитать материал для предпросмотра: %s", type(exc).__name__
        )
        raise HTTPException(
            status_code=503,
            detail="Не удалось получить материал",
            headers=PREVIEW_HEADERS,
        ) from None
    except FileNotFoundError:
        raise HTTPException(
            status_code=404, detail="Файл материала не найден", headers=PREVIEW_HEADERS
        ) from None
    except OSError as exc:
        logger.error("Не удалось открыть файл предпросмотра: %s", type(exc).__name__)
        raise HTTPException(
            status_code=503,
            detail="Не удалось прочитать файл материала",
            headers=PREVIEW_HEADERS,
        ) from None
