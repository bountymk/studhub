import re
from dataclasses import dataclass, field

from app.core.errors import MLServiceError


@dataclass(frozen=True)
class ParsedText:
    text: str
    page_count: int | None = None
    warnings: list[str] = field(default_factory=list)
    pages: tuple[str, ...] | None = None


def normalize_text(text: str, max_chars: int) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\x00", "")
    text = "\n".join(re.sub(r"[^\S\n]+", " ", line).strip() for line in text.split("\n"))
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not text:
        raise MLServiceError("empty_document", "Документ не содержит текста.")
    if len(text) > max_chars:
        raise MLServiceError("document_too_long", "Превышен лимит извлечённого текста.", 413)
    return text
