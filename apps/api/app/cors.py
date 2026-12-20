"""The API's CORS policy, built from settings.

Requests carry credentials (the session and CSRF cookies), so the policy names
its origins, methods, and headers instead of allowing ``"*"``. It lives in a
function so tests can build the same policy from other settings.
"""

from typing import Any

from app.auth.dependencies import CSRF_HEADER_NAME
from app.config import Settings


def cors_options(settings: Settings) -> dict[str, Any]:
    """Return the keyword arguments for Starlette's ``CORSMiddleware``.

    An origin is allowed when it is in ``CORS_ALLOWED_ORIGINS`` or matches
    ``CORS_ALLOWED_ORIGIN_REGEX`` as a whole.

    Args:
        settings: The settings to read the allowed origins from.

    Returns:
        The middleware's options.
    """
    return {
        "allow_origins": settings.cors_allowed_origins,
        "allow_origin_regex": settings.cors_allowed_origin_regex,
        "allow_credentials": True,
        # advertise only the methods the API serves and the headers the SPA
        # actually sends, since requests carry credentials
        "allow_methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        # If-Match makes a write conditional on the ETag the SPA loaded (ADR
        # 0017). It is not CORS-safelisted, so without it here the preflight
        # for a conditional write fails.
        "allow_headers": ["Content-Type", CSRF_HEADER_NAME, "If-Match"],
        # let browser clients read validators and the 201 Location
        "expose_headers": ["ETag", "Location"],
    }
