from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: Literal["studyhub-ml"] = "studyhub-ml"


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Проверяет запуск API; доступность Redis и модели здесь не проверяется."""
    return HealthResponse()
