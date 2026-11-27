"""Version 2 test contract with source references and matching questions."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, Field, HttpUrl, model_validator

from app.schemas.common import ContractModel, Identifier, MaterialIds, NonEmptyText
from app.schemas.tests import (
    AnswerOption,
    MultipleChoiceQuestion,
    SingleChoiceQuestion,
    TestMetadata,
)

Difficulty = Literal["easy", "medium", "hard"]
QuestionType = Literal["single", "multiple", "matching"]


def unique_types(values: list[QuestionType]) -> list[QuestionType]:
    if len(set(values)) != len(values):
        raise ValueError("Question types must be unique")
    return values


QuestionTypes = Annotated[
    list[QuestionType],
    Field(min_length=1, max_length=3, json_schema_extra={"uniqueItems": True}),
    AfterValidator(unique_types),
]


class QuestionOptions(ContractModel):
    count: int = Field(default=9, ge=5, le=15)
    difficulty: Difficulty = "medium"
    types: QuestionTypes = Field(default_factory=lambda: ["single", "multiple", "matching"])


class TestGenerationOptions(QuestionOptions):
    __test__ = False

    material_id: UUID
    source_url: HttpUrl


class BatchTestOptions(QuestionOptions):
    material_ids: MaterialIds
    source_urls: list[HttpUrl] = Field(min_length=1)

    @model_validator(mode="after")
    def check_source_urls(self) -> "BatchTestOptions":
        if len(self.material_ids) != len(self.source_urls):
            raise ValueError("Each material must have one source URL")
        return self


class SectionReference(ContractModel):
    id: Identifier
    title: NonEmptyText
    url: HttpUrl
    page: int | None = Field(default=None, ge=1)
    page_number: int | None = Field(default=None, ge=1)
    material_id: UUID | None = None

    @model_validator(mode="before")
    @classmethod
    def read_page_aliases(cls, value: object) -> object:
        if isinstance(value, dict):
            if "page_number" not in value and "page" in value:
                return {**value, "page_number": value["page"]}
            if "page" not in value and "page_number" in value:
                return {**value, "page": value["page_number"]}
        return value

    @model_validator(mode="after")
    def check_page_aliases(self) -> "SectionReference":
        if self.page != self.page_number:
            raise ValueError("page and page_number must match")
        return self


class Citation(ContractModel):
    section: SectionReference
    quote: NonEmptyText = Field(max_length=500)


class SourcedSingleQuestion(SingleChoiceQuestion):
    source: Citation


class SourcedMultipleQuestion(MultipleChoiceQuestion):
    source: Citation


class MatchPair(ContractModel):
    term_id: Identifier
    definition_id: Identifier


def check_pair_ids(pairs: list[MatchPair]) -> tuple[set[str], set[str]]:
    term_ids = {pair.term_id for pair in pairs}
    definition_ids = {pair.definition_id for pair in pairs}
    if len(term_ids) != len(pairs) or len(definition_ids) != len(pairs):
        raise ValueError("A term and a definition can each occur in at most one pair")
    return term_ids, definition_ids


class MatchingQuestion(ContractModel):
    id: Identifier
    type: Literal["matching"]
    prompt: NonEmptyText
    terms: list[AnswerOption] = Field(min_length=2, max_length=8)
    definitions: list[AnswerOption] = Field(min_length=2, max_length=8)
    correct_pairs: list[MatchPair] = Field(min_length=2, max_length=8)
    explanation: NonEmptyText
    points: int = Field(default=1, ge=1, le=100)
    source: Citation

    @model_validator(mode="after")
    def validate_pairs(self) -> "MatchingQuestion":
        term_ids, definition_ids = check_pair_ids(self.correct_pairs)
        for items, ids in ((self.terms, term_ids), (self.definitions, definition_ids)):
            if len(ids) != len(items) or ids != {item.id for item in items}:
                raise ValueError("Matching keys must cover every item exactly once")
            if len({item.text.strip().casefold() for item in items}) != len(items):
                raise ValueError("Items on the same side must have distinct text")
        return self


QuestionV2 = Annotated[
    SourcedSingleQuestion | SourcedMultipleQuestion | MatchingQuestion,
    Field(discriminator="type"),
]


class TestMetadataV2(TestMetadata):
    material_id: UUID | None = None
    material_ids: MaterialIds | None = None

    @model_validator(mode="after")
    def check_materials(self) -> "TestMetadataV2":
        if self.material_ids is None:
            if self.material_id is None:
                raise ValueError("At least one material ID is required")
        elif self.material_id is not None and self.material_ids != [self.material_id]:
            raise ValueError("material_id is only used for a single source")
        return self


class TestDocumentV2(ContractModel):
    __test__ = False

    schema_version: Literal["2.0"]
    id: UUID
    metadata: TestMetadataV2
    questions: list[QuestionV2] = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def validate_question_ids(self) -> "TestDocumentV2":
        if len({question.id for question in self.questions}) != len(self.questions):
            raise ValueError("Question IDs must be unique within a test")
        return self
