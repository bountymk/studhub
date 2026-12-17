import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from app.schemas.material import MaterialRead
from app.schemas.space_summary import SpaceSummaryRead as GeneratedSpaceSummaryRead


SpaceTitle = Annotated[str, StringConstraints(
    strip_whitespace=True, min_length=1, max_length=200, pattern=r"^[^\x00-\x1f\x7f]+$",
)]


class SpaceCreate(BaseModel):
    # user_id не принимаем от клиента: он берётся из токена
    subject_id: uuid.UUID
    title: SpaceTitle
    is_public: bool = False


class SpaceUpdate(BaseModel):
    # все поля необязательные: меняется только то, что передано; user_id не принимаем
    subject_id: uuid.UUID | None = None
    title: SpaceTitle | None = None
    is_public: bool | None = None


class SpaceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    subject_id: uuid.UUID
    title: str
    is_public: bool
    created_at: datetime


class SpaceMaterialsPage(BaseModel):
    items: list[MaterialRead]
    total: int
    limit: int
    offset: int


class SpaceTestRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    space_id: uuid.UUID
    material_id: uuid.UUID | None
    title: str
    created_at: datetime
    questions_count: int | None = Field(default=None, ge=1, le=200)
    difficulty: Literal["easy", "medium", "hard"] | None = None


class SpaceSummaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    material_id: uuid.UUID
    content: str
    length: str
    created_at: datetime


class SpaceDetailsRead(SpaceRead):
    materials: SpaceMaterialsPage
    tests: list[SpaceTestRead] = Field(description="Тесты этого пространства по доступным материалам")
    summaries: list[SpaceSummaryRead] = Field(
        description="Все сохранённые выжимки доступных материалов пространства, независимо от страницы"
    )
    space_summary: GeneratedSpaceSummaryRead | None = Field(
        default=None, description="Общая выжимка по актуальному набору доступных материалов, иначе null"
    )


class PublicSpacePreviewRead(SpaceDetailsRead):
    is_public: Literal[True]
    summary_status: Literal["not_generated", "ready", "outdated"] = Field(
        description="Общая выжимка: ещё не создана, актуальна или набор доступных источников изменился"
    )
