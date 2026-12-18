import uuid

from fastapi import HTTPException
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.security import CurrentUser
from app.models import Material, Space, SpaceMaterial


def _saved_by(user: CurrentUser):
    return (
        select(SpaceMaterial.id)
        .join(Space, Space.id == SpaceMaterial.space_id)
        .where(SpaceMaterial.material_id == Material.id, Space.user_id == user.id)
        .correlate(Material)
        .exists()
    )


def can_read_material(material: Material, user: CurrentUser, db: Session) -> bool:
    if material.space_id is not None:
        return material.user_id == user.id or material.is_public
    # Removal by the author preserves access only through one's own saved link.
    return bool(db.scalar(select(_saved_by(user)).select_from(Material).where(Material.id == material.id)))


def can_reuse_material(material: Material, user: CurrentUser, db: Session) -> bool:
    # An author may save their retained original again without reactivating it.
    # Reading an archive still requires one's own saved link.
    return (
        material.space_id is None and material.user_id == user.id
    ) or can_read_material(material, user, db)


def accessible_material_query(user: CurrentUser, db: Session, space_id: uuid.UUID | None = None):
    query = (
        select(Material)
        .where(or_(
            and_(Material.space_id.is_not(None), or_(Material.user_id == user.id, Material.is_public.is_(True))),
            and_(Material.space_id.is_(None), _saved_by(user)),
        ))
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
