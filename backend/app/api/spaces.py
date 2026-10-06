from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.models import Space, Subject
from app.schemas.space import SpaceCreate, SpaceRead

router = APIRouter(prefix="/spaces", tags=["spaces"])


@router.post("", response_model=SpaceRead, status_code=status.HTTP_201_CREATED)
def create_space(
    payload: SpaceCreate,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if db.get(Subject, payload.subject_id) is None:
        raise HTTPException(status_code=404, detail="Предмет не найден")
    space = Space(user_id=user.id, subject_id=payload.subject_id, title=payload.title)
    db.add(space)
    db.commit()
    db.refresh(space)
    return space


@router.get("", response_model=list[SpaceRead])
def list_spaces(user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)):
    return db.scalars(select(Space).where(Space.user_id == user.id).order_by(Space.created_at)).all()
