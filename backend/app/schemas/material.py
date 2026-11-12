import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class MaterialRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    space_id: uuid.UUID
    subject_id: uuid.UUID
    user_id: uuid.UUID
    title: str
    file_url: str | None
    file_type: str | None
    created_at: datetime
    authors: str | None = None
    description: str | None = None
    page_count: int | None = None
    file_size_bytes: int | None = None


class CatalogMaterialRead(MaterialRead):
    additions_count: int


class MaterialDuplicateRead(BaseModel):
    is_duplicate: bool
    material: MaterialRead | None


class MaterialPage(BaseModel):
    items: list[CatalogMaterialRead]
    total: int
    limit: int
    offset: int


class MaterialDownloadLink(BaseModel):
    url: str
    expires_at: datetime
