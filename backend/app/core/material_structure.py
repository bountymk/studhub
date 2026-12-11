"""Extract a bounded navigation index from a local PDF, DOCX or TXT."""

import json
import re
import sys
from pathlib import Path
from xml.etree import ElementTree  # nosec B405
from zipfile import BadZipFile, ZipFile

WORD = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
DOCX_XML_LIMIT = 4 * 1024 * 1024
DOCX_TEXT_LIMIT = 100_000
TEXT_PAGE_SIZE = 64_000
INVALID_TITLE_CHARACTERS = re.compile(r"[\x00\ud800-\udfff]")
SECTION_LIMIT = 300


class InvalidDocx(ValueError):
    pass


class DocxTooLarge(InvalidDocx):
    pass


def _word_xml(archive, name):
    member = archive.getinfo(name)
    if member.file_size > DOCX_XML_LIMIT:
        raise DocxTooLarge()
    xml = archive.read(member).decode("utf-8-sig")
    # Reject DTDs/entities and UTF-16/32 disguised as UTF-8 before parsing.
    if "\x00" in xml or "<!DOCTYPE" in xml or "<!ENTITY" in xml:
        raise InvalidDocx()
    return ElementTree.fromstring(xml)  # nosec B314


def _heading_level(properties, styles):
    if properties is None:
        return None
    outline = properties.find(f"{WORD}outlineLvl")
    if outline is not None:
        value = outline.get(f"{WORD}val", "")
        return int(value) + 1 if value in "012345678" and len(value) == 1 else None
    style = properties.find(f"{WORD}pStyle")
    style_id = style.get(f"{WORD}val", "") if style is not None else ""
    if style_id in styles:
        return styles[style_id]
    heading = re.fullmatch(r"(?:heading|заголовок)\s*([1-9])", style_id, re.IGNORECASE)
    return int(heading[1]) if heading else None


def read_docx(path: Path) -> tuple[str, dict[int, int]]:
    """Return preview text and explicit heading levels keyed by character offset."""
    try:
        with ZipFile(path) as archive:
            root = _word_xml(archive, "word/document.xml")
            styles = {}
            if "word/styles.xml" in archive.namelist():
                try:
                    style_root = _word_xml(archive, "word/styles.xml")
                    for style in style_root.findall(f"{WORD}style"):
                        styles[style.get(f"{WORD}styleId", "")] = _heading_level(
                            style.find(f"{WORD}pPr"), {}
                        )
                    styles = {key: level for key, level in styles.items() if level is not None}
                except (InvalidDocx, ElementTree.ParseError, UnicodeError):
                    # Some documents have malformed optional styles; the body is usable.
                    pass
    except DocxTooLarge:
        raise
    except (BadZipFile, KeyError, ValueError, ElementTree.ParseError, RuntimeError, NotImplementedError):
        raise InvalidDocx() from None

    parts = []
    headings = {}
    offset = 0
    for paragraph in root.iter(f"{WORD}p"):
        props = paragraph.find(f"{WORD}pPr")
        start_on_page = props.find(f"{WORD}pageBreakBefore") if props is not None else None
        if start_on_page is not None and start_on_page.get(f"{WORD}val") not in {"0", "false", "off"}:
            if parts and not parts[-1].rstrip("\n").endswith("\f"):
                offset += 1
                parts.append("\f")
        fragments = []
        last_break = False
        for node in paragraph.iter():
            if node.tag == f"{WORD}t" and node.text:
                fragments.append(node.text)
                last_break = bool(node.text.endswith("\f"))
            elif node.tag == f"{WORD}lastRenderedPageBreak" or (
                node.tag == f"{WORD}br" and node.get(f"{WORD}type") == "page"
            ):
                if not last_break and (fragments or not parts or not parts[-1].rstrip("\n").endswith("\f")):
                    fragments.append("\f")
                last_break = True
        content = "".join(fragments)
        level = _heading_level(props, styles)
        if level is not None and content.strip():
            start = len(content) - len(content.lstrip("\f"))
            headings[offset + start] = level
        parts.append(content + "\n")
        offset += len(content) + 1
        if offset > DOCX_TEXT_LIMIT:
            break
    return "".join(parts).removesuffix("\n")[:DOCX_TEXT_LIMIT], headings


def _text_heading(line):
    if match := re.match(r"^(#{1,6})[ \t]+(.+?)\s*#*$", line):
        return match[2], len(match[1])
    if len(line) > 120 or len(line) < 3:
        return None
    if match := re.match(r"^(\d+(?:\.\d+)*)(?:[.)])?[ \t]+\D", line):
        return line, min(match[1].count(".") + 1, 9)
    if re.match(r"^(?:глава|раздел|часть|лекция|chapter|section|part)\s+(?:\d|[IVX]+\b)", line, re.I):
        return line, 1
    if re.fullmatch(r"(?:введение|заключение|библиография|introduction|conclusion|references)", line, re.I):
        return line, 1
    if line.isupper() and sum(character.isalpha() for character in line) >= 3:
        return line, 1
    return None


def _utf16_length(value):
    return len(value.encode("utf-16-le")) // 2


def _text_structure(text, styled_headings):
    # The UI slices and locates headings by UTF-16 code units (JavaScript strings).
    sections = []
    page_starts = [0]
    offset = 0
    page_size = 0
    utf16_offset = 0
    in_code = False
    for match in re.finditer(r"[^\n\f]*(?:[\n\f]|\Z)", text):
        line = match[0]
        if not line:
            continue
        length = _utf16_length(line)
        if page_size and page_size + length > TEXT_PAGE_SIZE:
            page_starts.append(utf16_offset)
            page_size = 0

        label = line.strip()
        level = styled_headings.get(offset)
        if re.match(r"^(?:```|~~~)", label):
            in_code = not in_code
        elif len(sections) < SECTION_LIMIT and label:
            heading = (label, level) if level else (
                _text_heading(label) if not in_code and not line.startswith(("    ", "\t")) else None
            )
            if heading:
                title, depth = heading
                sections.append(dict(title=INVALID_TITLE_CHARACTERS.sub('�', title[:160]), level=depth, page=len(page_starts), offset=utf16_offset))

        while page_size + length > TEXT_PAGE_SIZE:
            limit = TEXT_PAGE_SIZE - page_size
            # Find a boundary without splitting a supplementary Unicode character.
            end = min(len(line), limit)
            while _utf16_length(line[:end]) > limit:
                end -= max(1, (_utf16_length(line[:end]) - limit + 1) // 2)
            step = _utf16_length(line[:end])
            utf16_offset += step
            length -= step
            line = line[end:]
            page_starts.append(utf16_offset)
            page_size = 0

        utf16_offset += length
        offset = match.end()
        page_size += length
        if line.endswith("\f"):
            page_starts.append(utf16_offset)
            page_size = 0

    return dict(status="ready", page_count=len(page_starts), page_starts=page_starts, sections=sections)


def _pdf_structure(path):
    from pypdf import PdfReader

    with PdfReader(path) as pdf:
        page_count = len(pdf.pages)
        sections = []

        def bookmarks(entries, level=1):
            for entry in entries:
                if len(sections) >= SECTION_LIMIT:
                    return
                if isinstance(entry, list):
                    if level < 9:
                        bookmarks(entry, level + 1)
                else:
                    page = pdf.get_destination_page_number(entry)
                    title = str(entry.title).strip()
                    if title and page is not None and 0 <= page < page_count:
                        sections.append(dict(title=INVALID_TITLE_CHARACTERS.sub('�', title[:160]), page=page + 1, level=level))

        bookmarks(pdf.outline)
        if not sections:
            # Search the top of the first pages for visible text headings in unbookmarked PDFs.
            for index in range(min(page_count, 150)):
                for line in pdf.pages[index].extract_text().splitlines()[:12]:
                    heading = _text_heading(line.strip())
                    if heading:
                        title, level = heading
                        sections.append(dict(title=INVALID_TITLE_CHARACTERS.sub('�', title), page=index + 1, level=level))
                        break
    return dict(status="ready", page_count=page_count, sections=sections)


def extract_structure(path: Path, file_type: str) -> dict:
    if file_type == "pdf":
        return _pdf_structure(path)
    if file_type == "docx":
        text, headings = read_docx(path)
    else:
        text = path.read_bytes().decode("utf-8-sig", errors="replace")
        headings = {}
    return _text_structure(text, headings)


if __name__ == "__main__":
    if sys.platform == "linux":
        # Limit the parser subprocess independently from the worker/API.
        import resource

        memory_limit = 256 * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (memory_limit, memory_limit))
    print(json.dumps(extract_structure(Path(sys.argv[1]), sys.argv[2])))
