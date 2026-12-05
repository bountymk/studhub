import logging
from hashlib import sha256
from pathlib import Path
from uuid import UUID

import httpx
from anyio import CapacityLimiter, to_thread
from pydantic import ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.summary_ml import _ml_client
from app.models.material import Material
from app.schemas.material import DocumentStructure, MaterialStructureRead

logger = logging.getLogger(__name__)
indexing_capacity = CapacityLimiter(2)
PREVIEW_TIMEOUT = httpx.Timeout(5.0, connect=2.0)
MAX_RESPONSE_BYTES = 2 * 1024 * 1024


def _read_structure(path: Path, file_type: str) -> MaterialStructureRead:
    url = settings.ML_SERVICE_URL.rstrip("/") + "/v1/documents/structure"
    with path.open("rb") as file, _ml_client() as client:
        with client.stream(
            "POST", url, files={"file": (path.name, file)}, timeout=PREVIEW_TIMEOUT
        ) as response:
            if response.status_code in (413, 415, 422):
                return MaterialStructureRead(status="unavailable")
            response.raise_for_status()
            body = bytearray()
            for chunk in response.iter_bytes(chunk_size=64 * 1024):
                body.extend(chunk)
                if len(body) > MAX_RESPONSE_BYTES:
                    raise ValueError("Preview response exceeds the limit")
    structure = DocumentStructure.model_validate_json(body)
    if structure.format != file_type:
        raise ValueError("Unexpected preview format")
    return MaterialStructureRead(status="ready", structure=structure)


def _index_structure(material_id: UUID) -> None:
    lock = int.from_bytes(sha256(b"preview:" + material_id.bytes).digest()[:8], "big", signed=True)
    try:
        with SessionLocal.begin() as db:
            if not db.scalar(select(func.pg_try_advisory_xact_lock(lock))):
                return
            material = db.execute(
                select(Material.file_type, Material.file_url).where(
                    Material.id == material_id, Material.preview_structure.is_(None)
                )
            ).one_or_none()
            if material is None or material.file_url != f"/materials/{material_id}/file":
                return
            if material.file_type not in {"pdf", "docx", "txt"}:
                return
            path = settings.upload_dir_path / f"{material_id}.{material.file_type}"
            if path.is_symlink():
                return
            result = _read_structure(path, material.file_type)
            db.execute(
                update(Material)
                .where(Material.id == material_id, Material.preview_structure.is_(None))
                .values(preview_structure=result.model_dump(mode="json"))
            )
    except (httpx.HTTPError, ValidationError, ValueError, OSError, SQLAlchemyError) as exc:
        logger.info("Структуру предпросмотра пока не удалось сохранить: %s", type(exc).__name__)


async def index_material_structure(material_id: UUID) -> None:
    await to_thread.run_sync(_index_structure, material_id, limiter=indexing_capacity)
