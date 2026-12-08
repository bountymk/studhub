import uuid
from copy import deepcopy
from pathlib import Path

import pytest
from sqlalchemy import event, select

from app.models import SpaceSummary
from tests.conftest import auth_header, make_token
from tests.test_summaries import _post
from tests.test_summaries import ml_stub as ml_stub
from tests.test_summaries import summary_data as summary_data
from tests import test_tests_api as quiz_fixtures
from tests.test_tests_api import generated

quiz_data = quiz_fixtures.data
quiz_ml_stub = quiz_fixtures.ml


def details(client, data, **params):
    return client.get(
        f"/spaces/{data.target.id}", headers=auth_header(make_token(data.owner)), params=params,
    )


def test_saved_summary_is_returned_after_reload_without_reading_files(
    db_client, db_session, summary_data, ml_stub, monkeypatch,
):
    data = summary_data
    generated = _post(db_client, data)
    assert generated.status_code == 200
    url = f"/spaces/{data.target.id}"
    headers = auth_header(make_token(data.owner))

    def forbidden(*args, **kwargs):
        pytest.fail("Metadata request must not read source files")

    monkeypatch.setattr(Path, "read_bytes", forbidden)
    statements = []

    def record(connection, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith(("SELECT", "WITH")):
            statements.append(statement)

    engine = db_session.get_bind().engine
    event.listen(engine, "before_cursor_execute", record)
    try:
        for _ in range(2):
            db_session.expire_all()
            statements.clear()
            response = db_client.get(url, headers=headers, params={"limit": 1, "offset": 100})
            assert response.status_code == 200
            assert response.json()["materials"]["items"] == []
            assert response.json()["space_summary"] == generated.json()
            assert len(statements) <= 5
    finally:
        event.remove(engine, "before_cursor_execute", record)


def test_hidden_foreign_material_hides_saved_space_summary(db_client, db_session, summary_data, ml_stub):
    data = summary_data
    source = data.space(data.other, public=True)
    borrowed = data.material(source, b"Borrowed public source")
    data.link(data.target, borrowed)
    assert _post(db_client, data).status_code == 200
    assert details(db_client, data).json()["space_summary"] is not None
    borrowed.is_public = False
    db_session.flush()
    response = details(db_client, data)
    assert response.status_code == 200
    assert response.json()["space_summary"] is None


def test_added_source_hides_outdated_summary(db_client, summary_data, ml_stub):
    data = summary_data
    assert _post(db_client, data).status_code == 200
    data.material(data.target, b"Additional source")
    response = details(db_client, data)
    assert response.status_code == 200
    assert response.json()["space_summary"] is None


@pytest.mark.parametrize("field", ["id", "space_id"])
def test_invalid_saved_summary_is_not_exposed(db_client, db_session, summary_data, ml_stub, field):
    data = summary_data
    assert _post(db_client, data).status_code == 200
    row = db_session.scalar(select(SpaceSummary).where(SpaceSummary.space_id == data.target.id))
    payload = deepcopy(row.payload)
    payload[field] = str(uuid.uuid4())
    row.payload = payload
    db_session.flush()
    response = details(db_client, data)
    assert response.status_code == 503
    assert payload[field] not in response.text


def test_test_metadata_contains_count_and_difficulty_without_keys(db_client, quiz_data, quiz_ml_stub):
    test = generated(db_client, quiz_data)
    response = details(db_client, quiz_data)
    assert response.status_code == 200
    row = next(item for item in response.json()["tests"] if item["id"] == test["id"])
    assert row["questions_count"] == 5
    assert row["difficulty"] == "medium"
    for secret in ["correct_answer_ids", "correct_pairs", "Private explanation", "Private source quote", "hidden-key"]:
        assert secret not in response.text
