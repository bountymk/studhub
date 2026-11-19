import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.models import Space, Subject
from app.schemas.space import SpaceCreate, SpaceRead, SpaceUpdate

router = APIRouter(prefix="/spaces", tags=["spaces"])
logger = logging.getLogger(__name__)


def _get_own_space(space_id: uuid.UUID, user: CurrentUser, db: Session) -> Space:
    # чужое и несуществующее пространство неотличимы: 404, чтобы не раскрывать, что оно есть
    # Оба условия входят в параметризованный SQL: чужая запись не загружается в сессию.
    space = db.scalar(
        select(Space).where(Space.id == space_id, Space.user_id == user.id)
        .execution_options(autoflush=False)
    )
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


@router.get("/{space_id}", response_model=SpaceRead)
def get_space(space_id: uuid.UUID, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    return _get_own_space(space_id, user, db)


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
        db.delete(_get_own_space(space_id, user, db))
        db.commit()
    except SQLAlchemyError as exc:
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
