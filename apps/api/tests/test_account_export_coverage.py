"""Guard: the account export covers every table that holds a user's data.

The export is the "get my data" path that goes with account deletion
(#280, #590), so it has to keep up as tables are added. This walks the ORM
metadata from ``users`` through every foreign key that points back at it,
directly or through a table that does, and fails when a table it reaches is
neither carried by the export nor left out with a reason. It reads the
metadata only, so it needs no database.
"""

from app.models.base import Base
from app.schemas.account import AccountExport

# each table reached from users -> the export fields that carry it
EXPORTED: dict[str, tuple[str, ...]] = {
    "users": ("account",),
    "books": ("books",),
    "book_monsters": ("books",),
    "book_spells": ("books",),
    "book_items": ("books",),
    "campaigns": ("campaigns",),
    "campaign_books": ("campaigns",),
    "campaign_members": ("campaigns", "campaign_memberships"),
    "campaign_invites": ("campaigns", "campaign_invites"),
}

# each table reached from users that the export leaves out -> why
NOT_EXPORTED: dict[str, str] = {
    "sessions": "short-lived sign-in credentials (token hashes)",
    "email_tokens": "short-lived email-link credentials (token hashes)",
}


def _tables_holding_user_data() -> set[str]:
    """Return ``users`` and every table that references it, at any depth."""
    reached = {"users"}
    frontier = ["users"]
    while frontier:
        parent = frontier.pop()
        for table in Base.metadata.tables.values():
            if table.name not in reached and any(
                fk.column.table.name == parent for fk in table.foreign_keys
            ):
                reached.add(table.name)
                frontier.append(table.name)
    return reached


def test_every_table_holding_user_data_is_exported_or_left_out() -> None:
    unaccounted = (
        _tables_holding_user_data() - EXPORTED.keys() - NOT_EXPORTED.keys()
    )
    assert not unaccounted, (
        f"{sorted(unaccounted)} hold a user's data: carry them in "
        "AccountExport, or add them to NOT_EXPORTED with the reason"
    )


def test_the_lists_name_only_tables_that_hold_user_data() -> None:
    # a table that stops referencing users comes off the lists, so they
    # never vouch for coverage that is not needed
    listed = EXPORTED.keys() | NOT_EXPORTED.keys()
    assert listed <= _tables_holding_user_data()


def test_exported_tables_point_at_real_export_fields() -> None:
    fields = {field for names in EXPORTED.values() for field in names}
    assert fields <= AccountExport.model_fields.keys()
