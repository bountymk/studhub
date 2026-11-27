from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, JsonValue, model_validator


class ContractModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class SummaryGenerate(ContractModel):
    length: Literal["short", "medium", "detailed"] = "detailed"
    max_words: int | None = Field(default=None, ge=10, le=2000)
    language: str = Field(default="ru", pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]+)*$", max_length=35)

    @property
    def word_limit(self) -> int:
        return self.max_words or {"short": 100, "medium": 250, "detailed": 500}[self.length]


class SummarySourceDocument(ContractModel):
    filename: str = Field(min_length=1, max_length=255)
    format: Literal["pdf", "docx", "txt"]
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    size_bytes: int = Field(gt=0)
    text_characters: int = Field(gt=0)
    page_count: int | None = Field(default=None, ge=1)
    warnings: list[str] = Field(default_factory=list)


class SummarySource(ContractModel):
    material_id: UUID
    source: SummarySourceDocument


class SummarySection(ContractModel):
    heading: str = Field(min_length=1, max_length=200, pattern=r"\S")
    key_points: list[str] = Field(min_length=1, max_length=12)


class SummaryDefinition(ContractModel):
    term: str = Field(min_length=1, max_length=200, pattern=r"\S")
    definition: str = Field(min_length=1, max_length=32000, pattern=r"\S")


class SummaryContent(ContractModel):
    content: str = Field(min_length=1, max_length=32000, pattern=r"\S")
    length: Literal["short", "medium", "detailed"]
    language: str
    max_words: int = Field(ge=1, le=2000)
    word_count: int = Field(ge=1)
    sections: list[SummarySection] = Field(min_length=1, max_length=12)
    key_definitions: list[SummaryDefinition] = Field(max_length=20)
    conclusions: list[str] = Field(min_length=1, max_length=12)

    def render_content(self) -> str:
        definitions, conclusions = (
            ("Ключевые определения", "Выводы")
            if self.language.startswith("ru") else ("Key definitions", "Conclusions")
        )
        blocks = [
            "\n".join([f"## {section.heading}", *(f"- {point}" for point in section.key_points)])
            for section in self.sections
        ]
        if self.key_definitions:
            blocks.append("\n".join([
                f"## {definitions}", *(f"- {item.term} — {item.definition}" for item in self.key_definitions),
            ]))
        blocks.append("\n".join([f"## {conclusions}", *(f"- {item}" for item in self.conclusions)]))
        return "\n\n".join(blocks)

    @model_validator(mode="after")
    def check_content(self):
        if self.word_count != len(self.content.split()) or self.word_count > self.max_words:
            raise ValueError("Invalid summary word count")
        texts = [point for section in self.sections for point in section.key_points]
        if any(not value.strip() or len(value) > 32000 for value in texts + self.conclusions):
            raise ValueError("Invalid summary text")
        if self.content != self.render_content():
            raise ValueError("Summary text and structure must match")
        return self


class SummaryGeneration(ContractModel):
    kind: Literal["space_summary"]
    provider: str
    model: str
    pipeline_version: str
    prompt_version: str
    parameters: dict[str, JsonValue] = Field(default_factory=dict)


class SpaceSummaryRead(ContractModel):
    schema_version: Literal["1.0"]
    id: UUID
    space_id: UUID
    created_at: AwareDatetime
    materials: list[SummarySource] = Field(min_length=1)
    topic: str = Field(min_length=1, max_length=200, pattern=r"\S")
    summary: SummaryContent
    generation: SummaryGeneration

    @model_validator(mode="after")
    def unique_sources(self):
        if len({item.material_id for item in self.materials}) != len(self.materials):
            raise ValueError("Duplicate material IDs")
        return self
