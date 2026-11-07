import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator, FormatChecker

from app.main import app
from app.schemas.export import contracts
from tests.test_test_generation import StubQuestions, build_test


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
