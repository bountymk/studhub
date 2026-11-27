"""Private ML contract snapshot. Keep in sync with ml/app/schemas/{common,tests,test_generation,test_review}.

The services run independently; learner responses use explicit DTOs from schemas/test.py.
"""

from __future__ import annotations

from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    JsonValue,
    StringConstraints,
    model_validator,
)

NonEmptyText = Annotated[str, StringConstraints(min_length=1, pattern=r"\S")]


Identifier = Annotated[
    str, StringConstraints(min_length=1, max_length=80, pattern=r"^[\w-]+$")
]


def _unique_material_ids(ids: list[UUID]) -> list[UUID]:
    if len(set(ids)) != len(ids):
        raise ValueError("Material IDs must be unique")
    return ids


MaterialIds = Annotated[
    list[UUID],
    Field(min_length=1, json_schema_extra={"uniqueItems": True}),
    AfterValidator(_unique_material_ids),
]


class ContractModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class GenerationInfo(ContractModel):
    kind: NonEmptyText
    provider: NonEmptyText
    model: NonEmptyText
    pipeline_version: NonEmptyText
    prompt_version: NonEmptyText
    parameters: dict[str, JsonValue] = Field(default_factory=dict)


class ErrorDetail(ContractModel):
    code: str
    message: str


class ErrorResponse(ContractModel):
    error: ErrorDetail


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


Question = Annotated[
    SingleChoiceQuestion | MultipleChoiceQuestion, Field(discriminator="type")
]


class TestMetadata(ContractModel):
    material_id: UUID
    title: NonEmptyText
    language: str = Field(
        min_length=2, max_length=35, pattern=r"^[a-z]{2,3}(-[A-Za-z0-9]+)*$"
    )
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
    types: QuestionTypes = Field(
        default_factory=lambda: ["single", "multiple", "matching"]
    )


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


Submission = Annotated[
    ChoiceSubmission | MatchingSubmission, Field(discriminator="type")
]


StoredTest = Annotated[
    TestDocument | TestDocumentV2, Field(discriminator="schema_version")
]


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
    corrections: Annotated[
        ChoiceCorrections | MatchingCorrections, Field(discriminator="type")
    ]
    source: Citation | None


class ReviewResult(ContractModel):
    schema_version: Literal["1.0"] = "1.0"
    test_id: UUID
    fraction: UnitScore
    points: float = Field(ge=0)
    max_points: int = Field(ge=1)
    review: list[QuestionReview]
    recommendations: list[SectionReference]
