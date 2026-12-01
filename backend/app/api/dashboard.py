import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import and_, case, func, or_, select, union_all
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.material_access import accessible_material_query
from app.core.security import CurrentUser, get_current_user
from app.models import Material, Space, SpaceMaterial, SpaceSubscription, Subject
from app.schemas.dashboard import DashboardMaterialRead, DashboardRead, DashboardSpaceRead
from app.schemas.material import MaterialRead
from app.schemas.space import SpaceRead

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/dashboard", tags=["dashboard"])


@router.get(
    "", response_model=DashboardRead,
    summary="Получить пространства и последние материалы главного экрана",
    description=(
        "Свои пространства и публичные подписки, по последнему доступному добавлению. "
        "Лента содержит их оригиналы и доступные привязки, каждый материал один раз. "
        "Произвольные материалы общего каталога в личную ленту не входят. "
        "Поля таблицы: title, authors, subject_name, file_type, added_at, page_count, "
        "file_size_bytes, description. История посещений не ведётся."
    ),
    responses={
        401: {"description": "Требуется авторизация"},
        503: {"description": "Ошибка получения дашборда из БД"},
    },
)
def get_dashboard(
    response: Response,
    spaces_limit: int = Query(default=6, ge=1, le=100),
    materials_limit: int = Query(default=5, ge=1, le=100),
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        # UNIQUE(user_id, space_id) keeps this join one row per target space.
        subscribed = and_(SpaceSubscription.user_id == user.id, SpaceSubscription.space_id == Space.id)
        eligible = (
            select(
                Space.id,
                case((Space.user_id == user.id, Space.created_at), else_=SpaceSubscription.created_at).label("joined_at"),
            )
            .outerjoin(SpaceSubscription, subscribed)
            .where(or_(Space.user_id == user.id, and_(Space.is_public.is_(True), SpaceSubscription.id.is_not(None))))
            .cte("dashboard_spaces")
        )
        readable = accessible_material_query(user, db).with_only_columns(Material.id).subquery("readable_originals")
        original_events = (
            select(Material.space_id.label("space_id"), Material.id.label("material_id"), Material.created_at.label("added_at"))
            .join(eligible, eligible.c.id == Material.space_id)
            .join(readable, readable.c.id == Material.id)
        )
        linked_events = (
            select(SpaceMaterial.space_id, SpaceMaterial.material_id, SpaceMaterial.created_at.label("added_at"))
            .join(eligible, eligible.c.id == SpaceMaterial.space_id)
            .join(readable, readable.c.id == SpaceMaterial.material_id)
        )
        events = union_all(original_events, linked_events).cte("dashboard_material_events")
        counts = (
            select(events.c.space_id, func.count(func.distinct(events.c.material_id)).label("materials_count"),
                   func.max(events.c.added_at).label("last_added_at"))
            .group_by(events.c.space_id).subquery()
        )
        activity = func.greatest(Space.created_at, eligible.c.joined_at, counts.c.last_added_at).label("last_activity_at")
        spaces = db.execute(
            select(Space, Subject.name, func.coalesce(counts.c.materials_count, 0), activity)
            .select_from(Space)
            .join(eligible, eligible.c.id == Space.id)
            .join(Subject, Subject.id == Space.subject_id)
            .outerjoin(counts, counts.c.space_id == Space.id)
            .order_by(activity.desc(), Space.id).limit(spaces_limit)
        ).all()
        # Rank the complete eligible collection, independently of the card limit.
        recent = (
            select(events.c.material_id, func.max(events.c.added_at).label("added_at"))
            .group_by(events.c.material_id).subquery()
        )
        materials = db.execute(
            select(Material, Subject.name, recent.c.added_at)
            .select_from(Material)
            .join(recent, recent.c.material_id == Material.id)
            .join(Subject, Subject.id == Material.subject_id)
            .order_by(recent.c.added_at.desc(), Material.id).limit(materials_limit)
        ).all()
        return DashboardRead(
            spaces=[DashboardSpaceRead(
                **SpaceRead.model_validate(space).model_dump(), subject_name=subject_name,
                is_own=space.user_id == user.id, materials_count=count, last_activity_at=last_activity,
            ) for space, subject_name, count, last_activity in spaces],
            recent_materials=[DashboardMaterialRead(
                **MaterialRead.model_validate(material).model_dump(), subject_name=subject_name, added_at=added_at,
            ) for material, subject_name, added_at in materials],
        )
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Не удалось получить дашборд: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Не удалось получить данные главного экрана") from None
