from html import escape
from io import BytesIO
from pathlib import Path
from threading import Lock

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from app.schemas.space_summary import SpaceSummaryRead

_FONT_LOCK = Lock()


def _register_fonts() -> None:
    with _FONT_LOCK:
        if "StudyHubSans" not in pdfmetrics.getRegisteredFontNames():
            folder = Path(__file__).resolve().parents[1] / "assets" / "fonts"
            pdfmetrics.registerFont(TTFont("StudyHubSans", str(folder / "DejaVuSans.ttf")))
            pdfmetrics.registerFont(TTFont("StudyHubSansBold", str(folder / "DejaVuSans-Bold.ttf")))
            pdfmetrics.registerFontFamily("StudyHubSans", normal="StudyHubSans", bold="StudyHubSansBold")


def _text(value: str) -> str:
    # Разметка, URL картинок и управляющие символы из текста не исполняются.
    return escape("".join(c for c in value if c >= " " or c in "\n\t"), quote=False).replace("\n", "<br/>")


def render_summary_pdf(title: str, result: SpaceSummaryRead) -> bytes:
    _register_fonts()
    output = BytesIO()
    doc = SimpleDocTemplate(
        output, pagesize=A4, rightMargin=22 * mm, leftMargin=22 * mm,
        topMargin=22 * mm, bottomMargin=22 * mm, title="StudyHub — выжимка",
        author="StudyHub", pageCompression=1,
    )
    body = ParagraphStyle(
        "Body", fontName="StudyHubSans", fontSize=10.5, leading=16,
        spaceAfter=6, alignment=TA_LEFT, splitLongWords=True,
    )
    heading = ParagraphStyle(
        "Heading", parent=body, fontName="StudyHubSansBold", fontSize=13,
        leading=18, spaceBefore=12, spaceAfter=7, keepWithNext=True,
    )
    main = ParagraphStyle("Title", parent=heading, fontSize=20, leading=26, spaceBefore=0, spaceAfter=12)
    muted = ParagraphStyle("Meta", parent=body, fontSize=9, textColor=colors.HexColor("#666666"))
    story = [
        Paragraph(_text(title), main), Paragraph(_text(result.topic), heading),
        Paragraph(f"Выжимка · {result.created_at:%d.%m.%Y} · материалов: {len(result.materials)}", muted),
        Spacer(1, 5 * mm),
    ]
    for section in result.summary.sections:
        story.append(Paragraph(_text(section.heading), heading))
        story.extend(Paragraph(_text(point), body, bulletText="•") for point in section.key_points)
    if result.summary.key_definitions:
        story.append(Paragraph("Ключевые определения", heading))
        for item in result.summary.key_definitions:
            story.append(Paragraph(f"<b>{_text(item.term)}</b> — {_text(item.definition)}", body))
    story.append(Paragraph("Выводы", heading))
    story.extend(Paragraph(_text(value), body, bulletText="•") for value in result.summary.conclusions)
    story.append(Paragraph("Материалы", heading))
    story.extend(Paragraph(_text(item.source.filename), muted) for item in result.materials)

    def footer(canvas, document):
        canvas.saveState()
        canvas.setFont("StudyHubSans", 9)
        canvas.setFillColor(colors.HexColor("#666666"))
        canvas.drawString(22 * mm, 12 * mm, "StudyHub")
        canvas.drawRightString(A4[0] - 22 * mm, 12 * mm, str(document.page))
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return output.getvalue()
