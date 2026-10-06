import uuid

from pydantic import BaseModel


class Me(BaseModel):
    user_id: uuid.UUID
    email: str | None
