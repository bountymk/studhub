from fastapi import APIRouter, Depends

from app.core.security import CurrentUser, get_current_user
from app.schemas.auth import Me

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/me", response_model=Me)
def me(user: CurrentUser = Depends(get_current_user)):
    return Me(user_id=user.id, email=user.email)
