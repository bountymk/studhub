"""Read-only preview of a strictly public space before subscribing to it."""

from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.spaces import _space_details
from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.schemas.space import PublicSpacePreviewRead

router = APIRouter(prefix="/api/v1/spaces/public", tags=["public-spaces"])


@router.get(
    "/{space_id}/preview",
    response_model=PublicSpacePreviewRead,
    summary="Предпросмотр публичного пространства перед добавлением",
    description=(
        "Метаданные пространства, доступные оригиналы и привязки, готовые тесты без ключей "
        "ответов, сохранённые выжимки и summary_status. Приватное пространство даёт 404 "
        "даже владельцу; подписка не открывает его предпросмотр. not_generated — выжимки нет, "
        "ready — сохранённая выжимка соответствует доступным источникам, outdated — состав "
        "источников или доступ к ним изменился, её текст скрыт. limit/offset относятся только "
        "к materials.items. Файлы и ML для предпросмотра не используются."
    ),
    responses={
        401: {"description": "Требуется авторизация"},
        404: {"description": "Публичное пространство не найдено"},
        422: {"description": "Некорректный UUID или параметры страницы"},
        503: {"description": "Ошибка чтения сохранённых данных пространства"},
    },
)
def preview_public_space(
    space_id: UUID,
    response: Response,
    limit: int = Query(default=10, ge=1, le=100, description="Материалов на странице"),
    offset: int = Query(default=0, ge=0, description="Количество пропускаемых материалов"),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    return _space_details(space_id, limit, offset, user, db, public_only=True)
