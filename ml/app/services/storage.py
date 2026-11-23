"""Opt-in local storage; PostgreSQL persistence belongs to Backend."""

import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Annotated
from uuid import UUID

from pydantic import Field, TypeAdapter

from app.schemas.documents import DocumentAnalysis, DocumentAnalysisV2

StoredAnalysis = DocumentAnalysis | DocumentAnalysisV2
analysis_format = TypeAdapter(Annotated[StoredAnalysis, Field(discriminator="schema_version")])


class AnalysisStore:
    def __init__(self, directory: str | Path):
        self.directory = Path(directory)

    def save(self, result: StoredAnalysis) -> Path:
        result = analysis_format.validate_python(result.model_dump())
        self.directory.mkdir(parents=True, exist_ok=True)
        target = self.directory / f"{result.id}.json"
        temporary = None
        try:
            with NamedTemporaryFile(
                mode="w", encoding="utf-8", dir=self.directory, suffix=".tmp", delete=False
            ) as stream:
                temporary = Path(stream.name)
                stream.write(result.model_dump_json(indent=2))
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, target)
        finally:
            if temporary is not None:
                temporary.unlink(missing_ok=True)
        return target

    def load(self, analysis_id: UUID | str) -> StoredAnalysis:
        # UUID parsing prevents file path traversal.
        target = self.directory / f"{UUID(str(analysis_id))}.json"
        return analysis_format.validate_json(target.read_bytes())
