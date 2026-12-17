"""Index committed uploads outside the API process."""

import json
import logging
import stat
import subprocess  # nosec B404
import sys
import time
from pathlib import Path

from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.core.database import SessionLocal, engine
from app.models import Material
from app.observability import configure_worker_logging

logger = logging.getLogger("app.material_structure_worker")


def _index_file(path: Path, file_type: str) -> dict:
    try:
        if not stat.S_ISREG(path.lstat().st_mode):
            raise FileNotFoundError()
        result = subprocess.run(  # nosec B603
            [sys.executable, "-m", "app.core.material_structure", str(path.resolve()), file_type],
            check=True,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=40,
        )
        return json.loads(result.stdout)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        # Document text and parser diagnostics can contain private material.
        logger.warning("Material %s: preview index unavailable (%s)", path.stem, type(error).__name__)
        return {"status": "unavailable"}


def process_next(session_factory, upload_dir: Path) -> bool:
    pending = select(Material.id, Material.file_type, Material.file_url).where(
        Material.preview_structure.is_(None),
        Material.file_url.is_not(None),
        Material.file_type.in_(("pdf", "docx", "txt")),
    ).order_by(Material.created_at.desc(), Material.id.desc()).limit(1)
    with session_factory() as db:
        material = db.execute(pending).first()
    if material is None:
        return False

    structure = {"status": "unavailable"}
    if material.file_url == f"/materials/{material.id}/file":
        structure = _index_file(upload_dir / f"{material.id}.{material.file_type}", material.file_type)

    values = {"preview_structure": structure}
    if structure["status"] == "ready":
        values["page_count"] = structure["page_count"]
    # Parsing holds no DB connection or lock. A deleted or already indexed row is ignored.
    with session_factory.begin() as db:
        db.execute(
            update(Material)
            .where(Material.id == material.id, Material.preview_structure.is_(None))
            .values(**values)
        )
    return True


def main():
    configure_worker_logging("studyhub-material-structure-worker")
    if engine is None:
        raise SystemExit("DATABASE_URL is required")
    logger.info("Material preview structure worker started")
    while True:
        try:
            if not process_next(SessionLocal, settings.upload_dir_path):
                time.sleep(2)
        except SQLAlchemyError as error:
            logger.warning("Material preview queue unavailable (%s)", type(error).__name__)
            time.sleep(5)


if __name__ == "__main__":
    main()
