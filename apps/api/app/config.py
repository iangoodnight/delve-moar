"""Application settings loaded from environment variables and .env file."""

import re
import tomllib
from pathlib import Path
from typing import Annotated
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

from pydantic import AfterValidator, BeforeValidator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# Resolve paths relative to this file so settings work regardless of the
# current working directory (seed scripts, test runners, container, etc.).
_API_ROOT = Path(__file__).parent.parent  # apps/api/
_PROJECT_ROOT = _API_ROOT.parent.parent  # repo root

# Search order: project-root .env first, then an api-local override if present.
# pydantic-settings applies files left-to-right; later values win, so the
# api-local file can override individual keys without replacing the whole file.
_ENV_FILES = [_PROJECT_ROOT / ".env", _API_ROOT / ".env"]


def _read_version() -> str:
    """Read version from pyproject.toml when present, fall back to 'dev'.

    This is only the fallback. The deploy workflows bake the release version
    into the image as ``VERSION`` (a build argument read from the repo
    ``VERSION`` file, #516), and docker-compose sets it for the local stack;
    pydantic-settings prefers the env var over this default. pyproject.toml's
    own version is not bumped on release, so a bare ``uv run`` reports it.
    """
    pyproject = _API_ROOT / "pyproject.toml"
    if pyproject.is_file():
        with pyproject.open("rb") as fh:
            return str(tomllib.load(fh)["project"]["version"])
    return "dev"


def _version_or_default(value: str) -> str:
    """Fall back to the pyproject version when ``VERSION`` is set but blank.

    The Dockerfile declares ``ENV VERSION=${VERSION}`` from a build argument,
    so an image built without ``--build-arg VERSION`` (compose, ``task
    build:api``) carries an empty string rather than an unset variable.
    Treat that the same as unset instead of reporting an empty version.

    Args:
        value: The raw ``VERSION`` value, or the default when unset.

    Returns:
        The trimmed value, or the pyproject version when it is blank.

    Examples:
        >>> _version_or_default("0.1.5")
        '0.1.5'
        >>> _version_or_default("  ") == _read_version()
        True
    """
    return value.strip() or _read_version()


def _blank_to_none(value: str | None) -> str | None:
    """Treat a blank optional setting as unset.

    Like ``VERSION``, ``GIT_SHA`` comes from a build argument that is empty
    when the build does not pass it, so an empty string means "unknown".

    Args:
        value: The raw env value, or ``None`` when unset.

    Returns:
        The trimmed value, or ``None`` when it is missing or blank.

    Examples:
        >>> _blank_to_none("abc123")
        'abc123'
        >>> _blank_to_none("") is None
        True
        >>> _blank_to_none(None) is None
        True
    """
    if value is None:
        return None
    return value.strip() or None


def _coerce_database_url(value: str) -> str:
    """Rewrite fly postgres attach URLs to the asyncpg dialect.

    ``fly postgres attach`` sets DATABASE_URL as ``postgres://...?sslmode=disable``.
    SQLAlchemy + asyncpg requires ``postgresql+asyncpg://...``. asyncpg also
    spells the SSL parameter ``ssl`` rather than ``sslmode``, so rename the
    query key. Without this, stripping sslmode lets asyncpg default to SSL
    negotiation, which fails on Fly's internal `.flycast` network.
    """
    if value.startswith("postgres://"):
        value = "postgresql+asyncpg://" + value[len("postgres://") :]
    parsed = urlparse(value)
    if "sslmode" in parsed.query:
        params = {k: v[0] for k, v in parse_qs(parsed.query).items()}
        params["ssl"] = params.pop("sslmode")
        value = urlunparse(parsed._replace(query=urlencode(params)))
    return value


def _parse_csv_list(value: str | list[str]) -> list[str]:
    """Coerce a CSV env-var value into a list of trimmed, non-empty strings.

    Pydantic-settings reads env vars as strings, but some settings are more
    ergonomic as lists. Lists require JSON syntax by default, which is awkward
    in shells. Accepting CSV makes
    ``CORS_ALLOWED_ORIGINS="http://a.com, http://b.com"``
    just work. When the default (already a list flows through), return it
    unchanged.

    Args:
        value: A string from an environment variable, or a default list.

    Returns:
        A list of strings, split and trimmed if the input was a string.

    Examples:
        >>> _parse_csv_list("a, b, c")
        ['a', 'b', 'c']
        >>> _parse_csv_list("  a  ,  b  ,  c  ")
        ['a', 'b', 'c']
        >>> _parse_csv_list("a,b,,c,")
        ['a', 'b', 'c']
        >>> _parse_csv_list(["a", "b", "c"])
        ['a', 'b', 'c']
    """
    if isinstance(value, list):
        return value
    return [item.strip() for item in value.split(",") if item.strip()]


def _reject_wildcard_origin(origins: list[str]) -> list[str]:
    """Reject a wildcard CORS origin.

    The API sends credentials (the session and CSRF cookies), so a ``"*"``
    origin is both invalid per the CORS spec and unsafe: the middleware would
    reflect *any* requesting origin, defeating cross-site protection. Fail
    fast at startup rather than shipping a silently permissive config.

    Self-hosters set ``CORS_ALLOWED_ORIGINS`` to their exact web origin(s).

    Args:
        origins: The parsed list of allowed origins.

    Returns:
        The same list, unchanged, when it contains no wildcard.

    Raises:
        ValueError: If ``"*"`` appears among the origins.
    """
    if "*" in origins:
        msg = (
            'CORS_ALLOWED_ORIGINS cannot be "*": the API sends credentials '
            "(session + CSRF cookies), so origins must be listed explicitly "
            "(e.g. https://app.example.com)."
        )
        raise ValueError(msg)
    return origins


# Origins no deployment's pattern should match. A pattern that matches one of
# them would trust far more hosts than the ones it was written for.
_UNRELATED_ORIGINS = (
    "https://example.com",
    "https://evil.example",
    "https://localhost",
    "http://localhost:5173",
    "null",
)


def _check_origin_pattern(pattern: str | None) -> str | None:
    """Validate the CORS origin pattern, which trusts every origin it matches.

    The API sends credentials, so a loose pattern is as unsafe as ``"*"``.
    The pattern must be anchored at both ends and name an ``https`` origin
    (``^https://...$``), compile, and match none of a few unrelated origins,
    so a typo such as an unescaped ``.*`` fails at startup.

    Args:
        pattern: The configured pattern, or ``None`` when unset.

    Returns:
        The pattern unchanged, or ``None``.

    Raises:
        ValueError: If the pattern is unanchored, not ``https``, does not
            compile, or matches an unrelated origin.
    """
    if pattern is None:
        return None
    if not (pattern.startswith("^https://") and pattern.endswith("$")):
        msg = (
            "CORS_ALLOWED_ORIGIN_REGEX must match a whole https origin: "
            "start it with ^https:// and end it with $"
        )
        raise ValueError(msg)
    try:
        compiled = re.compile(pattern)
    except re.error as error:
        msg = f"CORS_ALLOWED_ORIGIN_REGEX does not compile: {error}"
        raise ValueError(msg) from error
    matched = [o for o in _UNRELATED_ORIGINS if compiled.fullmatch(o)]
    if matched:
        msg = (
            "CORS_ALLOWED_ORIGIN_REGEX also matches unrelated origins "
            f"({', '.join(matched)}); narrow it to the hosts it is for"
        )
        raise ValueError(msg)
    return pattern


class Settings(BaseSettings):
    """API configuration -- values are read from environment or .env file."""

    model_config = SettingsConfigDict(
        env_file=_ENV_FILES,
        env_file_encoding="utf-8",
        case_sensitive=False,
        # Root .env is shared with postgres/web — ignore unknown keys.
        extra="ignore",
    )

    cors_allowed_origins: Annotated[
        list[str],
        NoDecode,
        BeforeValidator(_parse_csv_list),
        AfterValidator(_reject_wildcard_origin),
    ] = ["http://localhost:5173"]
    # Origins made per deployment, which no list can name ahead of time, such
    # as staging's pull request previews (pr-<number>.staging.delvemoar.com).
    # Unset everywhere else.
    cors_allowed_origin_regex: Annotated[
        str | None,
        BeforeValidator(_blank_to_none),
        AfterValidator(_check_origin_pattern),
    ] = None
    database_url: Annotated[str, AfterValidator(_coerce_database_url)] = (
        "postgresql+asyncpg://UNSET:UNSET@localhost:5432/UNSET"
    )
    env: str = "development"
    # Release identity of the running build (#516). Both come from build
    # arguments in the deploy workflows, so /health, the OpenAPI document,
    # and the Sentry release name the deployed version; git_sha is the full
    # commit the image was built from (matches the Fly image tag).
    version: Annotated[str, BeforeValidator(_version_or_default)] = (
        _read_version()
    )
    git_sha: Annotated[str | None, BeforeValidator(_blank_to_none)] = None
    public_url: str = "http://localhost:8000"

    # Database connection pool. On Fly the API reaches Postgres over the
    # `.flycast` proxy (which drops idle connections) and the DB machine
    # restarts for platform maintenance, so a pooled connection can be dead
    # when checked back out -- surfacing as asyncpg "connection is closed".
    # pool_pre_ping runs a cheap liveness check on checkout and transparently
    # reconnects; keep it on. pool_recycle caps a connection's age as a
    # secondary guard (seconds; <= 0 disables). See app/db.py.
    db_pool_pre_ping: bool = True
    db_pool_recycle_seconds: int = 1800  # 30 minutes

    # Auth -- argon2id password-hashing parameters. Defaults are the OWASP
    # minimums; tune upward as hardware allows. They live in config so they
    # can change without a code edit, and check_needs_rehash() upgrades
    # stored hashes on the next login when these change.
    argon2_time_cost: int = 2
    argon2_memory_cost: int = 19456  # KiB (19 MiB)
    argon2_parallelism: int = 1

    # Sessions -- opaque token in an HttpOnly cookie; sliding expiry.
    session_ttl_seconds: int = 1_209_600  # 14 days
    session_cookie_name: str = "dm_session"
    csrf_cookie_name: str = "dm_csrf"
    # None -> derive from env via cookie_secure: Secure everywhere except
    # local development (plain-HTTP, where Secure cookies are never sent).
    session_cookie_secure: bool | None = None
    # Cookie Domain attribute. Leave empty for host-only cookies (local dev,
    # where web and API share localhost). In production set to the shared
    # parent (e.g. ".delvemoar.com") so the web origin can read the CSRF
    # cookie set by the API subdomain.
    session_cookie_domain: str | None = None

    # Rate limiting -- brute-force and abuse protection on auth endpoints,
    # part of the ADR 0010 threat model. Limits use the ``limits`` library
    # notation (e.g. "10/minute" or "5/hour;100/day") and are keyed by client
    # IP. Storage defaults to in-process memory, which is correct for the
    # single-process deploy; point it at "async+redis://..." to share counters
    # across machines if the app ever scales horizontally.
    rate_limit_enabled: bool = True
    rate_limit_storage_uri: str = "async+memory://"
    rate_limit_login: str = "10/minute"
    rate_limit_signup: str = "5/hour"
    # Email-sending endpoints are an abuse vector (mail-bombing a victim's
    # inbox), so the reset-request and resend-verification routes carry their
    # own IP-keyed limits. The token-consuming routes are not limited: the
    # tokens are 256-bit and unbruteforceable.
    rate_limit_password_reset: str = "5/hour"  # noqa: S105 (rate, not a secret)
    rate_limit_resend_verification: str = "5/hour"
    rate_limit_email_change: str = "5/hour"
    # Creating a campaign invite resolves a public handle to an account, so an
    # IP-keyed cap blunts handle enumeration and invite-spam. Generous: real
    # DMs invite a table of players, not hundreds.
    rate_limit_campaign_invite: str = "30/hour"

    # Email / mailer (#171). Verification and password-reset links are sent
    # through a provider-agnostic seam. ``mailer_transport`` selects the
    # backend: "console" logs the message (zero-config for local dev, CI, and
    # self-hosters) while "smtp" delivers via any SMTP server (Mailpit
    # locally, or a provider's SMTP endpoint in production). Links point at
    # the web app, whose routes are built in #174.
    frontend_base_url: str = "http://localhost:5173"
    mailer_transport: str = "console"
    mailer_from: str = "DelveMoar <no-reply@delvemoar.com>"
    smtp_host: str = "localhost"
    smtp_port: int = 1025
    smtp_username: str = ""
    smtp_password: str = ""
    # Implicit TLS (port 465). STARTTLS (port 587) upgrades a plaintext
    # connection instead; set at most one. Both off suits a local Mailpit.
    smtp_use_tls: bool = False
    smtp_start_tls: bool = False
    # Single-use token lifetimes. Verification is generous; reset is short
    # since it grants a password change.
    email_verification_ttl_seconds: int = 86_400  # 24 hours
    password_reset_ttl_seconds: int = 3_600  # 1 hour
    # Change-email confirmation link; short since confirming it swaps the
    # account's login identity (#175).
    email_change_ttl_seconds: int = 3_600  # 1 hour
    # How long a pending campaign invite stays actionable (#176). Longer than
    # a reset link -- a player may not sign in for days -- but not forever, so
    # a stale invite eventually lapses instead of lingering as read access
    # waiting to be accepted.
    campaign_invite_ttl_seconds: int = 1_209_600  # 14 days

    # Observability / error tracking (#167). Sentry is wired through a seam
    # (app/observability.py) that stays inert until sentry_dsn is set, so local
    # dev, CI, and tests never emit events; the deploy sets SENTRY_DSN as a
    # secret. sentry_environment falls back to `env` when empty. Tracing is off
    # by default (errors only) to stay within the free quota. Events carry no
    # user identity, cookies, request bodies, or local variable values (see the
    # SDK init in app/observability.py).
    sentry_dsn: str = ""
    sentry_environment: str = ""
    sentry_traces_sample_rate: float = 0.0

    @property
    def cookie_secure(self) -> bool:
        """Whether auth cookies carry the ``Secure`` flag.

        Defaults to ``True`` everywhere except local development, where the
        API is served over plain HTTP and a ``Secure`` cookie would never be
        sent back. Set ``SESSION_COOKIE_SECURE`` explicitly to override.

        Returns:
            ``True`` if auth cookies should be marked ``Secure``.
        """
        if self.session_cookie_secure is not None:
            return self.session_cookie_secure
        return self.env != "development"


settings = Settings()
