"""UTF-8 (including BOM) and UTF-16 with BOM; no lossy encoding guesses."""

from app.core.errors import MLServiceError
from app.parsers.base import ParsedText, normalize_text


def decode_txt(data: bytes) -> str:
    encoding = "utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig"
    try:
        text = data.decode(encoding)
    except UnicodeError as exc:
        raise MLServiceError(
            "invalid_encoding", "TXT должен быть в UTF-8 или UTF-16 с BOM."
        ) from exc
    if any(ord(char) < 32 and char not in "\t\r\n\f" for char in text):
        raise MLServiceError("invalid_document", "TXT содержит двоичные данные.")
    return text


def parse_txt(data: bytes, *, max_chars: int) -> ParsedText:
    return ParsedText(normalize_text(decode_txt(data), max_chars))
