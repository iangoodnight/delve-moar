"""Add users.preferred_edition -- the account's default SRD edition (#463).

Revision ID: 011
Revises: 010
Create Date: 2026-11-29

Stores which SRD edition ("2014" or "2024") the user chose to browse by
default, so the choice follows them across devices. Nullable with no
backfill: null means the user has not chosen, and clients then use the API
default (2014). A plain string, validated by the API, so a future edition
needs no migration.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "011"
down_revision: str | None = "010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("preferred_edition", sa.String(10), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("users", "preferred_edition")
