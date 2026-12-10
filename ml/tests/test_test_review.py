import json
from fractions import Fraction
from io import BytesIO
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator, FormatChecker
from pypdf import PdfReader, PdfWriter

from app.main import app
from app.schemas.export import contracts
from app.schemas.test_generation import TestGenerationOptions
from app.schemas.test_review import ReviewRequest
from app.schemas.tests import AnswerOption
from app.services.test_review import review_test
from tests.conftest import make_pdf
from tests.test_test_generation import StubQuestions, build_test


def test_repeating_partial_scores_are_accumulated_without_rounding(settings):
    from uuid import uuid4

    test = build_test(
        settings,
        StubQuestions(),
        options=TestGenerationOptions(
            material_id=uuid4(),
            source_url="https://studyhub.example/materials/example",
            count=10,
        ),
    )
    answers = []
    single_number = 0
    partial_multiple = partial_matching = False
    for question in test.questions:
        if question.type == "matching":
            pairs = question.correct_pairs
            if not partial_matching:
                pairs = pairs[:1]
                partial_matching = True
            answers.append({"question_id": question.id, "type": "matching", "pairs": pairs})
        else:
            selected = list(question.correct_answer_ids)
            if question.type == "single":
                single_number += 1
                if single_number <= 2:
                    selected = []
            elif not partial_multiple:
                question.options.append(AnswerOption(id="d", text="Дополнительный вариант"))
                # Revalidate a test with three correct choices and one wrong choice.
                question.correct_answer_ids = ["a", "b", "c"]
                selected = ["a", "b"]
                partial_multiple = True
            answers.append(
                {"question_id": question.id, "type": question.type, "option_ids": selected}
            )
    payload = test.model_dump(mode="json")
    request = ReviewRequest(test=payload, answers=answers)
    result = review_test(request)
    assert result.max_points == 10
    assert result.points == float(Fraction(43, 6))
    assert result.fraction == float(Fraction(43, 60))
    assert result.points != round(result.points, 2)
    assert len(result.review) == 4


@pytest.mark.parametrize(
    "selected,expected",
    [
        (["a", "c"], 1),
        (["a"], 0.5),
        (["a", "b"], 0),
        (["a", "b", "c"], 0.5),
        (["a", "b", "c", "d"], 0),
        ([], 0),
    ],
)
def test_partial_choice_score(settings, selected, expected):
    test = build_test(settings, StubQuestions()).model_dump(mode="json")
    question = next(question for question in test["questions"] if question["type"] == "multiple")
    question["options"].append({"id": "d", "text": "Другой отвлекающий вариант"})
    question["points"] = 4
    submission = {"question_id": question["id"], "type": "multiple", "option_ids": selected}
    with TestClient(app) as client:
        response = client.post("/v1/tests/review", json={"test": test, "answers": [submission]})
    assert response.status_code == 200
    body = response.json()
    assert body["points"] == expected * 4
    assert body["max_points"] == 8
    assert body["fraction"] == expected / 2
    item = next((row for row in body["review"] if row["question_id"] == question["id"]), None)
    if expected == 1:
        assert item is None
    else:
        assert item["fraction"] == expected
        assert item["corrections"]["missed_option_ids"] == [
            option for option in ["a", "c"] if option not in selected
        ]
        assert item["corrections"]["incorrect_option_ids"] == [
            option for option in selected if option in ["b", "d"]
        ]


def test_partial_matching_and_recommendations(settings):
    test = build_test(settings, StubQuestions()).model_dump(mode="json")
    question = test["questions"][-1]
    for index in (3, 4):
        question["terms"].append({"id": f"t{index}", "text": f"Термин {index}"})
        question["definitions"].append({"id": f"d{index}", "text": f"Значение {index}"})
        question["correct_pairs"].append({"term_id": f"t{index}", "definition_id": f"d{index}"})
    payload = {
        "test": test,
        "answers": [
            {
                "question_id": question["id"],
                "type": "matching",
                "pairs": list(reversed(question["correct_pairs"][:3])),
            }
        ],
    }
    with TestClient(app) as client:
        response = client.post("/v1/tests/review", json=payload)
    assert response.status_code == 200
    body = response.json()
    Draft202012Validator(
        contracts()["test-review.v1.schema.json"], format_checker=FormatChecker()
    ).validate(body)
    assert body["points"] == 0.75
    assert body["review"][-1]["fraction"] == 0.75
    assert body["review"][-1]["corrections"]["missed_pairs"] == [question["correct_pairs"][-1]]
    assert body["review"][-1]["source"] == question["source"]
    assert body["recommendations"] == [question["source"]["section"]]


@pytest.mark.parametrize(
    "answer,code",
    [
        ({"question_id": "missing", "type": "single", "option_ids": []}, "unknown_question"),
        ({"question_id": "single-0", "type": "multiple", "option_ids": []}, "answer_type_mismatch"),
        ({"question_id": "single-0", "type": "single", "option_ids": ["d"]}, "unknown_option"),
        (
            {
                "question_id": "matching-0",
                "type": "matching",
                "pairs": [{"term_id": "t1", "definition_id": "nonexistent"}],
            },
            "unknown_match_item",
        ),
    ],
)
def test_review_rejects_invalid_submissions(settings, answer, code):
    test = build_test(settings, StubQuestions()).model_dump(mode="json")
    with TestClient(app) as client:
        response = client.post("/v1/tests/review", json={"test": test, "answers": [answer]})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == code


def test_review_reads_legacy_tests():
    path = Path(__file__).parents[1] / "schemas" / "examples" / "test.v1.json"
    legacy_test = json.loads(path.read_text(encoding="utf-8"))
    with TestClient(app) as client:
        response = client.post("/v1/tests/review", json={"test": legacy_test, "answers": []})
    assert response.status_code == 200
    assert response.json()["recommendations"] == []
    assert all(item["source"] is None for item in response.json()["review"])


def test_pdf_review_and_retry_keep_real_page_and_only_errored_question(settings):
    writer = PdfWriter()
    writer.add_blank_page(width=600, height=800)
    writer.add_page(PdfReader(BytesIO(make_pdf())).pages[0])
    file = BytesIO()
    writer.write(file)
    test = build_test(settings, StubQuestions(), file.getvalue(), "lecture.pdf").model_dump(
        mode="json"
    )
    test["metadata"].pop("material_ids")
    answers = []
    for question in test["questions"]:
        # Exercise v2 payloads persisted before page_number existed.
        question["source"]["section"].pop("page_number")
        answer = {"type": question["type"], "question_id": question["id"]}
        if question["type"] == "matching":
            answer["pairs"] = question["correct_pairs"]
        else:
            answer["option_ids"] = question["correct_answer_ids"]
        answers.append(answer)

    wrong_answer = {**answers[0], "option_ids": ["b"]}
    with TestClient(app) as client:
        review = client.post(
            "/v1/tests/review", json={"test": test, "answers": [wrong_answer, *answers[1:]]}
        )
        assert review.status_code == 200, review.text
        items = review.json()["review"]
        assert len(items) == 1
        section = items[0]["source"]["section"]
        assert section["page_number"] == section["page"] == 2
        assert section["url"].endswith("#page=2")
        assert items[0]["source"]["quote"] == "TCP provides reliable delivery."
        assert items[0]["explanation"]
        retry_ids = {item["question_id"] for item in items}
        retry_test = {**test, "questions": [q for q in test["questions"] if q["id"] in retry_ids]}
        retry = client.post("/v1/tests/review", json={"test": retry_test, "answers": answers[:1]})
    assert retry.status_code == 200, retry.text
    assert retry.json()["review"] == []
    assert retry.json()["points"] == retry.json()["max_points"] == 1
