"""Give catalog entries an owner -- where homebrew is stored (#178, ADR 0019).

Revision ID: 012
Revises: 011
Create Date: 2026-12-23

Homebrew lives in the catalog tables, under the "user:{user_id}" namespace
migration 003 planned for it. ``owner_id`` says whose it is; SRD entries have
no owner, so it is nullable with no backfill. Deleting a user deletes their
homebrew with them.

The check constraint keeps the two columns agreed: an entry has an owner
exactly when its namespace is that owner's.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "012"
down_revision: str | None = "011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLES = ("monsters", "spells", "items")


def upgrade() -> None:
    for table in _TABLES:
        op.add_column(
            table,
            sa.Column(
                "owner_id",
                sa.Uuid(native_uuid=True),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=True,
            ),
        )
        op.create_index(f"ix_{table}_owner_id", table, ["owner_id"])
        op.create_check_constraint(
            f"ck_{table}_owner_namespace",
            table,
            "CASE WHEN owner_id IS NULL "
            "THEN source_namespace NOT LIKE 'user:%' "
            "ELSE source_namespace = 'user:' || owner_id::text END",
        )


def downgrade() -> None:
    for table in reversed(_TABLES):
        op.drop_constraint(f"ck_{table}_owner_namespace", table)
        op.drop_index(f"ix_{table}_owner_id", table_name=table)
        op.drop_column(table, "owner_id")
