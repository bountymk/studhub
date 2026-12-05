import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator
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

    @field_validator("title", "subject_id")
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError("Переданное поле не может быть null")
        return value

    @model_validator(mode="after")
    def require_changes(self):
        if not self.model_fields_set:
            raise ValueError("Передайте title или subject_id")
        return self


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


class PreviewSection(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    level: int = Field(ge=1, le=9)
    page: int = Field(ge=1)
    line: int | None = Field(default=None, ge=0)


class DocumentStructure(BaseModel):
    format: Literal["pdf", "docx", "txt"]
    page_count: int = Field(ge=1)
    sections: list[PreviewSection] = Field(max_length=200)
    pages: list[str] | None = None

    @model_validator(mode="after")
    def validate_navigation(self):
        if self.format == "pdf":
            if self.pages is not None or any(section.line is not None for section in self.sections):
                raise ValueError("PDF navigation must use page numbers")
        else:
            if self.pages is None or len(self.pages) != self.page_count:
                raise ValueError("Text pages must match the page count")
            lines = [page.count("\n") + 1 for page in self.pages]
            for section in self.sections:
                if (
                    section.page > self.page_count
                    or section.line is None
                    or section.line >= lines[section.page - 1]
                ):
                    raise ValueError("Invalid text section location")
        if any(section.page > self.page_count for section in self.sections):
            raise ValueError("Section page exceeds page count")
        return self


class MaterialStructureRead(BaseModel):
    status: Literal["pending", "ready", "unavailable"]
    structure: DocumentStructure | None = None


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
