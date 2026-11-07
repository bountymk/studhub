"""Version 2 test contract with source references and matching questions."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, HttpUrl, model_validator

from app.schemas.common import ContractModel, Identifier, NonEmptyText
from app.schemas.tests import (
    AnswerOption,
    MultipleChoiceQuestion,
    SingleChoiceQuestion,
    TestMetadata,
)

Difficulty = Literal["easy", "medium", "hard"]


class TestGenerationOptions(ContractModel):
    __test__ = False

    material_id: UUID
    source_url: HttpUrl
    count: int = Field(default=9, ge=5, le=15)
    difficulty: Difficulty = "medium"


class SectionReference(ContractModel):
    id: Identifier
    title: NonEmptyText
    url: HttpUrl
    page: int | None = Field(default=None, ge=1)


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


class TestDocumentV2(ContractModel):
    __test__ = False

    schema_version: Literal["2.0"]
    id: UUID
    metadata: TestMetadata
    questions: list[QuestionV2] = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def validate_question_ids(self) -> "TestDocumentV2":
        if len({question.id for question in self.questions}) != len(self.questions):
            raise ValueError("Question IDs must be unique within a test")
        return self
