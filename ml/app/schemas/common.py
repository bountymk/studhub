from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, JsonValue, StringConstraints

NonEmptyText = Annotated[str, StringConstraints(min_length=1, pattern=r"\S")]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=80, pattern=r"^[\w-]+$")]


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
