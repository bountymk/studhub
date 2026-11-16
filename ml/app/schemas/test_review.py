from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, model_validator

from app.schemas.common import ContractModel, Identifier, NonEmptyText
from app.schemas.test_generation import (
    Citation,
    MatchPair,
    SectionReference,
    TestDocumentV2,
    check_pair_ids,
)
from app.schemas.tests import TestDocument

UnitScore = Annotated[float, Field(ge=0, le=1)]


class ChoiceSubmission(ContractModel):
    type: Literal["single", "multiple"]
    question_id: Identifier
    option_ids: list[Identifier] = Field(max_length=20)

    @model_validator(mode="after")
    def validate_options(self) -> "ChoiceSubmission":
        if len(set(self.option_ids)) != len(self.option_ids):
            raise ValueError("Selected options must be unique")
        if self.type == "single" and len(self.option_ids) > 1:
            raise ValueError("Single choice accepts at most one option")
        return self


class MatchingSubmission(ContractModel):
    type: Literal["matching"]
    question_id: Identifier
    pairs: list[MatchPair] = Field(max_length=8)

    @model_validator(mode="after")
    def validate_pairs(self) -> "MatchingSubmission":
        check_pair_ids(self.pairs)
        return self


Submission = Annotated[ChoiceSubmission | MatchingSubmission, Field(discriminator="type")]
StoredTest = Annotated[TestDocument | TestDocumentV2, Field(discriminator="schema_version")]


class ReviewRequest(ContractModel):
    test: StoredTest
    answers: list[Submission] = Field(max_length=200)

    @model_validator(mode="after")
    def validate_submissions(self) -> "ReviewRequest":
        if len({answer.question_id for answer in self.answers}) != len(self.answers):
            raise ValueError("Answers must contain unique question IDs")
        return self


class ChoiceCorrections(ContractModel):
    type: Literal["single", "multiple"]
    missed_option_ids: list[Identifier]
    incorrect_option_ids: list[Identifier]


class MatchingCorrections(ContractModel):
    type: Literal["matching"]
    missed_pairs: list[MatchPair]
    incorrect_pairs: list[MatchPair]


class QuestionReview(ContractModel):
    question_id: Identifier
    fraction: UnitScore
    points: float = Field(ge=0)
    max_points: int = Field(ge=1)
    explanation: NonEmptyText
    corrections: Annotated[ChoiceCorrections | MatchingCorrections, Field(discriminator="type")]
    source: Citation | None


class ReviewResult(ContractModel):
    schema_version: Literal["1.0"] = "1.0"
    test_id: UUID
    fraction: UnitScore
    points: float = Field(ge=0)
    max_points: int = Field(ge=1)
    review: list[QuestionReview]
    recommendations: list[SectionReference]
