import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.models import Space, SpaceSubscription
from app.schemas.space import SpaceRead
from app.schemas.space_subscription import SpaceSubscriptionRead

router = APIRouter(prefix="/spaces", tags=["subscriptions"])
logger = logging.getLogger(__name__)


def _get_subscription(space_id: uuid.UUID, user: CurrentUser, db: Session) -> SpaceSubscription | None:
    return db.scalar(
        select(SpaceSubscription).where(SpaceSubscription.user_id == user.id, SpaceSubscription.space_id == space_id)
    )


@router.get("/subscribed", response_model=list[SpaceRead])
def list_subscribed_spaces(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    # пространство, которое автор сделал приватным, из списка пропадает
    return db.scalars(
        select(Space)
        .join(SpaceSubscription, SpaceSubscription.space_id == Space.id)
        .where(SpaceSubscription.user_id == user.id, Space.is_public.is_(True))
        .order_by(SpaceSubscription.created_at)
    ).all()


@router.post("/{space_id}/subscription", response_model=SpaceSubscriptionRead, status_code=status.HTTP_201_CREATED)
def subscribe(space_id: uuid.UUID, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        space = db.get(Space, space_id)
        # приватное и несуществующее пространство неотличимы: 404
        if space is None or not space.is_public:
            raise HTTPException(status_code=404, detail="Пространство не найдено")
        if space.user_id == user.id:
            raise HTTPException(status_code=400, detail="Нельзя подписаться на своё пространство")
        if _get_subscription(space_id, user, db) is not None:
            raise HTTPException(status_code=409, detail="Пространство уже в вашем списке")

        subscription = SpaceSubscription(user_id=user.id, space_id=space_id)
        db.add(subscription)
        db.flush()
        result = SpaceSubscriptionRead.model_validate(subscription)
        db.commit()
    except SQLAlchemyError as error:
        db.rollback()
        if isinstance(error, IntegrityError):
            code = getattr(error.orig, "sqlstate", None) or getattr(error.orig, "pgcode", None)
            constraint = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
            if code == "23505" and constraint == "space_subscription_user_id_space_id_key":
                raise HTTPException(status_code=409, detail="Пространство уже в вашем списке") from None
            if code == "23503" and constraint == "space_subscription_space_id_fkey":
                raise HTTPException(status_code=404, detail="Пространство не найдено") from None
        logger.error("Не удалось подписаться на пространство: %s", type(error).__name__)
        raise HTTPException(status_code=503, detail="Не удалось подписаться на пространство") from None
    return result


@router.delete("/{space_id}/subscription", status_code=status.HTTP_204_NO_CONTENT)
def unsubscribe(space_id: uuid.UUID, user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    subscription = _get_subscription(space_id, user, db)
    if subscription is None:
        raise HTTPException(status_code=404, detail="Подписка не найдена")
    db.delete(subscription)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
