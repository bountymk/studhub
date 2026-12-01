"""Compensate an ordinary database failure after removing a local material file."""

from contextlib import ExitStack, contextmanager
from pathlib import Path
from shutil import copyfileobj
from tempfile import TemporaryFile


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
