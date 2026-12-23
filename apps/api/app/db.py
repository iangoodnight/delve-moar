"""Database engine and session dependency management."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)


@dataclass
class SessionFactory:
    """The session factory ``init_db`` builds, which ``get_session`` uses.

    Attributes:
        current: The factory, or None until ``init_db`` runs.
    """

    current: async_sessionmaker[AsyncSession] | None = None


# the process's one factory, which init_db replaces
sessions = SessionFactory()


def init_db(
    database_url: str,
    *,
    pool_pre_ping: bool = True,
    pool_recycle_seconds: int = -1,
) -> None:
    """Initialize the async database engine and session factory.

    Must be called once at application startup before any request is handled.
    Subsequent calls overwrite the existing factory.

    The engine hides bound parameters (``hide_parameters``): a failed
    statement's error message would otherwise list the values bound to it,
    such as email addresses and password hashes, and that message reaches the
    logs and Sentry (#588).

    Args:
        database_url: The asyncpg-compatible database connection URL.
        pool_pre_ping: When True, check a pooled connection for liveness on
            checkout and transparently replace a dead one. Guards against
            connections closed server-side while idle (the Fly ``.flycast``
            proxy) or by a DB restart, which otherwise surface as asyncpg
            "connection is closed" (#303).
        pool_recycle_seconds: Maximum age of a pooled connection before it is
            retired, in seconds. ``-1`` (the default) disables recycling.

    Usage:
        init_db("postgresql+asyncpg://user:password@localhost/dbname")
    """
    engine = create_async_engine(
        database_url,
        echo=False,
        hide_parameters=True,
        pool_pre_ping=pool_pre_ping,
        pool_recycle=pool_recycle_seconds,
    )
    sessions.current = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """Provide an async database session for request handlers.

    This is intended to be used as a FastAPI dependency. It yields a session
    that is automatically closed after the request is processed.

    Yields:
        An active AsyncSession connected to the database.

    Raises:
        RuntimeError: If the database session factory has not been initialized.
    """
    factory = sessions.current
    if factory is None:
        msg = "DB not initialized -- call init_db() before handling requests"
        raise RuntimeError(msg)
    async with factory() as session:
        yield session


DbSession = Annotated[AsyncSession, Depends(get_session)]
