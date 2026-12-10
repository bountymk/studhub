import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import ValidationError
from sqlalchemy import and_, delete, func, or_, select, true
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, aliased

from app.core.database import get_db
from app.core.material_access import accessible_material_query
from app.core.material_deletion import remove_unused_materials
from app.core.security import CurrentUser, get_current_user
from app.core.test_access import readable_test_sources
from app.models import Material, Space, SpaceMaterial, SpaceSummary, Subject, Summary, Test
from app.schemas.material import MaterialRead
from app.schemas.space import (
    PublicSpacePreviewRead, SpaceCreate, SpaceDetailsRead, SpaceMaterialsPage, SpaceRead,
    SpaceSummaryRead, SpaceTestRead, SpaceUpdate,
)
from app.schemas.space_summary import SpaceSummaryRead as GeneratedSpaceSummaryRead
from app.schemas.test_contract import TestDocumentV2

router = APIRouter(prefix="/spaces", tags=["spaces"])
logger = logging.getLogger(__name__)


def _test_metadata(row):
    values = SpaceTestRead.model_validate(row).model_dump()
    if row.payload is not None:
        document = TestDocumentV2.model_validate(row.payload)
        if document.id != row.id:
            raise ValueError("Mismatched stored test")
        values.update(
            questions_count=len(document.questions),
            difficulty=document.metadata.generation.parameters.get("difficulty"),
        )
    return SpaceTestRead.model_validate(values)


def _get_own_space(space_id: uuid.UUID, user: CurrentUser, db: Session, *, lock: bool = False) -> Space:
    # чужое и несуществующее пространство неотличимы: 404, чтобы не раскрывать, что оно есть
    # Оба условия входят в параметризованный SQL: чужая запись не загружается в сессию.
    query = select(Space).where(Space.id == space_id, Space.user_id == user.id).execution_options(autoflush=False)
    space = db.scalar(query.with_for_update() if lock else query)
    if space is None:
        raise HTTPException(status_code=404, detail="Пространство не найдено")
    return space


@router.post("", response_model=SpaceRead, status_code=status.HTTP_201_CREATED)
def create_space(
    payload: SpaceCreate,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if db.get(Subject, payload.subject_id) is None:
        raise HTTPException(status_code=404, detail="Предмет не найден")
    space = Space(
        user_id=user.id, subject_id=payload.subject_id, title=payload.title, is_public=payload.is_public
    )
    db.add(space)
    db.commit()
    db.refresh(space)
    return space


@router.get("", response_model=list[SpaceRead])
def list_spaces(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(Space).where(Space.user_id == user.id).order_by(Space.created_at)).all()


# объявлен выше /{space_id}, иначе "public" примется за space_id
@router.get("/public", response_model=list[SpaceRead], dependencies=[Depends(get_current_user)])
def list_public_spaces(db: Session = Depends(get_db)):
    return db.scalars(select(Space).where(Space.is_public.is_(True)).order_by(Space.created_at)).all()


@router.get(
    "/{space_id}",
    response_model=SpaceDetailsRead,
    summary="Получить своё пространство с материалами, тестами и выжимками",
    description=(
        "Поля пространства остаются на верхнем уровне. Материалы включают оригиналы и доступные "
        "привязки; limit/offset применяются только к materials.items. tests содержит тесты выбранного "
        "пространства с числом вопросов и сложностью, summaries — выжимки отдельных материалов. "
        "space_summary — сохранённая общая выжимка, если набор доступных источников не изменился. "
        "Чужой приватный оригинал не становится доступным из-за привязки или подписки."
    ),
    responses={
        401: {"description": "Требуется авторизация"},
        404: {"description": "Своё пространство не найдено"},
        503: {"description": "Ошибка получения пространства из БД"},
    },
)
def get_space(
    space_id: uuid.UUID,
    limit: int = Query(default=10, ge=1, le=100, description="Количество материалов на странице"),
    offset: int = Query(default=0, ge=0, description="Количество пропускаемых материалов"),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _space_details(space_id, limit, offset, user, db)


@router.get(
    "/{space_id}/preview",
    response_model=SpaceDetailsRead,
    summary="Предпросмотр своего или публичного пространства",
    description=(
        "Только чтение. Материалы, выжимки и тесты проверяются по доступности исходных "
        "пространств. Привязка и подписка не открывают приватные источники. "
        "limit/offset применяются только к materials.items."
    ),
    responses={
        401: {"description": "Требуется авторизация"},
        404: {"description": "Пространство не найдено или недоступно"},
        503: {"description": "Ошибка получения пространства"},
    },
)
def preview_space(
    space_id: uuid.UUID,
    limit: int = Query(default=10, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _space_details(space_id, limit, offset, user, db, allow_public=True)


def _space_details(space_id, limit, offset, user, db, *, allow_public=False, public_only=False):
    try:
        if allow_public or public_only:
            visibility = Space.is_public.is_(True)
            if not public_only:
                visibility = or_(Space.user_id == user.id, visibility)
            space = db.scalar(select(Space).where(
                Space.id == space_id,
                visibility,
            ))
            if space is None:
                raise HTTPException(status_code=404, detail="Пространство не найдено")
        else:
            space = _get_own_space(space_id, user, db)
        # Общие правила чтения оригиналов и привязок; EXISTS не размножает строки.
        material_ids = (
            accessible_material_query(user, db, space_id)
            .with_only_columns(Material.id)
            .cte("space_material_ids")
        )
        accessible_ids = select(material_ids.c.id)
        page = (
            select(Material).where(Material.id.in_(accessible_ids))
            .order_by(Material.created_at.desc(), Material.id)
            .limit(limit).offset(offset).subquery()
        )
        totals = select(func.count().label("total")).select_from(material_ids).subquery()
        material = aliased(Material, page)
        # Страница и total читаются одним запросом; total остаётся и для пустой страницы.
        rows = db.execute(
            select(material, totals.c.total)
            .select_from(totals).outerjoin(page, true())
            .order_by(page.c.created_at.desc(), page.c.id)
        ).all()
        test_query = select(Test).where(Test.space_id == space_id)
        if public_only:
            # A legacy row without saved questions is not a ready-to-take test.
            test_query = test_query.where(Test.payload.is_not(None), readable_test_sources(user, db))
        else:
            test_query = test_query.where(or_(
                and_(Test.payload.is_(None), Test.material_id.in_(accessible_ids)),
                and_(Test.payload.is_not(None), readable_test_sources(user, db)),
            ))
        tests = db.scalars(
            test_query.order_by(Test.created_at.desc(), Test.id)
        ).all()
        summaries = db.scalars(
            select(Summary).where(Summary.material_id.in_(accessible_ids))
            .order_by(Summary.created_at.desc(), Summary.id)
        ).all()
        # Один запрос независимо от числа источников; файлы с диска не читаются.
        saved = db.execute(
            select(SpaceSummary, select(func.array_agg(material_ids.c.id)).scalar_subquery())
            .where(SpaceSummary.space_id == space_id)
        ).one_or_none()
        space_summary = None
        summary_status = "not_generated"
        if saved is not None:
            summary_status = "outdated"
            row, current_ids = saved
            document = GeneratedSpaceSummaryRead.model_validate(row.payload)
            if document.id != row.id or document.space_id != space_id:
                raise ValueError("Mismatched stored summary")
            if {source.material_id for source in document.materials} == set(current_ids or []):
                space_summary = document
                summary_status = "ready"
        details = dict(
            **SpaceRead.model_validate(space).model_dump(),
            materials=SpaceMaterialsPage(
                items=[MaterialRead.model_validate(row[0]) for row in rows if row[0] is not None],
                total=rows[0].total, limit=limit, offset=offset,
            ),
            tests=[_test_metadata(test) for test in tests],
            summaries=[SpaceSummaryRead.model_validate(summary) for summary in summaries],
            space_summary=space_summary,
        )
        if public_only:
            return PublicSpacePreviewRead(**details, summary_status=summary_status)
        return SpaceDetailsRead(**details)
    except (ValidationError, ValueError):
        raise HTTPException(status_code=503, detail="Не удалось прочитать сохранённые данные пространства") from None
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось получить пространство: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось получить пространство") from exc


@router.patch("/{space_id}", response_model=SpaceRead)
def update_space(
    space_id: uuid.UUID,
    payload: SpaceUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    space = _get_own_space(space_id, user, db)
    if payload.subject_id is not None:
        if db.get(Subject, payload.subject_id) is None:
            raise HTTPException(status_code=404, detail="Предмет не найден")
        space.subject_id = payload.subject_id
    if payload.title is not None:
        space.title = payload.title
    if payload.is_public is not None:
        space.is_public = payload.is_public
    db.commit()
    db.refresh(space)
    return space


@router.delete(
    "/{space_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={
        409: {"description": "Удаление заблокировано связанными записями"},
        503: {"description": "Ошибка удаления из БД"},
    },
)
def delete_space(space_id: uuid.UUID, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        space = _get_own_space(space_id, user, db, lock=True)
        linked_ids = select(SpaceMaterial.material_id).where(SpaceMaterial.space_id == space_id)
        materials = db.scalars(
            select(Material).where(or_(Material.space_id == space_id, Material.id.in_(linked_ids)))
            .order_by(Material.id).with_for_update()
        ).all()
        db.execute(delete(SpaceMaterial).where(SpaceMaterial.space_id == space_id))
        for material in materials:
            if material.space_id == space_id:
                material.space_id = None
                material.is_public = False
        db.delete(space)
        with remove_unused_materials(db, materials):
            db.commit()
    except (OSError, SQLAlchemyError) as exc:
        db.rollback()
        if (
            isinstance(exc, IntegrityError)
            and (getattr(exc.orig, "sqlstate", None) or getattr(exc.orig, "pgcode", None)) == "23503"
        ):
            raise HTTPException(
                status_code=409,
                detail="Удаление пространства заблокировано связанными материалами или тестами",
            ) from exc
        logger.error("Не удалось удалить пространство: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось удалить пространство") from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
