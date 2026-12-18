"""Recognize text on scan pages without sending the images to the model."""

import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import BoundedSemaphore
from time import monotonic

from app.core.errors import MLServiceError

OCR_SECONDS = 150
_OCR_SLOTS = BoundedSemaphore(2)


def _ocr_command(command: list[str], deadline: float, *, data: bytes = b"") -> bytes:
    remaining = deadline - monotonic()
    if remaining <= 0:
        raise MLServiceError("ocr_timeout", "Не удалось распознать PDF вовремя.", 504)
    try:
        return subprocess.run(
            command,
            input=data,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=min(20, remaining),
            check=True,
            env={**os.environ, "OMP_THREAD_LIMIT": "1"},
        ).stdout
    except subprocess.TimeoutExpired as exc:
        raise MLServiceError("ocr_timeout", "Не удалось распознать PDF вовремя.", 504) from exc
    except FileNotFoundError as exc:
        raise MLServiceError("ocr_unavailable", "Распознавание PDF недоступно.", 503) from exc
    except subprocess.CalledProcessError as exc:
        raise MLServiceError("ocr_failed", "Не удалось распознать страницу PDF.") from exc


def recognize_pages(data: bytes, page_numbers: list[int], deadline: float) -> dict[int, str]:
    if not _OCR_SLOTS.acquire(blocking=False):
        raise MLServiceError("ocr_busy", "Распознавание PDF занято. Попробуйте позже.", 503)
    try:
        with TemporaryDirectory(prefix="studyhub-ocr-") as directory:
            path = Path(directory) / "document.pdf"
            path.write_bytes(data)
            result = {}
            for number in page_numbers:
                page = str(number)
                image = _ocr_command(
                    [
                        "pdftoppm",
                        "-f",
                        page,
                        "-l",
                        page,
                        "-singlefile",
                        "-gray",
                        "-scale-to",
                        "1800",
                        str(path),
                    ],
                    deadline,
                )
                text = (
                    _ocr_command(
                        ["tesseract", "stdin", "stdout", "-l", "rus+eng", "--psm", "3"],
                        deadline,
                        data=image,
                    )
                    .decode("utf-8", errors="replace")
                    .strip()
                )
                if text:
                    result[number] = text
            return result
    finally:
        _OCR_SLOTS.release()
