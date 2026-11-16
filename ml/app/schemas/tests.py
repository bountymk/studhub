"""Versioned ML -> Backend contract; not a learner-facing response."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, Field, JsonValue, model_validator

from app.schemas.common import ContractModel, GenerationInfo, Identifier, NonEmptyText


class AnswerOption(ContractModel):
    id: Identifier
    text: NonEmptyText


class ChoiceQuestion(ContractModel):
    id: Identifier
    prompt: NonEmptyText
    options: list[AnswerOption] = Field(min_length=2, max_length=20)
    explanation: NonEmptyText
    points: int = Field(default=1, ge=1, le=100)
    extensions: dict[str, JsonValue] = Field(default_factory=dict)

    def check_answers(self, answers: list[str]) -> None:
        option_ids = [option.id for option in self.options]
        if len(option_ids) != len(set(option_ids)):
            raise ValueError("Option IDs must be unique within a question")
        if len(answers) != len(set(answers)):
            raise ValueError("Correct answer IDs must be unique")
        if not set(answers).issubset(option_ids):
            raise ValueError("Correct answer IDs must refer to existing options")


class SingleChoiceQuestion(ChoiceQuestion):
    type: Literal["single"]
    correct_answer_ids: list[Identifier] = Field(
        min_length=1, max_length=1, json_schema_extra={"uniqueItems": True}
    )

    @model_validator(mode="after")
    def validate_answers(self) -> "SingleChoiceQuestion":
        self.check_answers(self.correct_answer_ids)
        return self


class MultipleChoiceQuestion(ChoiceQuestion):
    type: Literal["multiple"]
    correct_answer_ids: list[Identifier] = Field(
        min_length=2, max_length=20, json_schema_extra={"uniqueItems": True}
    )

    @model_validator(mode="after")
    def validate_answers(self) -> "MultipleChoiceQuestion":
        self.check_answers(self.correct_answer_ids)
        return self


Question = Annotated[SingleChoiceQuestion | MultipleChoiceQuestion, Field(discriminator="type")]


class TestMetadata(ContractModel):
    material_id: UUID
    title: NonEmptyText
    language: str = Field(min_length=2, max_length=35, pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]+)*$")
    created_at: AwareDatetime
    generation: GenerationInfo
    extensions: dict[str, JsonValue] = Field(default_factory=dict)


class TestDocument(ContractModel):
    __test__ = False

    schema_version: Literal["1.0"]
    id: UUID
    metadata: TestMetadata
    questions: list[Question] = Field(min_length=1, max_length=200)
    extensions: dict[str, JsonValue] = Field(default_factory=dict)

    @model_validator(mode="after")
    def unique_question_ids(self) -> "TestDocument":
        ids = [question.id for question in self.questions]
        if len(ids) != len(set(ids)):
            raise ValueError("Question IDs must be unique within a test")
        return self
