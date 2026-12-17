from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, computed_field

JobKind = Literal["summary", "test", "summary_pdf", "material_parse"]
JobStatus = Literal["queued", "running", "succeeded", "failed"]


class JobError(BaseModel):
    code: str
    message: str
    http_status: int
    retryable: bool


class BackgroundJobRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    kind: JobKind
    status: JobStatus
    space_id: UUID | None
    material_id: UUID | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    expires_at: datetime
    error: JobError | None

    @computed_field
    @property
    def status_url(self) -> str:
        return f"/api/v1/jobs/{self.id}"

    @computed_field
    @property
    def result_url(self) -> str:
        return f"/api/v1/jobs/{self.id}/result"


class MaterialParseResult(BaseModel):
    material_id: UUID
    status: Literal["ready"]
    page_count: int
    structure: dict
