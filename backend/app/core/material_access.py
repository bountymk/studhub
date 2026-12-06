import uuid

from fastapi import HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.security import CurrentUser
from app.models import Material, Space, SpaceMaterial


def can_read_material(material: Material, user: CurrentUser) -> bool:
    return material.user_id == user.id or material.is_public


def accessible_material_query(user: CurrentUser, db: Session, space_id: uuid.UUID | None = None):
    query = (
        select(Material)
        .join(Space, Space.id == Material.space_id)
        .where(or_(Material.user_id == user.id, Material.is_public.is_(True)))
    )
    if space_id is not None:
        space = db.get(Space, space_id)
        if space is None or (space.user_id != user.id and not space.is_public):
            raise HTTPException(status_code=404, detail="Пространство не найдено")
        added_to_space = (
            select(SpaceMaterial.id)
            .where(SpaceMaterial.space_id == space_id, SpaceMaterial.material_id == Material.id)
            .exists()
        )
        query = query.where(or_(Material.space_id == space_id, added_to_space))
    return query
