"""Opt-in local storage; PostgreSQL persistence belongs to Backend."""

import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import UUID

from app.schemas.documents import DocumentAnalysis


class AnalysisStore:
    def __init__(self, directory: str | Path):
        self.directory = Path(directory)

    def save(self, result: DocumentAnalysis) -> Path:
        result = DocumentAnalysis.model_validate(result.model_dump())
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

    def load(self, analysis_id: UUID | str) -> DocumentAnalysis:
        # UUID parsing prevents file path traversal.
        target = self.directory / f"{UUID(str(analysis_id))}.json"
        return DocumentAnalysis.model_validate_json(target.read_text(encoding="utf-8"))
