"""Retain saved originals; compensate file removal on ordinary database failures."""

from contextlib import ExitStack, contextmanager
from pathlib import Path
from shutil import copyfileobj
from tempfile import TemporaryFile

from sqlalchemy import select

from app.core.config import settings
from app.models import SpaceMaterial


@contextmanager
def remove_unused_materials(db, materials):
    """Caller holds material row locks; all link writers use the same lock.

    A detached original is physically removed only after its last saved link.
    Keep backups until the caller commits, restoring all files on failure.
    """
    paths = []
    for material in materials:
        if material.space_id is not None:
            continue
        if db.scalar(select(SpaceMaterial.id).where(SpaceMaterial.material_id == material.id).limit(1)) is not None:
            continue
        path = None
        if material.file_type in {"pdf", "docx", "txt"} and material.file_url == f"/materials/{material.id}/file":
            path = settings.upload_dir_path / f"{material.id}.{material.file_type}"
        paths.append(path)
        db.delete(material)
    db.flush()
    with ExitStack() as stack:
        for path in paths:
            stack.enter_context(removed_material_file(path))
        yield


@contextmanager
def removed_material_file(path: Path | None):
    if path is None:
        # Legacy metadata may refer to an external URL; never delete that target.
        yield
        return
    if path.is_symlink():
        raise OSError("Material file must not be a symbolic link")
    with ExitStack() as stack:
        try:
            source = stack.enter_context(path.open("rb"))
        except FileNotFoundError:
            # Missing bytes must not prevent removing stale metadata and links.
            yield
            return
        backup = stack.enter_context(TemporaryFile(mode="w+b", dir=path.parent))
        copyfileobj(source, backup, length=1024 * 1024)
        backup.flush()  # Detect a full/unwritable backup volume before unlinking.
        source.close()  # Windows cannot unlink a file held open for reading.
        path.unlink()
        try:
            yield
        except BaseException:
            backup.seek(0)
            # Do not overwrite another file if an external process replaced it.
            with path.open("xb") as destination:
                copyfileobj(backup, destination, length=1024 * 1024)
            raise
