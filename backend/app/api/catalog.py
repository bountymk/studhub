import hashlib
import hmac
import logging
import uuid
from datetime import datetime, timezone
from time import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select, true
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, aliased

from app.api.materials import _get_material_file_path, _material_file_response
from app.core.config import settings
from app.core.database import get_db
from app.core.material_access import accessible_material_query
from app.core.security import CurrentUser, get_current_user
from app.models import Material, Space, SpaceMaterial
from app.schemas.material import (
    CatalogMaterialRead,
    MaterialDownloadLink,
    MaterialPage,
    MaterialRead,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/materials", tags=["catalog"])


CatalogSort = Literal["date_desc", "date_asc", "title_asc", "title_desc", "popular", "popular_asc", "size", "size_asc"]


def _catalog_ordering(columns, sort: CatalogSort):
    return {
        "date_desc": (columns.created_at.desc(), columns.id),
        "date_asc": (columns.created_at, columns.id),
        "title_asc": (func.lower(columns.title), columns.id),
        "title_desc": (func.lower(columns.title).desc(), columns.id),
        "popular": (columns.additions_count.desc(), columns.id),
        "popular_asc": (columns.additions_count, columns.id),
        "size": (columns.file_size_bytes.desc().nulls_last(), columns.id),
        "size_asc": (columns.file_size_bytes.asc().nulls_last(), columns.id),
    }[sort]


@router.get(
    "",
    response_model=MaterialPage,
    summary="Получить каталог материалов",
    responses={
        404: {"description": "Выбранное пространство недоступно"},
        503: {"description": "Ошибка получения каталога из БД"},
    },
)
def list_catalog_materials(
    response: Response,
    subject_id: uuid.UUID | None = Query(default=None, description="UUID предмета"),
    space_id: uuid.UUID | None = Query(default=None, description="Материалы своего или публичного пространства"),
    search: str | None = Query(default=None, pattern=r"^[^\x00]+$", min_length=1, max_length=200, description="Поиск по названию, авторам и описанию"),
    sort: CatalogSort = "date_desc",
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        additions = (
            select(SpaceMaterial.material_id, func.count().label("additions_count"))
            .group_by(SpaceMaterial.material_id)
            .subquery()
        )
        query = (
            accessible_material_query(user, db, space_id)
            .add_columns(func.coalesce(additions.c.additions_count, 0).label("additions_count"))
            .outerjoin(additions, additions.c.material_id == Material.id)
        )
        query = query.where(Material.is_public.is_(True), Material.space_id.is_not(None))
        if subject_id is not None:
            query = query.where(Material.subject_id == subject_id)
        if search is not None:
            needle = search.strip()
            query = query.where(or_(
                Material.title.icontains(needle, autoescape=True),
                Material.authors.icontains(needle, autoescape=True),
                Material.description.icontains(needle, autoescape=True),
            ))
        # Страница и total читаются одной SQL-командой в общем снимке данных.
        filtered = query.cte("catalog_materials")
        page = (
            select(filtered).order_by(*_catalog_ordering(filtered.c, sort))
            .limit(limit).offset(offset).subquery()
        )
        totals = select(func.count().label("total")).select_from(filtered).subquery()
        material = aliased(Material, page)
        statement = (
            select(material, page.c.additions_count, totals.c.total)
            .select_from(totals).outerjoin(page, true())
            .order_by(*_catalog_ordering(page.c, sort))
        )
        rows = db.execute(statement).all()
        items = [
            CatalogMaterialRead(
                **MaterialRead.model_validate(row[0]).model_dump(), additions_count=row.additions_count
            )
            for row in rows if row[0] is not None
        ]
        return MaterialPage(items=items, total=rows[0].total, limit=limit, offset=offset)
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось получить каталог материалов: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось получить каталог материалов") from exc


def _get_public_material(material_id: uuid.UUID, db: Session) -> Material:
    try:
        material = db.scalar(
            select(Material)
            .join(Space, Space.id == Material.space_id)
            .where(Material.id == material_id, Material.is_public.is_(True))
        )
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось получить материал каталога: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось получить материал") from exc
    if material is None:
        raise HTTPException(status_code=404, detail="Материал не найден")
    return material


def _link_signature(material_id: uuid.UUID, expires: int) -> str:
    secret = settings.MATERIAL_LINK_SECRET.get_secret_value()
    if len(secret) < 32:
        raise HTTPException(status_code=503, detail="Подписание ссылок не настроено")
    payload = f"catalog-material:{material_id}:{expires}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


@router.post(
    "/{material_id}/download-link",
    response_model=MaterialDownloadLink,
    summary="Создать временную ссылку на скачивание",
    responses={
        404: {"description": "Публичный материал или его файл не найден"},
        503: {"description": "Ошибка БД или настройки подписи"},
    },
)
def create_material_download_link(
    material_id: uuid.UUID,
    request: Request,
    response: Response,
    expires_in: int = Query(default=300, ge=1, le=3600, description="Срок действия в секундах"),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    material = _get_public_material(material_id, db)
    _get_material_file_path(material)
    expires = int(time()) + expires_in
    signature = _link_signature(material_id, expires)
    url = request.url_for("download_catalog_material", material_id=material_id).include_query_params(
        expires=expires, signature=signature
    )
    response.headers["Cache-Control"] = "no-store"
    return MaterialDownloadLink(url=str(url), expires_at=datetime.fromtimestamp(expires, timezone.utc))


@router.get(
    "/{material_id}/file",
    response_class=FileResponse,
    summary="Скачать материал по временной ссылке",
    responses={
        200: {"description": "Файл материала", "content": {"application/octet-stream": {}}},
        403: {"description": "Ссылка просрочена или подпись неверна"},
        404: {"description": "Публичный материал или его файл не найден"},
        503: {"description": "Ошибка БД или настройки подписи"},
    },
)
def download_catalog_material(
    material_id: uuid.UUID,
    expires: int = Query(ge=0),
    signature: str = Query(min_length=64, max_length=64, pattern="^[0-9a-f]{64}$"),
    db: Session = Depends(get_db),
):
    expected_signature = _link_signature(material_id, expires)
    if expires <= time() or not hmac.compare_digest(signature, expected_signature):
        raise HTTPException(status_code=403, detail="Ссылка недействительна или срок её действия истёк")
    material = _get_public_material(material_id, db)
    response = _material_file_response(material)
    response.headers["Cache-Control"] = "no-store"
    return response
