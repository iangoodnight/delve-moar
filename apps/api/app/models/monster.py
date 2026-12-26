"""Monster ORM model."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base
from app.models.ownership import owner_namespace_check


class Monster(Base):
    """A creature entry — SRD monsters or user homebrew.

    Filterable fields (monster_type, challenge_rating) are promoted to
    dedicated columns. The full source payload is preserved in ``content``
    for passthrough to API consumers without lossy transformation.

    ``slug`` uniqueness is composite with ``source_namespace``, enforced
    at the DB level. Known namespace values: ``"srd-5.1"``, ``"srd-5.2"``,
    ``"user:{user_id}"``. The last is homebrew, and ``owner_id`` is that
    user; SRD entries have no owner (ADR 0019).
    """

    __tablename__ = "monsters"
    __table_args__ = (
        sa.UniqueConstraint(
            "slug", "source_namespace", name="uq_monsters_slug_namespace"
        ),
        owner_namespace_check("monsters"),
        sa.Index(
            "ix_monsters_content_gin",
            "content",
            postgresql_using="gin",
            postgresql_ops={"content": "jsonb_path_ops"},
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        sa.Uuid(native_uuid=True),
        primary_key=True,
        server_default=sa.text("gen_random_uuid()"),
    )
    slug: Mapped[str] = mapped_column(sa.String(255))
    source_namespace: Mapped[str] = mapped_column(sa.String(50))
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        sa.Uuid(native_uuid=True),
        sa.ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )
    name: Mapped[str] = mapped_column(sa.String(255))
    monster_type: Mapped[str | None] = mapped_column(sa.String(100), index=True)
    # Stored as NUMERIC: "1/4" → 0.250, "1/2" → 0.500, "30" → 30.000
    # Display formatting (0.25 → "1/4") is handled at the API layer.
    challenge_rating: Mapped[Decimal | None] = mapped_column(
        sa.Numeric(6, 3), index=True
    )
    content: Mapped[dict[str, Any]] = mapped_column(JSONB)
    content_source: Mapped[dict[str, Any]] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(
        sa.TIMESTAMP(timezone=True),
        server_default=sa.text("NOW()"),
    )
    updated_at: Mapped[datetime] = mapped_column(
        sa.TIMESTAMP(timezone=True),
        server_default=sa.text("NOW()"),
    )
