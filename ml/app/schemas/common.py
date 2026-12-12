from typing import Annotated
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, JsonValue, StringConstraints

NonEmptyText = Annotated[str, StringConstraints(min_length=1, pattern=r"\S")]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=80, pattern=r"^[\w-]+$")]


def _unique_material_ids(ids: list[UUID]) -> list[UUID]:
    if len(set(ids)) != len(ids):
        raise ValueError("Material IDs must be unique")
    return ids


MaterialIds = Annotated[
    list[UUID],
    Field(min_length=1, json_schema_extra={"uniqueItems": True}),
    AfterValidator(_unique_material_ids),
]


class ContractModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class GenerationInfo(ContractModel):
    kind: NonEmptyText
    provider: NonEmptyText
    model: NonEmptyText
    pipeline_version: NonEmptyText
    prompt_version: NonEmptyText
    parameters: dict[str, JsonValue] = Field(default_factory=dict)


class ErrorDetail(ContractModel):
    code: str
    message: str


class ErrorResponse(ContractModel):
    error: ErrorDetail
    retryable: bool = False
