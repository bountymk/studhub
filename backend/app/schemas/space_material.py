import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class SpaceMaterialRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    space_id: uuid.UUID
    material_id: uuid.UUID
    created_at: datetime
