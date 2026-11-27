from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, Field, model_validator

from app.schemas.test_contract import (
    AnswerOption,
    ContractModel,
    Identifier,
    QuestionTypes,
    ReviewResult,
    Submission,
    TestDocumentV2,
)


class TestGenerate(ContractModel):
    material_ids: list[UUID] = Field(min_length=1, max_length=32)
    types: QuestionTypes = Field(
        default_factory=lambda: ["single", "multiple", "matching"]
    )
    count: int = Field(default=9, ge=5, le=15)
    difficulty: Literal["easy", "medium", "hard"] = "medium"

    @model_validator(mode="after")
    def unique_materials(self):
        if len(set(self.material_ids)) != len(self.material_ids):
            raise ValueError("Material IDs must be unique")
        return self


class LearnerChoice(ContractModel):
    id: Identifier
    type: Literal["single", "multiple"]
    prompt: str
    points: int
    options: list[AnswerOption]


class LearnerMatching(ContractModel):
    id: Identifier
    type: Literal["matching"]
    prompt: str
    points: int
    terms: list[AnswerOption]
    definitions: list[AnswerOption]


class TestRead(ContractModel):
    id: UUID
    space_id: UUID
    source_test_id: UUID | None
    material_ids: list[UUID]
    title: str
    created_at: AwareDatetime
    questions: list[
        Annotated[LearnerChoice | LearnerMatching, Field(discriminator="type")]
    ]


class TestSubmit(ContractModel):
    answers: list[Submission] = Field(max_length=200)

    @model_validator(mode="after")
    def unique_answers(self):
        if len({answer.question_id for answer in self.answers}) != len(self.answers):
            raise ValueError("Answers must contain unique question IDs")
        return self


class TestCopy(ContractModel):
    space_id: UUID


class TestAttemptRead(ContractModel):
    id: UUID
    test_id: UUID
    score: Decimal = Field(
        ge=0, le=100, description="Процент набранных баллов, от 0 до 100"
    )
    completed_at: datetime
    answers: list[Submission] = Field(default_factory=list)
    result: ReviewResult


def learner_test(row, payload: TestDocumentV2) -> TestRead:
    # Explicit allowlist: never expose answer keys, citations, explanations or extensions.
    questions = []
    for question in payload.questions:
        common = {
            "id": question.id,
            "type": question.type,
            "prompt": question.prompt,
            "points": question.points,
        }
        if question.type == "matching":
            questions.append(
                LearnerMatching(
                    **common, terms=question.terms, definitions=question.definitions
                )
            )
        else:
            questions.append(LearnerChoice(**common, options=question.options))
    return TestRead(
        id=row.id,
        space_id=row.space_id,
        source_test_id=row.source_test_id,
        material_ids=payload.metadata.material_ids or [payload.metadata.material_id],
        title=row.title,
        created_at=row.created_at,
        questions=questions,
    )
