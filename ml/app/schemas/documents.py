from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, Field, model_validator

from app.schemas.common import ContractModel, GenerationInfo, NonEmptyText

SummaryLength = Literal["short", "medium", "detailed"]
DEFAULT_WORD_LIMITS: dict[SummaryLength, int] = {"short": 100, "medium": 250, "detailed": 500}
MAX_SUMMARY_CHARS = 32_000


class SummaryOptions(ContractModel):
    length: SummaryLength = "short"
    max_words: int | None = Field(default=None, ge=10, le=2000)
    language: str = Field(default="ru", pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]+)*$", max_length=35)

    @property
    def word_limit(self) -> int:
        return self.max_words if self.max_words is not None else DEFAULT_WORD_LIMITS[self.length]


class SourceDocument(ContractModel):
    filename: str = Field(min_length=1, max_length=255)
    format: Literal["pdf", "docx", "txt"]
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    size_bytes: int = Field(gt=0)
    text_characters: int = Field(gt=0)
    page_count: int | None = Field(default=None, ge=1)
    warnings: list[str] = Field(default_factory=list)


class SummaryDraft(ContractModel):
    topic: NonEmptyText = Field(max_length=200)
    summary: NonEmptyText = Field(max_length=MAX_SUMMARY_CHARS)


class SummaryContent(ContractModel):
    content: NonEmptyText
    length: SummaryLength
    language: str
    max_words: int = Field(ge=1, le=2000)
    word_count: int = Field(ge=1)

    @model_validator(mode="after")
    def check_word_count(self) -> "SummaryContent":
        if self.word_count != len(self.content.split()):
            raise ValueError("word_count must match the summary content")
        if self.word_count > self.max_words:
            raise ValueError("Summary exceeds the word limit")
        return self


class SummarySection(ContractModel):
    heading: NonEmptyText = Field(max_length=200)
    key_points: list[NonEmptyText] = Field(min_length=1, max_length=12)


class KeyDefinition(ContractModel):
    term: NonEmptyText = Field(max_length=200)
    definition: NonEmptyText


class SummaryStructure(ContractModel):
    sections: list[SummarySection] = Field(min_length=1, max_length=12)
    key_definitions: list[KeyDefinition] = Field(max_length=20)
    conclusions: list[NonEmptyText] = Field(min_length=1, max_length=12)

    def render(self, language: str) -> str:
        definitions_title, conclusions_title = (
            ("Ключевые определения", "Выводы")
            if language.startswith("ru")
            else ("Key definitions", "Conclusions")
        )
        blocks = [
            "\n".join([f"## {section.heading}", *(f"- {point}" for point in section.key_points)])
            for section in self.sections
        ]
        if self.key_definitions:
            definitions = [f"- {entry.term} — {entry.definition}" for entry in self.key_definitions]
            blocks.append("\n".join([f"## {definitions_title}", *definitions]))
        blocks.append(
            "\n".join([f"## {conclusions_title}", *(f"- {item}" for item in self.conclusions)])
        )
        return "\n\n".join(blocks)


class StructuredSummaryDraft(SummaryStructure):
    topic: NonEmptyText = Field(max_length=200)


class StructuredSummaryContent(SummaryContent, SummaryStructure):
    content: NonEmptyText = Field(max_length=MAX_SUMMARY_CHARS)


class DocumentAnalysisBase(ContractModel):
    id: UUID
    material_id: UUID | None
    created_at: AwareDatetime
    source: SourceDocument
    topic: NonEmptyText = Field(max_length=200)
    generation: GenerationInfo


class DocumentAnalysis(DocumentAnalysisBase):
    schema_version: Literal["1.0"]
    summary: SummaryContent


class DocumentAnalysisV2(DocumentAnalysisBase):
    schema_version: Literal["2.0"]
    summary: StructuredSummaryContent


class SpaceSummarySource(ContractModel):
    material_id: UUID
    source: SourceDocument


class SpaceSummary(ContractModel):
    schema_version: Literal["1.0"]
    id: UUID
    space_id: UUID
    created_at: AwareDatetime
    materials: list[SpaceSummarySource] = Field(min_length=1)
    topic: NonEmptyText = Field(max_length=200)
    summary: StructuredSummaryContent
    generation: GenerationInfo
