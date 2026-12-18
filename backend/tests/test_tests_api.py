import json
import uuid
from copy import deepcopy
from datetime import datetime, timezone
from email import policy
from email.parser import BytesParser
from fractions import Fraction
from types import SimpleNamespace

import httpx
import pytest
from app.core import test_ml
from app.core.config import settings
from app.models import Material, Space, SpaceMaterial, Subject
from app.models import Test as Quiz
from app.models import TestAttempt as Attempt
from app.models import TestMaterial as Source
from sqlalchemy import func, inspect, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from tests.conftest import auth_header, make_token


@pytest.fixture
def data(db_session, tmp_path, monkeypatch):
    inspector = inspect(db_session.bind)
    missing = [name for name in ["test_material"] if not inspector.has_table(name)]
    columns = {column["name"] for column in inspector.get_columns("test")}
    if missing or not {"payload", "source_test_id"} <= columns:
        pytest.fail(
            "Apply the approved db/migrations/20261127_test_api.sql manually before DB tests"
        )
    monkeypatch.setattr(settings, "UPLOAD_DIR", tmp_path)
    monkeypatch.setattr(settings, "PUBLIC_API_URL", "https://studyhub.example")
    owner, other, third = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    subject = Subject(name=f"test-api-{uuid.uuid4()}")
    db_session.add(subject)
    db_session.flush()

    def space(user=owner, public=False):
        row = Space(
            user_id=user, subject_id=subject.id, title="Tests", is_public=public
        )
        db_session.add(row)
        db_session.flush()
        return row

    def material(source, content=b"Transactions commit or roll back.", file_type="txt"):
        identifier = uuid.uuid4()
        row = Material(
            is_public=source.is_public, id=identifier,
            space_id=source.id,
            subject_id=subject.id,
            user_id=source.user_id,
            title="Lecture",
            file_type=file_type,
            file_url=f"/materials/{identifier}/file",
            file_size_bytes=len(content),
        )
        db_session.add(row)
        db_session.flush()
        (tmp_path / f"{identifier}.{file_type}").write_bytes(content)
        return row

    def link(target, original):
        db_session.add(SpaceMaterial(space_id=target.id, material_id=original.id))
        db_session.flush()

    target = space()
    original = material(target)
    return SimpleNamespace(
        owner=owner,
        other=other,
        third=third,
        target=target,
        original=original,
        space=space,
        material=material,
        link=link,
        folder=tmp_path,
    )


def document(identifier, fields):
    kinds = [
        kind for kind in ["single", "multiple", "matching"] if kind in fields["types"]
    ]
    count = int(fields["count"])
    questions = []
    for number in range(count):
        kind = kinds[number % len(kinds)]
        source_id = fields["material_ids"][number % len(fields["material_ids"])]
        source_url = fields["source_urls"][fields["material_ids"].index(source_id)]
        q = {
            "id": f"q{number}",
            "type": kind,
            "prompt": f"Question {number}",
            "points": 2,
            "explanation": "Private explanation",
            "source": {
                "section": {
                    "id": f"section-{number}",
                    "title": "Lecture section",
                    "material_id": source_id,
                    "url": source_url + "#section-1",
                },
                "quote": "Private source quote",
            },
        }
        if kind == "matching":
            q.update(
                terms=[
                    {"id": "t1", "text": "Term one"},
                    {"id": "t2", "text": "Term two"},
                ],
                definitions=[
                    {"id": "d2", "text": "Definition two"},
                    {"id": "d1", "text": "Definition one"},
                ],
                correct_pairs=[
                    {"term_id": "t1", "definition_id": "d1"},
                    {"term_id": "t2", "definition_id": "d2"},
                ],
            )
        else:
            q.update(
                options=[{"id": key, "text": key} for key in ["a", "b", "c"]],
                correct_answer_ids=["a"] if kind == "single" else ["a", "b"],
                extensions={"private": "hidden-key"},
            )
        questions.append(q)
    return {
        "schema_version": "2.0",
        "id": str(identifier),
        "metadata": {
            "material_id": fields["material_ids"][0]
            if len(fields["material_ids"]) == 1
            else None,
            "material_ids": fields["material_ids"],
            "title": "Generated test",
            "language": "ru",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "extensions": {"secret": "hidden"},
            "generation": {
                "kind": "test_generation",
                "provider": "stub",
                "model": "offline",
                "pipeline_version": "1.2.0",
                "prompt_version": "test-v2",
                "parameters": {
                    "count": count,
                    "difficulty": fields["difficulty"],
                    "types": kinds,
                },
            },
        },
        "questions": questions,
    }


def review(payload, answers):
    submitted = {item["question_id"]: item for item in answers}
    points, maximum, corrections, recommendations = Fraction(0), 0, [], []
    for q in payload["questions"]:
        a = submitted.get(q["id"], {})
        maximum += q["points"]
        if q["type"] == "matching":
            expected = {p["term_id"]: p["definition_id"] for p in q["correct_pairs"]}
            selected = {p["term_id"]: p["definition_id"] for p in a.get("pairs", [])}
            missed = [
                p
                for p in q["correct_pairs"]
                if selected.get(p["term_id"]) != p["definition_id"]
            ]
            fraction = Fraction(len(expected) - len(missed), len(expected))
            detail = {
                "type": "matching",
                "missed_pairs": missed,
                "incorrect_pairs": [
                    p
                    for p in a.get("pairs", [])
                    if expected[p["term_id"]] != p["definition_id"]
                ],
            }
        else:
            correct = set(q["correct_answer_ids"])
            wrong = {o["id"] for o in q["options"]} - correct
            selected = set(a.get("option_ids", []))
            fraction = max(
                Fraction(0),
                Fraction(len(selected & correct), len(correct))
                - Fraction(len(selected & wrong), len(wrong)),
            )
            detail = {
                "type": q["type"],
                "missed_option_ids": sorted(correct - selected),
                "incorrect_option_ids": sorted(selected & wrong),
            }
        points += fraction * q["points"]
        if fraction < 1:
            corrections.append(
                {
                    "question_id": q["id"],
                    "fraction": float(fraction),
                    "points": float(fraction * q["points"]),
                    "max_points": q["points"],
                    "explanation": q["explanation"],
                    "corrections": detail,
                    "source": q["source"],
                }
            )
            recommendations.append(q["source"]["section"])
    return {
        "schema_version": "1.0",
        "test_id": payload["id"],
        "fraction": float(points / maximum),
        "points": float(points),
        "max_points": maximum,
        "review": corrections,
        "recommendations": recommendations,
    }


@pytest.fixture
def ml(monkeypatch):
    state = SimpleNamespace(
        calls=[],
        http_error=None,
        mutation=None,
        review_mutation=None,
        callback=None,
        exception=None,
    )

    def handler(request):
        assert "authorization" not in request.headers
        state.calls.append(request)
        if state.exception:
            raise state.exception
        if state.callback:
            state.callback(request)
        if state.http_error:
            return httpx.Response(
                state.http_error,
                json={"error": {"code": "internal", "message": "secret-details"}},
            )
        if request.url.path == "/v1/tests/generate/batch":
            message = BytesParser(policy=policy.default).parsebytes(
                b"Content-Type: "
                + request.headers["content-type"].encode()
                + b"\r\n\r\n"
                + request.read()
            )
            fields, uploads = {}, []
            for part in message.iter_parts():
                key = part.get_param("name", header="content-disposition")
                content = part.get_payload(decode=True)
                if key == "files":
                    uploads.append((part.get_filename(), content))
                elif key in ["material_ids", "source_urls", "types"]:
                    fields.setdefault(key, []).append(content.decode())
                else:
                    fields[key] = content.decode()
            state.fields, state.uploads = fields, uploads
            body = document(uuid.UUID(fields["test_id"]), fields)
            if state.mutation:
                state.mutation(body)
            return httpx.Response(200, json=body)
        assert request.url.path == "/v1/tests/review"
        body = json.loads(request.read())
        result = review(body["test"], body["answers"])
        if state.review_mutation:
            state.review_mutation(result)
        return httpx.Response(200, json=result)

    monkeypatch.setattr(
        test_ml,
        "_ml_client",
        lambda: httpx.Client(transport=httpx.MockTransport(handler), trust_env=False),
    )
    return state


def headers(user):
    return auth_header(make_token(user))


def start(client, data, **changes):
    options = {
        "material_ids": [str(data.original.id)],
        "count": 5,
        "types": ["single"],
        **changes,
    }
    return client.post(
        f"/api/v1/spaces/{data.target.id}/tests/generate",
        headers=headers(data.owner),
        json=options,
    )


def generated(client, data):
    response = start(client, data)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.parametrize(
    "verb,path,body",
    [
        ("post", "/spaces/{id}/tests/generate", {"material_ids": [str(uuid.uuid4())]}),
        ("get", "/tests/{id}", None),
        ("post", "/tests/{id}/copy", {"space_id": str(uuid.uuid4())}),
        ("post", "/tests/{id}/submit", {"answers": []}),
        ("get", "/test-attempts/{id}", None),
    ],
)
def test_requires_auth(client, verb, path, body):
    kwargs = {"json": body} if body is not None else {}
    assert (
        getattr(client, verb)(
            "/api/v1" + path.format(id=uuid.uuid4()), **kwargs
        ).status_code
        == 401
    )


def test_openapi(client):
    schema = client.get("/openapi.json").json()
    paths = [
        p
        for p in schema["paths"]
        if p.startswith("/api/v1/") and ("/tests/" in p or "test-attempts" in p)
    ]
    assert {
        "/api/v1/spaces/{space_id}/tests/generate",
        "/api/v1/tests/{test_id}",
        "/api/v1/tests/{test_id}/copy",
        "/api/v1/tests/{test_id}/submit",
        "/api/v1/test-attempts/{attempt_id}",
    } <= set(paths)
    assert not any("test-jobs" in p for p in schema["paths"])
    for path in paths:
        op = next(iter(schema["paths"][path].values()))
        assert op["security"] == [{"HTTPBearer": []}]
        assert op["parameters"][0]["schema"]["format"] == "uuid"
    generate = schema["components"]["schemas"]["TestGenerate"]["properties"]
    assert generate["count"]["minimum"] == 5 and generate["count"]["maximum"] == 15
    op = schema["paths"]["/api/v1/spaces/{space_id}/tests/generate"]["post"]
    assert op["responses"]["200"]["content"]["application/json"]["schema"][
        "$ref"
    ].endswith("/TestRead")
    assert "payload" not in schema["components"]["schemas"]["TestRead"]["properties"]


@pytest.mark.parametrize(
    "types",
    [
        ["single"],
        ["multiple"],
        ["matching"],
        ["multiple", "single"],
        ["single", "multiple", "matching"],
    ],
)
def test_generate_persist_read_and_no_keys(db_client, db_session, data, ml, types):
    other_source = data.material(data.space(data.other, public=True), b"Public source")
    data.link(data.target, other_source)
    ids = [str(data.original.id), str(other_source.id)]
    response = start(db_client, data, material_ids=ids, types=types)
    assert response.status_code == 200, response.text
    test = response.json()
    assert {q["type"] for q in test["questions"]} == set(types)
    assert len(test["questions"]) == 5 and set(test["material_ids"]) == set(ids)
    assert test["space_id"] == str(data.target.id)
    for value in [
        "correct_answer_ids",
        "correct_pairs",
        "explanation",
        "Private source quote",
        "extensions",
        "hidden-key",
    ]:
        assert value not in response.text
    before = len(ml.calls)
    read = db_client.get(f"/api/v1/tests/{test['id']}", headers=headers(data.owner))
    assert read.json() == test and len(ml.calls) == before
    assert read.headers["cache-control"] == "no-store"
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(Quiz)
            .where(Quiz.space_id == data.target.id)
        )
        == 1
    )
    row = db_session.get(Quiz, uuid.UUID(test["id"]))
    assert row.material_id is None
    assert row.payload["questions"][0]["explanation"] == "Private explanation"
    assert (
        len(list(db_session.scalars(select(Source).where(Source.test_id == row.id))))
        == 2
    )
    assert any(
        t["id"] == test["id"]
        for t in db_client.get(
            f"/spaces/{data.target.id}", headers=headers(data.owner)
        ).json()["tests"]
    )
    assert {content for _, content in ml.uploads} == {
        b"Transactions commit or roll back.",
        b"Public source",
    }


@pytest.mark.parametrize("public", [False, True])
def test_generation_target_must_be_owned(db_client, db_session, data, ml, public):
    data.target.user_id, data.target.is_public = data.other, public
    db_session.flush()
    assert start(db_client, data).status_code == 404
    assert not ml.calls


def test_generation_missing_space_and_source_visibility(db_client, data, ml):
    foreign_private = data.material(data.space(data.other))
    public_unlinked = data.material(data.space(data.other, public=True))
    data.link(data.target, foreign_private)
    for identifier in [uuid.uuid4(), foreign_private.id, public_unlinked.id]:
        assert start(db_client, data, material_ids=[str(identifier)]).status_code == 404
    result = db_client.post(
        f"/api/v1/spaces/{uuid.uuid4()}/tests/generate",
        headers=headers(data.owner),
        json={"material_ids": [str(data.original.id)]},
    )
    assert result.status_code == 404
    assert not ml.calls


@pytest.mark.parametrize(
    "changes",
    [
        {"count": 4},
        {"count": 16},
        {"types": []},
        {"types": ["single", "single"]},
        {"types": ["essay"]},
        {"material_ids": []},
        {"difficulty": "impossible"},
        {"user_id": str(uuid.uuid4())},
    ],
)
def test_invalid_options(db_client, data, ml, changes):
    assert start(db_client, data, **changes).status_code == 422
    assert not ml.calls


def test_duplicate_material_selection(db_client, data, ml):
    assert (
        start(db_client, data, material_ids=[str(data.original.id)] * 2).status_code
        == 422
    )


@pytest.mark.parametrize(
    "status,expected",
    [
        (500, 502),
        (401, 502),
        (413, 413),
        (415, 415),
        (422, 422),
        (503, 503),
        (504, 504),
    ],
)
def test_generation_error_rolls_back(db_client, db_session, data, ml, status, expected):
    ml.http_error = status
    result = start(db_client, data)
    assert result.status_code == expected and "secret" not in result.text
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(Quiz)
            .where(Quiz.space_id == data.target.id)
        )
        == 0
    )


def test_material_hidden_during_generation_is_not_saved(db_client, db_session, data, ml):
    source_space = data.space(data.other, public=True)
    source = data.material(source_space)
    data.link(data.target, source)

    def callback(request):
        source.is_public = False
        db_session.flush()

    ml.callback = callback
    result = start(db_client, data, material_ids=[str(source.id)])
    assert result.status_code == 404
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(Quiz)
            .where(Quiz.space_id == data.target.id)
        )
        == 0
    )


def test_file_changed_during_generation_is_not_saved(db_client, db_session, data, ml):
    def callback(request):
        (data.folder / f"{data.original.id}.txt").write_bytes(b"Changed file")

    ml.callback = callback
    result = start(db_client, data)
    assert result.status_code == 409
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(Quiz)
            .where(Quiz.space_id == data.target.id)
        )
        == 0
    )


@pytest.mark.parametrize(
    "mutation",
    [
        lambda x: x.update(id=str(uuid.uuid4())),
        lambda x: x["metadata"].update(
            material_ids=[str(uuid.uuid4())], material_id=None
        ),
        lambda x: x["questions"][0].update(correct_answer_ids=["nonexistent"]),
        lambda x: x["questions"].pop(),
        lambda x: x["questions"][0]["source"]["section"].update(
            url="https://evil.example"
        ),
        lambda x: x["metadata"]["generation"]["parameters"].update(count=15),
    ],
)
def test_invalid_ml_result_is_not_saved(db_client, db_session, data, ml, mutation):
    ml.mutation = mutation
    assert start(db_client, data).status_code == 502
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(Quiz)
            .where(Quiz.space_id == data.target.id)
        )
        == 0
    )


def test_copy_persistence_no_file_or_material_copy_and_source_revocation(
    db_client, db_session, data, ml
):
    source = generated(db_client, data)
    original = db_session.get(Quiz, uuid.UUID(source["id"]))
    payload_before = deepcopy(original.payload)
    data.target.is_public = True
    data.original.is_public = True
    db_session.flush()
    target = data.space(data.other, public=True)
    files_before = {p.name: p.read_bytes() for p in data.folder.iterdir()}
    material_count = db_session.scalar(select(func.count()).select_from(Material))
    url = f"/api/v1/tests/{source['id']}/copy"
    result = db_client.post(
        url, headers=headers(data.other), json={"space_id": str(target.id)}
    )
    assert result.status_code == 201, result.text
    copied = result.json()
    assert copied["id"] != source["id"] and copied["source_test_id"] == source["id"]
    assert (
        copied["space_id"] == str(target.id)
        and copied["material_ids"] == source["material_ids"]
    )
    assert (
        db_client.post(
            url, headers=headers(data.other), json={"space_id": str(target.id)}
        ).status_code
        == 409
    )
    assert (
        db_client.post(
            url, headers=headers(data.owner), json={"space_id": str(data.target.id)}
        ).status_code
        == 409
    )
    assert original.payload == payload_before and original.space_id == data.target.id
    assert (
        db_session.scalar(select(func.count()).select_from(Material)) == material_count
    )
    assert {p.name: p.read_bytes() for p in data.folder.iterdir()} == files_before
    assert (
        db_client.get(
            f"/api/v1/tests/{copied['id']}", headers=headers(data.third)
        ).status_code
        == 200
    )
    assert any(
        t["id"] == copied["id"]
        for t in db_client.get(
            f"/spaces/{target.id}", headers=headers(data.other)
        ).json()["tests"]
    )
    data.original.is_public = False
    db_session.flush()
    assert (
        db_client.get(
            f"/api/v1/tests/{copied['id']}", headers=headers(data.other)
        ).status_code
        == 404
    )
    assert (
        db_client.get(
            f"/api/v1/tests/{copied['id']}", headers=headers(data.third)
        ).status_code
        == 404
    )
    assert not db_client.get(
        f"/spaces/{target.id}", headers=headers(data.other)
    ).json()["tests"]


def test_copy_ownership_and_missing_objects(db_client, db_session, data, ml):
    source = generated(db_client, data)
    own_other = data.space(data.other)
    url = f"/api/v1/tests/{source['id']}/copy"
    for target_id in [own_other.id, uuid.uuid4()]:
        assert (
            db_client.post(
                url, headers=headers(data.owner), json={"space_id": str(target_id)}
            ).status_code
            == 404
        )
    assert (
        db_client.post(
            url, headers=headers(data.other), json={"space_id": str(own_other.id)}
        ).status_code
        == 404
    )
    assert (
        db_client.post(
            f"/api/v1/tests/{uuid.uuid4()}/copy",
            headers=headers(data.owner),
            json={"space_id": str(data.target.id)},
        ).status_code
        == 404
    )


def test_copy_db_constraint_and_cleanup(db_client, db_session, data, ml):
    source = generated(db_client, data)
    target = data.space()
    result = db_client.post(
        f"/api/v1/tests/{source['id']}/copy",
        headers=headers(data.owner),
        json={"space_id": str(target.id)},
    )
    identifier = uuid.UUID(result.json()["id"])
    with db_session.begin_nested():
        with pytest.raises(IntegrityError) as captured:
            with db_session.begin_nested():
                db_session.add(
                    Quiz(
                        space_id=target.id,
                        material_id=data.original.id,
                        source_test_id=uuid.UUID(source["id"]),
                        title="Duplicate",
                    )
                )
                db_session.flush()
        assert (
            captured.value.orig.diag.constraint_name
            == "test_space_id_source_test_id_key"
        )
    db_session.delete(target)
    db_session.flush()
    assert db_session.get(Quiz, uuid.UUID(source["id"])) is not None
    assert (
        db_session.scalar(select(Source.id).where(Source.test_id == identifier)) is None
    )
    assert db_session.scalar(select(Quiz.id).where(Quiz.id == identifier)) is None


@pytest.mark.parametrize(
    "answers,score", [("all", "100.00"), ("none", "0.00"), ("one", "20.00")]
)
def test_submit_and_saved_owner_only_result(
    db_client, db_session, data, ml, answers, score
):
    # The API response must stay identical after reloading from a non-UTC DB session.
    # Transaction-local setting is rolled back with the fixture.
    db_session.execute(select(func.set_config("TimeZone", "Etc/GMT-4", True)))
    test = generated(db_client, data)
    count = {"all": 5, "none": 0, "one": 1}[answers]
    submitted = [
        {"type": "single", "question_id": f"q{i}", "option_ids": ["a"]}
        for i in range(count)
    ]
    result = db_client.post(
        f"/api/v1/tests/{test['id']}/submit",
        headers=headers(data.owner),
        json={"answers": submitted},
    )
    assert result.status_code == 200, result.text
    assert result.json()["score"] == score
    assert result.json()["completed_at"].endswith("Z")
    assert result.json()["answers"] == submitted
    attempt = db_session.get(Attempt, uuid.UUID(result.json()["id"]))
    assert attempt.user_id == data.owner and attempt.answers == submitted
    assert attempt.completed_at.utcoffset().total_seconds() == 4 * 3600
    calls = len(ml.calls)
    url = f"/api/v1/test-attempts/{attempt.id}"
    assert db_client.get(url, headers=headers(data.owner)).json() == result.json()
    assert db_client.get(url, headers=headers(data.other)).status_code == 404
    assert len(ml.calls) == calls
    assert (
        db_client.get(
            f"/api/v1/test-attempts/{uuid.uuid4()}", headers=headers(data.owner)
        ).status_code
        == 404
    )


@pytest.mark.parametrize("types", [["multiple"], ["matching"]])
def test_partial_credit(db_client, data, ml, types):
    response = start(db_client, data, types=types)
    assert response.status_code == 200, response.text
    ready = response.json()
    answers = [
        {
            "type": types[0],
            "question_id": f"q{i}",
            **(
                {"option_ids": ["a"]}
                if types == ["multiple"]
                else {"pairs": [{"term_id": "t1", "definition_id": "d1"}]}
            ),
        }
        for i in range(5)
    ]
    response = db_client.post(
        f"/api/v1/tests/{ready['id']}/submit",
        headers=headers(data.owner),
        json={"answers": answers},
    )
    assert response.status_code == 200, response.text
    assert response.json()["score"] == "50.00"


@pytest.mark.parametrize(
    "body",
    [
        {"answers": [{"type": "single", "question_id": "unknown", "option_ids": []}]},
        {"answers": [{"type": "multiple", "question_id": "q0", "option_ids": ["a"]}]},
        {"answers": [{"type": "single", "question_id": "q0", "option_ids": ["evil"]}]},
        {
            "answers": [
                {"type": "single", "question_id": "q0", "option_ids": ["a", "b"]}
            ]
        },
        {"answers": [{"type": "single", "question_id": "q0", "option_ids": []}] * 2},
        {"answers": [], "score": 100},
        {"answers": [], "user_id": str(uuid.uuid4())},
        {"answers": [], "test": {}},
    ],
)
def test_reject_forged_answers_before_ml(db_client, db_session, data, ml, body):
    test = generated(db_client, data)
    count = len(ml.calls)
    result = db_client.post(
        f"/api/v1/tests/{test['id']}/submit", headers=headers(data.owner), json=body
    )
    assert result.status_code == 422
    assert len(ml.calls) == count
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(Attempt)
            .where(Attempt.test_id == uuid.UUID(test["id"]))
        )
        == 0
    )


def test_submit_not_accessible_and_invalid_review(db_client, db_session, data, ml):
    test = generated(db_client, data)
    url = f"/api/v1/tests/{test['id']}/submit"
    assert (
        db_client.post(
            url, headers=headers(data.other), json={"answers": []}
        ).status_code
        == 404
    )
    ml.review_mutation = lambda value: value.update(points=1000)
    result = db_client.post(url, headers=headers(data.owner), json={"answers": []})
    assert result.status_code == 502
    assert (
        db_session.scalar(
            select(func.count())
            .select_from(Attempt)
            .where(Attempt.test_id == uuid.UUID(test["id"]))
        )
        == 0
    )


def test_db_failure_is_not_duplicate_and_rolls_back(
    db_client, db_session, data, ml, monkeypatch
):
    test = generated(db_client, data)
    target = data.space()
    original_commit = db_session.commit

    def fail():
        raise SQLAlchemyError("secret-database-details")

    monkeypatch.setattr(db_session, "commit", fail)
    result = db_client.post(
        f"/api/v1/tests/{test['id']}/copy",
        headers=headers(data.owner),
        json={"space_id": str(target.id)},
    )
    assert result.status_code == 503 and "secret" not in result.text
    monkeypatch.setattr(db_session, "commit", original_commit)
    assert (
        db_session.scalar(
            select(func.count()).select_from(Quiz).where(Quiz.space_id == target.id)
        )
        == 0
    )


def test_deleted_source_keeps_copy_but_denies_reading(db_client, db_session, data, ml):
    source = generated(db_client, data)
    target = data.space()
    copied = db_client.post(
        f"/api/v1/tests/{source['id']}/copy",
        headers=headers(data.owner),
        json={"space_id": str(target.id)},
    ).json()
    db_session.delete(data.original)
    db_session.flush()
    assert (
        db_session.scalar(
            select(Source.material_id).where(Source.test_id == uuid.UUID(copied["id"]))
        )
        is None
    )
    assert (
        db_session.scalar(select(Quiz.id).where(Quiz.id == uuid.UUID(copied["id"])))
        is not None
    )
    assert (
        db_client.get(
            f"/api/v1/tests/{copied['id']}", headers=headers(data.owner)
        ).status_code
        == 404
    )
