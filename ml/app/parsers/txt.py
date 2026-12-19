"""Read Unicode text and legacy Russian Windows text with strict decoding."""

from codecs import BOM_UTF8, BOM_UTF16_BE, BOM_UTF16_LE

from app.core.errors import MLServiceError
from app.parsers.base import ParsedText, normalize_text


def _decode_txt(data: bytes) -> str:
    if data.startswith((BOM_UTF16_LE, BOM_UTF16_BE)):
        return data.decode("utf-16")
    if data.startswith(BOM_UTF8):
        return data.decode("utf-8-sig")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        return data.decode("cp1251")


def parse_txt(data: bytes, *, max_chars: int) -> ParsedText:
    try:
        text = _decode_txt(data)
    except UnicodeDecodeError as exc:
        raise MLServiceError(
            "invalid_encoding", "Не удалось прочитать TXT. Сохраните файл в UTF-8."
        ) from exc
    if any(ord(char) < 32 and char not in "\t\r\n\f" for char in text):
        raise MLServiceError("invalid_document", "TXT содержит двоичные данные.")
    return ParsedText(normalize_text(text, max_chars))
