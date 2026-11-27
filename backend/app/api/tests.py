import logging
import uuid
from copy import deepcopy
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal
from hashlib import sha256

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.spaces import _get_own_space
from app.core import test_ml
from app.core.database import get_db
from app.core.material_access import accessible_material_query
from app.core.security import CurrentUser, get_current_user
from app.core.test_access import load_test
from app.models import Material, Test, TestAttempt, TestMaterial
from app.schemas.test import (
    TestAttemptRead,
    TestCopy,
    TestGenerate,
    TestRead,
    TestSubmit,
    learner_test,
)
from app.schemas.test_contract import ReviewResult

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["tests"])
ERRORS = {
    401: {"description": "Требуется авторизация"},
    404: {"description": "Объект не найден или недоступен"},
    409: {"description": "Тест уже скопирован или источники изменились"},
    422: {"description": "Некорректные параметры или ответы"},
    502: {"description": "Некорректный ответ ML"},
    503: {"description": "БД, хранилище или ML недоступны"},
    504: {"description": "Истекло время ожидания ML"},
}


def _db_failure(db, exc):
    db.rollback()
    logger.error("Ошибка API тестов: %s", type(exc).__name__)
    return HTTPException(
        status_code=503, detail="Не удалось выполнить операцию с тестом"
    )


def _selected_materials(space_id, ids, user, db):
    materials = list(
        db.scalars(
            accessible_material_query(user, db, space_id)
            .where(Material.id.in_(ids))
            .order_by(Material.id)
        )
    )
    if {row.id for row in materials} != set(ids):
        raise HTTPException(status_code=404, detail="Материалы не найдены")
    return materials


def _validate_answers(payload, submission):
    questions = {q.id: q for q in payload.questions}
    for answer in submission.answers:
        question = questions.get(answer.question_id)
        if question is None or question.type != answer.type:
            raise HTTPException(
                status_code=422, detail="Неизвестный вопрос или неверный тип ответа"
            )
        if question.type == "matching":
            terms, definitions = (
                {i.id for i in question.terms},
                {i.id for i in question.definitions},
            )
            if any(
                pair.term_id not in terms or pair.definition_id not in definitions
                for pair in answer.pairs
            ):
                raise HTTPException(
                    status_code=422, detail="Неизвестный элемент сопоставления"
                )
        elif set(answer.option_ids) - {o.id for o in question.options}:
            raise HTTPException(status_code=422, detail="Неизвестный вариант ответа")


@router.post(
    "/spaces/{space_id}/tests/generate",
    response_model=TestRead,
    summary="Создать и сохранить тест в своём пространстве",
    responses=ERRORS,
    description="Выбранные материалы должны быть доступны и находиться в пространстве напрямую или через привязку. "
    "Синхронный вызов ML без очереди; ответ содержит сохранённый тест без ключей ответов.",
)
def generate_test(
    space_id: uuid.UUID,
    options: TestGenerate,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        _get_own_space(space_id, user, db)
        lock_key = int.from_bytes(
            sha256(b"space-test-generation:" + space_id.bytes).digest()[:8],
            "big",
            signed=True,
        )
        if not db.scalar(select(func.pg_try_advisory_xact_lock(lock_key))):
            raise HTTPException(
                status_code=409, detail="Генерация теста этого пространства уже идёт"
            )
        materials = _selected_materials(space_id, options.material_ids, user, db)
        identifier = uuid.uuid4()
        with test_ml.prepare_uploads(materials) as uploads:
            hashes = {item.material_id: item.sha256 for item in uploads}
            payload = test_ml.generate_test(identifier, uploads, options)
        # Do not save a result if a source was removed, hidden or changed during ML generation.
        _get_own_space(space_id, user, db)
        materials = _selected_materials(space_id, options.material_ids, user, db)
        with test_ml.prepare_uploads(materials) as uploads:
            if {item.material_id: item.sha256 for item in uploads} != hashes:
                raise HTTPException(
                    status_code=409, detail="Материалы изменились во время генерации"
                )
        row = Test(
            id=identifier,
            space_id=space_id,
            material_id=options.material_ids[0]
            if len(options.material_ids) == 1
            else None,
            title=payload.metadata.title,
            payload=payload.model_dump(mode="json"),
        )
        db.add(row)
        db.flush()
        db.add_all(
            [
                TestMaterial(test_id=row.id, material_id=value)
                for value in options.material_ids
            ]
        )
        db.flush()
        result = learner_test(row, payload)
        db.commit()
        return result
    except SQLAlchemyError as exc:
        raise _db_failure(db, exc) from None
    except HTTPException:
        db.rollback()
        raise


@router.get(
    "/tests/{test_id}",
    response_model=TestRead,
    responses=ERRORS,
    summary="Получить доступный тест без ключа ответов",
)
def get_test(
    test_id: uuid.UUID,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        row, payload = load_test(test_id, user, db)
        return learner_test(row, payload)
    except SQLAlchemyError as exc:
        raise _db_failure(db, exc) from None


@router.post(
    "/tests/{test_id}/copy",
    status_code=201,
    response_model=TestRead,
    responses=ERRORS,
    summary="Скопировать доступный тест в своё пространство",
)
def copy_test(
    test_id: uuid.UUID,
    options: TestCopy,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        _get_own_space(options.space_id, user, db)
        source, payload = load_test(test_id, user, db)
        if source.space_id == options.space_id:
            raise HTTPException(
                status_code=409, detail="Тест уже находится в этом пространстве"
            )
        if db.scalar(
            select(Test.id).where(
                Test.space_id == options.space_id, Test.source_test_id == test_id
            )
        ):
            raise HTTPException(
                status_code=409, detail="Тест уже скопирован в это пространство"
            )
        identifier = uuid.uuid4()
        copied = payload.model_copy(deep=True, update={"id": identifier})
        row = Test(
            id=identifier,
            space_id=options.space_id,
            material_id=source.material_id,
            title=source.title,
            source_test_id=test_id,
            payload=deepcopy(copied.model_dump(mode="json")),
        )
        db.add(row)
        db.flush()
        db.add_all(
            [
                TestMaterial(test_id=row.id, material_id=value)
                for value in copied.metadata.material_ids
                or [copied.metadata.material_id]
            ]
        )
        db.flush()
        result = learner_test(row, copied)
        db.commit()
        return result
    except IntegrityError as exc:
        db.rollback()
        code = getattr(exc.orig, "sqlstate", None) or getattr(exc.orig, "pgcode", None)
        constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
        if code == "23505" and constraint == "test_space_id_source_test_id_key":
            raise HTTPException(
                status_code=409, detail="Тест уже скопирован в это пространство"
            ) from None
        raise _db_failure(db, exc) from None
    except SQLAlchemyError as exc:
        raise _db_failure(db, exc) from None
    except HTTPException:
        db.rollback()
        raise


def _attempt_read(row):
    try:
        result = ReviewResult.model_validate(row.result)
        if result.test_id != row.test_id:
            raise ValueError("Mismatched saved result")
        return TestAttemptRead(
            id=row.id,
            test_id=row.test_id,
            score=row.score,
            completed_at=row.completed_at.astimezone(timezone.utc),
            answers=row.answers or [],
            result=result,
        )
    except (ValidationError, ValueError):
        raise HTTPException(
            status_code=503, detail="Не удалось прочитать результат теста"
        ) from None


@router.post(
    "/tests/{test_id}/submit",
    response_model=TestAttemptRead,
    responses=ERRORS,
    summary="Проверить ответы и сохранить результат прохождения",
)
def submit_test(
    test_id: uuid.UUID,
    submission: TestSubmit,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        _, payload = load_test(test_id, user, db)
        _validate_answers(payload, submission)
        result = test_ml.review_test(payload, submission.answers)
        load_test(test_id, user, db)
        attempt = TestAttempt(
            id=uuid.uuid4(),
            test_id=test_id,
            user_id=user.id,
            score=(Decimal(str(result.fraction)) * 100).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            ),
            completed_at=datetime.now(timezone.utc),
            answers=[a.model_dump(mode="json") for a in submission.answers],
            result=result.model_dump(mode="json"),
        )
        db.add(attempt)
        db.flush()
        response_data = _attempt_read(attempt)
        db.commit()
        return response_data
    except SQLAlchemyError as exc:
        raise _db_failure(db, exc) from None
    except HTTPException:
        db.rollback()
        raise


@router.get(
    "/test-attempts/{attempt_id}",
    response_model=TestAttemptRead,
    responses=ERRORS,
    summary="Получить собственный сохранённый результат",
)
def get_test_attempt(
    attempt_id: uuid.UUID,
    response: Response,
    user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    response.headers["Cache-Control"] = "no-store"
    try:
        attempt = db.scalar(
            select(TestAttempt).where(
                TestAttempt.id == attempt_id, TestAttempt.user_id == user.id
            )
        )
        if attempt is None or attempt.result is None:
            raise HTTPException(status_code=404, detail="Результат не найден")
        load_test(attempt.test_id, user, db)
        return _attempt_read(attempt)
    except SQLAlchemyError as exc:
        raise _db_failure(db, exc) from None
