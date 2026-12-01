from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.material import MaterialRead
from app.schemas.space import SpaceRead


class DashboardSpaceRead(SpaceRead):
    subject_name: str
    is_own: bool
    materials_count: int = Field(ge=0, description="Число доступных оригиналов и привязок без дублей")
    last_activity_at: datetime = Field(description="Создание, подписка или добавление доступного материала")


class DashboardMaterialRead(MaterialRead):
    subject_name: str
    added_at: datetime = Field(description="Последнее добавление в одно из пространств дашборда; created_at — дата оригинала")


class DashboardRead(BaseModel):
    spaces: list[DashboardSpaceRead]
    recent_materials: list[DashboardMaterialRead]
