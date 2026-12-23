"""Conditional writes: ``If-Match`` and ``If-None-Match`` (ADR 0017).

A write that receives a precondition evaluates it against the
representation a GET would send right now, and does not act when it is
false: that is a 412 (RFC 9110 13.1.1, 13.1.2). Routes evaluate after the
usual session, CSRF, 404, and 403 checks, so a request that fails those
gets that failure instead (13.2.1). The row is locked before the check, so
nothing changes between the check and the write.

Preconditions stay optional. A write without one behaves as before, and
there is no 428 (RFC 6585 3), since requiring them would break every
existing client.
"""

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, Header, Request, Response, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.caching import entity_tag, if_none_match_holds
from app.exceptions import AppError
from app.schemas.errors import ErrorResponse

_IF_MATCH = (
    "Act only if the resource's current ETag is one of these (strong "
    "comparison), or if it exists, for `*`. Otherwise the answer is a 412."
)
_IF_NONE_MATCH = (
    "Act only if the resource's current ETag is none of these (weak "
    "comparison), or if it does not exist, for `*`. Otherwise the answer is "
    "a 412."
)


def representation_tag(representation: BaseModel) -> str:
    """Return the ``ETag`` a GET serving this representation carries.

    FastAPI serializes a response model with Pydantic's JSON serializer, by
    alias, and the validator middleware hashes those bytes. Serializing the
    same way here gives the same tag.

    Args:
        representation: The response model a GET of the resource returns.

    Returns:
        The quoted strong entity tag.
    """
    return entity_tag(representation.model_dump_json(by_alias=True).encode())


def if_match_holds(field_value: str, current: str) -> bool:
    """Evaluate ``If-Match`` against the current entity tag.

    ``*`` holds whenever the resource exists, which it does by the time a
    route evaluates this. Listed tags use the strong comparison, so a weak
    tag never matches (RFC 9110 13.1.1, 8.8.3.2).

    Args:
        field_value: The ``If-Match`` value, repeated lines joined by commas.
        current: The current representation's strong entity tag.

    Returns:
        True when the condition holds (go ahead with the write).
    """
    if field_value.strip() == "*":
        return True
    return any(tag.strip() == current for tag in field_value.split(","))


def set_updated_validators(
    request: Request, response: Response, representation: BaseModel
) -> None:
    """Send a PATCH's ``ETag`` and ``Content-Location`` with its 200.

    ``Content-Location`` naming the target says the body is the target's
    current representation (RFC 9110 8.7), so the ``ETag`` is the one a GET
    now returns and the client can send it with its next write.

    Args:
        request: The PATCH request.
        response: The response FastAPI sends.
        representation: The updated representation being returned.
    """
    response.headers["ETag"] = representation_tag(representation)
    response.headers["Content-Location"] = request.url.path


def _precondition_failed(field: str, developer_message: str) -> AppError:
    return AppError(
        status=status.HTTP_412_PRECONDITION_FAILED,
        developer_message=f"{field}: {developer_message}",
        user_message=(
            "This was changed since you loaded it. Reload it and try again."
        ),
        error_code="PRECONDITION_FAILED",
    )


@dataclass(frozen=True)
class Preconditions:
    """The ``If-Match`` and ``If-None-Match`` a write request carried."""

    if_match: str | None = None
    if_none_match: str | None = None

    def __bool__(self) -> bool:
        """Return True when the request sent either field."""
        return self.if_match is not None or self.if_none_match is not None

    def evaluate(self, current: str) -> None:
        """Raise a 412 when either condition is false, in 13.2.2's order.

        Args:
            current: The current representation's strong entity tag.

        Raises:
            AppError: 412 ``PRECONDITION_FAILED``.
        """
        if self.if_match is not None and not if_match_holds(
            self.if_match, current
        ):
            msg = "If-Match"
            raise _precondition_failed(
                msg, "no listed tag matches the current representation."
            )
        if self.if_none_match is not None and not if_none_match_holds(
            self.if_none_match, current
        ):
            msg = "If-None-Match"
            raise _precondition_failed(
                msg,
                "the resource exists, or a listed tag matches it.",
            )

    async def check(
        self,
        db: AsyncSession,
        row: object,
        current: Callable[[], Awaitable[BaseModel]],
    ) -> None:
        """Lock ``row`` and evaluate the preconditions against it.

        Does nothing when the request sent none, so a plain write takes no
        extra lock or query.

        Args:
            db: The request's session.
            row: The ORM object the write changes, already authorized.
            current: Builds the representation a GET would return now.

        Raises:
            AppError: 412 ``PRECONDITION_FAILED``.
        """
        if not self:
            return
        await db.refresh(row, with_for_update=True)
        self.evaluate(representation_tag(await current()))


def _joined(request: Request, name: str) -> str:
    # repeated field lines form one comma-separated list (RFC 9110 5.3)
    return ", ".join(request.headers.getlist(name))


async def _preconditions(
    request: Request,
    if_match: Annotated[
        str | None, Header(alias="If-Match", description=_IF_MATCH)
    ] = None,
    if_none_match: Annotated[
        str | None, Header(alias="If-None-Match", description=_IF_NONE_MATCH)
    ] = None,
) -> Preconditions:
    # the header params document the fields; FastAPI passes only the first
    # line of each, so read them back whole
    return Preconditions(
        if_match=None if if_match is None else _joined(request, "if-match"),
        if_none_match=(
            None if if_none_match is None else _joined(request, "if-none-match")
        ),
    )


WritePreconditions = Annotated[Preconditions, Depends(_preconditions)]


@dataclass(frozen=True)
class ConditionalWrite:
    """An update's preconditions, and the exchange it answers on.

    An update route takes it as one dependency: it checks the preconditions
    before the write and sends the new validators after it.

    Attributes:
        preconditions: The ``If-Match`` and ``If-None-Match`` the request sent.
        request: The update request.
        response: The response that carries the new ``ETag``.
    """

    preconditions: WritePreconditions
    request: Request
    response: Response

    def send_validators(self, representation: BaseModel) -> None:
        """Send the updated representation's ``ETag`` and ``Content-Location``.

        Args:
            representation: The updated representation being returned.
        """
        set_updated_validators(self.request, self.response, representation)


# OpenAPI docs for the 412 every conditional write can answer.
PRECONDITION_FAILED_RESPONSE: dict[int | str, dict[str, Any]] = {
    status.HTTP_412_PRECONDITION_FAILED: {
        "model": ErrorResponse,
        "description": "An If-Match or If-None-Match condition was false",
    },
}

# OpenAPI docs for the validators on a PATCH's 200.
PATCHED_RESPONSE: dict[int | str, dict[str, Any]] = {
    status.HTTP_200_OK: {
        "headers": {
            "ETag": {
                "description": (
                    "The updated representation's entity tag, the same one a "
                    "GET now returns."
                ),
                "schema": {"type": "string"},
            },
            "Content-Location": {
                "description": (
                    "The target's own path: the body is its updated "
                    "representation."
                ),
                "schema": {"type": "string"},
            },
        },
    },
}
