"""Base schema class shared by all API response models."""

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


def reject_null[T](value: T | None) -> T:
    """Reject an explicit ``null`` for a field a merge patch may not remove.

    In a JSON Merge Patch, ``null`` removes a member (RFC 7396). A required
    field cannot be removed, so a PATCH model types it as optional but not
    nullable: ``str | SkipJsonSchema[None] = None`` keeps ``null`` out of
    the schema, and this validator turns an explicit ``null`` into a 422.
    Attach it as a ``BeforeValidator``: it then runs only on values the
    client sent, and before length constraints, which cannot take ``None``.

    Args:
        value: The submitted value.

    Returns:
        The value, unchanged.

    Raises:
        ValueError: If the value is ``None``.
    """
    if value is None:
        msg = (
            "cannot be null: the field is required; leave it out of the "
            "patch to keep its current value"
        )
        raise ValueError(msg)
    return value


class AppSchema(BaseModel):
    """Base config for all schemas in the app.

    Ensure JSON responses are camelCase and allow population by field name
    (snake_case) for ease of use in Python code. Also allow population from
    attributes to support ORM models.
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )
