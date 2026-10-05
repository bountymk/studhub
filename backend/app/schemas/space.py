import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class SpaceCreate(BaseModel):
    # временно, пока нет авторизации: потом user_id будет браться из JWT
    user_id: uuid.UUID
    subject_id: uuid.UUID
    title: str = Field(min_length=1, max_length=200)


class SpaceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    subject_id: uuid.UUID
    title: str
    created_at: datetime
