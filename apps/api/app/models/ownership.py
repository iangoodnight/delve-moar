"""What ties a catalog entry to the user who owns it (ADR 0019)."""

import sqlalchemy as sa


def owner_namespace_check(table: str) -> sa.CheckConstraint:
    """Build the constraint that keeps an entry's owner and namespace agreed.

    An entry has an owner exactly when its namespace is a user namespace, and
    then it is that owner's. So homebrew can never pass for SRD content, which
    anyone may read, nor sit in the namespace of a user who does not own it.

    Args:
        table: The catalog table the constraint is for.

    Returns:
        The check constraint, for the model's ``__table_args__``.
    """
    return sa.CheckConstraint(
        "CASE WHEN owner_id IS NULL THEN source_namespace NOT LIKE 'user:%' "
        "ELSE source_namespace = 'user:' || owner_id::text END",
        name=f"ck_{table}_owner_namespace",
    )
