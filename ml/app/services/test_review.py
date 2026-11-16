"""Compare a student's attempt with the trusted test key without a model call."""

from fractions import Fraction

from app.core.errors import MLServiceError
from app.schemas.test_generation import MatchingQuestion, SectionReference
from app.schemas.test_review import (
    ChoiceCorrections,
    ChoiceSubmission,
    MatchingCorrections,
    MatchingSubmission,
    QuestionReview,
    ReviewRequest,
    ReviewResult,
)


def review_test(request: ReviewRequest) -> ReviewResult:
    submissions = {answer.question_id: answer for answer in request.answers}
    if submissions.keys() - {question.id for question in request.test.questions}:
        raise MLServiceError("unknown_question", "Ответ содержит неизвестный вопрос.")

    review = []
    sections: dict[str, SectionReference] = {}
    total_points = Fraction(0)
    max_points = sum(question.points for question in request.test.questions)
    for question in request.test.questions:
        submission = submissions.get(question.id)
        if submission is not None and submission.type != question.type:
            raise MLServiceError("answer_type_mismatch", "Тип ответа не совпадает с типом вопроса.")

        corrections: ChoiceCorrections | MatchingCorrections
        if isinstance(question, MatchingQuestion):
            pairs = submission.pairs if isinstance(submission, MatchingSubmission) else []
            valid_terms = {item.id for item in question.terms}
            valid_definitions = {item.id for item in question.definitions}
            if any(
                pair.term_id not in valid_terms or pair.definition_id not in valid_definitions
                for pair in pairs
            ):
                raise MLServiceError(
                    "unknown_match_item", "Ответ содержит неизвестный элемент пары."
                )
            expected = {pair.term_id: pair.definition_id for pair in question.correct_pairs}
            selected = {pair.term_id: pair.definition_id for pair in pairs}
            missed = [
                pair
                for pair in question.correct_pairs
                if selected.get(pair.term_id) != pair.definition_id
            ]
            fraction = Fraction(len(expected) - len(missed), len(expected))
            corrections = MatchingCorrections(
                type="matching",
                missed_pairs=missed,
                incorrect_pairs=[
                    pair for pair in pairs if expected[pair.term_id] != pair.definition_id
                ],
            )
        else:
            selected_ids = submission.option_ids if isinstance(submission, ChoiceSubmission) else []
            options = {option.id for option in question.options}
            selected_set = set(selected_ids)
            if selected_set - options:
                raise MLServiceError("unknown_option", "Ответ содержит неизвестный вариант.")
            correct = set(question.correct_answer_ids)
            wrong = options - correct
            fraction = Fraction(len(selected_set & correct), len(correct))
            if wrong:
                penalty = Fraction(len(selected_set & wrong), len(wrong))
                fraction = max(Fraction(0), fraction - penalty)
            corrections = ChoiceCorrections(
                type=question.type,
                missed_option_ids=[
                    option_id
                    for option_id in question.correct_answer_ids
                    if option_id not in selected_set
                ],
                incorrect_option_ids=[
                    option_id for option_id in selected_ids if option_id in wrong
                ],
            )

        points = fraction * question.points
        total_points += points
        if fraction < 1:
            source = getattr(question, "source", None)
            if source is not None:
                sections.setdefault(source.section.id, source.section)
            review.append(
                QuestionReview(
                    question_id=question.id,
                    fraction=float(fraction),
                    points=float(points),
                    max_points=question.points,
                    explanation=question.explanation,
                    corrections=corrections,
                    source=source,
                )
            )
    return ReviewResult(
        test_id=request.test.id,
        fraction=float(total_points / max_points),
        points=float(total_points),
        max_points=max_points,
        review=review,
        recommendations=list(sections.values()),
    )
