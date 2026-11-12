import hashlib
import hmac
import logging
import uuid
from datetime import datetime, timezone
from time import time
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from sqlalchemy import func, select, true
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, aliased

from app.api.materials import _get_material_file_path, _material_file_response
from app.core.config import settings
from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.models import Material, Space
from app.schemas.material import MaterialDownloadLink, MaterialPage

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/materials", tags=["catalog"])


@router.get(
    "",
    response_model=MaterialPage,
    summary="Получить каталог публичных материалов",
    responses={503: {"description": "Ошибка получения каталога из БД"}},
)
def list_catalog_materials(
    subject_id: uuid.UUID | None = Query(default=None, description="UUID предмета"),
    search: str | None = Query(default=None, min_length=1, max_length=200, description="Часть названия без учёта регистра"),
    sort: Literal["date_desc", "title_asc"] = "date_desc",
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = select(Material).join(Space, Space.id == Material.space_id).where(Space.is_public.is_(True))
    if subject_id is not None:
        query = query.where(Material.subject_id == subject_id)
    if search is not None:
        query = query.where(Material.title.icontains(search.strip(), autoescape=True))

    # Одна SQL-команда даёт странице и total общий снимок данных.
    filtered = query.cte("catalog_materials")
    ordering = (
        (filtered.c.created_at.desc(), filtered.c.id)
        if sort == "date_desc"
        else (func.lower(filtered.c.title), filtered.c.id)
    )
    page = select(filtered).order_by(*ordering).limit(limit).offset(offset).subquery()
    totals = select(func.count().label("total")).select_from(filtered).subquery()
    material = aliased(Material, page)
    page_ordering = (
        (page.c.created_at.desc(), page.c.id)
        if sort == "date_desc"
        else (func.lower(page.c.title), page.c.id)
    )
    statement = (
        select(material, totals.c.total)
        .select_from(totals)
        .outerjoin(page, true())
        .order_by(*page_ordering)
    )
    try:
        rows = db.execute(statement).all()
        return MaterialPage(
            items=[row[0] for row in rows if row[0] is not None],
            total=rows[0].total,
            limit=limit,
            offset=offset,
        )
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось получить каталог материалов: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось получить каталог материалов") from exc


def _get_public_material(material_id: uuid.UUID, db: Session) -> Material:
    try:
        material = db.scalar(
            select(Material)
            .join(Space, Space.id == Material.space_id)
            .where(Material.id == material_id, Space.is_public.is_(True))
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
