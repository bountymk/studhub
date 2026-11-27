from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import and_, or_, select

from app.core.material_access import accessible_material_query
from app.models import Material, Space, Test, TestMaterial
from app.schemas.test_contract import TestDocumentV2


def readable_test_sources(user, db):
    """SQL condition: every retained source link must resolve to a readable original."""
    accessible = accessible_material_query(user, db).with_only_columns(Material.id)
    has_sources = (
        select(TestMaterial.id).where(TestMaterial.test_id == Test.id).exists()
    )
    inaccessible = (
        select(TestMaterial.id)
        .where(
            TestMaterial.test_id == Test.id,
            or_(
                TestMaterial.material_id.is_(None),
                TestMaterial.material_id.not_in(accessible),
            ),
        )
        .exists()
    )
    return and_(has_sources, ~inaccessible)


def readable_tests(user, db):
    return (
        select(Test)
        .join(Space, Space.id == Test.space_id)
        .where(
            or_(Space.user_id == user.id, Space.is_public.is_(True)),
            readable_test_sources(user, db),
        )
    )


def load_test(test_id, user, db):
    row = db.scalar(readable_tests(user, db).where(Test.id == test_id))
    if row is None:
        raise HTTPException(status_code=404, detail="Тест не найден")
    if row.payload is None:
        raise HTTPException(status_code=409, detail="У теста нет сохранённых вопросов")
    try:
        payload = TestDocumentV2.model_validate(row.payload)
        sources = set(
            db.scalars(
                select(TestMaterial.material_id).where(TestMaterial.test_id == row.id)
            )
        )
        expected = set(payload.metadata.material_ids or [payload.metadata.material_id])
        if row.id != payload.id or expected != sources:
            raise ValueError("Invalid stored test")
    except (ValidationError, ValueError):
        raise HTTPException(
            status_code=503, detail="Не удалось прочитать сохранённый тест"
        ) from None
    return row, payload
