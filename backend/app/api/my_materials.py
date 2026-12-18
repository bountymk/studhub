"""Uploader-only collection with literal search and stable keyset pagination."""

import base64
import binascii
import hashlib
import json
import logging
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import or_, select, tuple_
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.models import Material, Space
from app.schemas.material import MaterialRead, MyMaterialRead, MyMaterialsPage

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/users/me/materials", tags=["my-materials"])
Privacy = Literal["all", "public", "private"]


class _Cursor(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: Literal[1]
    created_at: AwareDatetime
    material_id: UUID
    scope: str = Field(pattern=r"^[0-9a-f]{64}$")


def _scope(user_id, search, privacy, subject_id):
    context = json.dumps(
        [str(user_id), search, privacy, str(subject_id) if subject_id else None],
        ensure_ascii=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(context.encode("utf-8")).hexdigest()


def _encode_cursor(material, scope):
    payload = _Cursor(
        version=1,
        created_at=material.created_at,
        material_id=material.id,
        scope=scope,
    ).model_dump_json()
    return base64.urlsafe_b64encode(payload.encode("utf-8")).decode("ascii").rstrip("=")


def _decode_cursor(value, scope):
    try:
        raw = base64.b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
        position = _Cursor.model_validate_json(raw)
        if position.scope != scope:
            raise ValueError("Cursor context changed")
        return position
    except (binascii.Error, ValueError, UnicodeError, RecursionError):
        raise HTTPException(
            status_code=422,
            detail="Некорректный курсор или изменились фильтры. Начните со страницы без cursor",
        ) from None


@router.get(
    "",
    response_model=MyMaterialsPage,
    summary="Получить свои загруженные материалы с поиском и фильтрами",
    description=(
        "Только оригиналы с user_id текущего пользователя, включая его приватные материалы. "
        "Чужие файлы, подписки и привязки список не расширяют. Поиск без учёта регистра "
        "по названию, автору и описанию; %, _ и / ищутся как обычные символы. "
        "public/private определяется собственным флагом материала независимо от пространства. "
        "Сортировка: created_at DESC, id DESC. Передайте next_cursor из предыдущего ответа "
        "с теми же фильтрами; при смене фильтров уберите cursor. Курсор не является снимком БД."
    ),
    responses={
        401: {"description": "Требуется авторизация"},
        422: {"description": "Некорректные параметры или курсор"},
        503: {"description": "Ошибка чтения материалов из БД"},
    },
)
def list_my_materials(
    response: Response,
    search: str | None = Query(default=None, pattern=r"^[^\x00]+$", min_length=1, max_length=200),
    privacy: Privacy = Query(default="all"),
    subject_id: UUID | None = Query(default=None, description="UUID предмета материала"),
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = Query(
        default=None, min_length=1, max_length=512, pattern=r"^[A-Za-z0-9_-]+$"
    ),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    needle = search.strip() if search is not None else None
    if needle == "":
        raise HTTPException(status_code=422, detail="Поисковая строка не должна быть пустой")
    scope = _scope(user.id, needle, privacy, subject_id)
    position = _decode_cursor(cursor, scope) if cursor is not None else None
    try:
        statement = (
            select(Material, Material.is_public)
            .join(Space, Space.id == Material.space_id)
            .where(Material.user_id == user.id)
        )
        if privacy != "all":
            statement = statement.where(Material.is_public.is_(privacy == "public"))
        if subject_id is not None:
            statement = statement.where(Material.subject_id == subject_id)
        if needle is not None:
            statement = statement.where(
                or_(
                    Material.title.icontains(needle, autoescape=True),
                    Material.authors.icontains(needle, autoescape=True),
                    Material.description.icontains(needle, autoescape=True),
                )
            )
        if position is not None:
            statement = statement.where(
                tuple_(Material.created_at, Material.id)
                < tuple_(position.created_at, position.material_id)
            )
        rows = db.execute(
            statement.order_by(Material.created_at.desc(), Material.id.desc()).limit(limit + 1)
        ).all()
        has_more = len(rows) > limit
        visible = rows[:limit]
        return MyMaterialsPage(
            items=[
                MyMaterialRead(
                    **MaterialRead.model_validate(material).model_dump(),
                )
                for material, _is_public in visible
            ],
            next_cursor=_encode_cursor(visible[-1][0], scope) if has_more else None,
            has_more=has_more,
            limit=limit,
        )
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось получить свои материалы: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось получить свои материалы") from None
