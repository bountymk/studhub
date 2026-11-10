import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, UniqueConstraint, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

SPACE_MATERIAL_UNIQUE = "space_material_space_id_material_id_key"


class SpaceMaterial(Base):
    __tablename__ = "space_material"
    __table_args__ = (UniqueConstraint("space_id", "material_id", name=SPACE_MATERIAL_UNIQUE),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()"))
    space_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("space.id", name="space_material_space_id_fkey", ondelete="CASCADE")
    )
    material_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("material.id", name="space_material_material_id_fkey", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
