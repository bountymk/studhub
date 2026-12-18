import uuid
from datetime import datetime
from typing import Annotated

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StringConstraints,
    field_validator,
    model_validator,
)
from pydantic.json_schema import SkipJsonSchema


class MaterialUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", json_schema_extra={"minProperties": 1})

    title: Annotated[str, StringConstraints(
        strip_whitespace=True, min_length=1, max_length=200, pattern=r"^[^\x00-\x1f\x7f]+$",
    )] | SkipJsonSchema[None] = Field(
        default=None, description="Новое название; null запрещён",
        json_schema_extra=lambda schema: schema.pop("default", None),
    )
    subject_id: uuid.UUID | SkipJsonSchema[None] = Field(
        default=None, description="UUID существующего предмета; null запрещён",
        json_schema_extra=lambda schema: schema.pop("default", None),
    )

    authors: Annotated[str, StringConstraints(
        strip_whitespace=True, max_length=500, pattern=r"^[^\x00-\x1f\x7f]*$",
    )] | SkipJsonSchema[None] = Field(default=None, description="Пустая строка сбрасывает автора на «Не указан»")

    space_id: uuid.UUID | SkipJsonSchema[None] = Field(
        default=None, description="Перенести оригинал в другое своё пространство; null запрещён",
    )
    is_public: StrictBool | SkipJsonSchema[None] = Field(
        default=None, description="Публичность материала независимо от пространства",
    )

    @field_validator("title", "subject_id", "authors", "space_id", "is_public")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError("Переданное поле не может быть null")
        return value

    @model_validator(mode="after")
    def require_changes(self):
        if not self.model_fields_set:
            raise ValueError("Передайте title, authors, subject_id, space_id или is_public")
        return self


class MaterialPrivacyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_public: StrictBool = Field(description="Публикация материала независимо от исходного пространства")


class MaterialRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    space_id: uuid.UUID | None
    subject_id: uuid.UUID
    user_id: uuid.UUID
    title: str
    is_public: bool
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


class MyMaterialRead(MaterialRead):
    is_public: bool = Field(description="Публичность самого материала, независимо от пространства")


class MyMaterialsPage(BaseModel):
    items: list[MyMaterialRead]
    next_cursor: str | None = Field(description="Курсор следующей страницы; null в конце списка")
    has_more: bool
    limit: int


class MaterialDownloadLink(BaseModel):
    url: str
    expires_at: datetime
