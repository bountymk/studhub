import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class SpaceCreate(BaseModel):
    # user_id не принимаем от клиента: он берётся из токена
    subject_id: uuid.UUID
    title: str = Field(min_length=1, max_length=200)
    is_public: bool = False


class SpaceUpdate(BaseModel):
    # все поля необязательные: меняется только то, что передано; user_id не принимаем
    subject_id: uuid.UUID | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    is_public: bool | None = None


class SpaceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    subject_id: uuid.UUID
    title: str
    is_public: bool
    created_at: datetime
