import uuid
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Test(Base):
    __tablename__ = "test"
    __table_args__ = (
        CheckConstraint(
            "payload IS NULL OR jsonb_typeof(payload) = 'object'",
            name="test_payload_object_check",
        ),
        CheckConstraint(
            "source_test_id IS NULL OR source_test_id <> id",
            name="test_source_not_self_check",
        ),
        UniqueConstraint(
            "space_id", "source_test_id", name="test_space_id_source_test_id_key"
        ),
        Index("test_space_created_idx", "space_id", text("created_at DESC"), "id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, server_default=text("gen_random_uuid()")
    )
    space_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("space.id", ondelete="CASCADE")
    )
    material_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("material.id", ondelete="SET NULL")
    )
    payload: Mapped[dict | None] = mapped_column(JSONB)
    source_test_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("test.id", ondelete="SET NULL")
    )
    title: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
