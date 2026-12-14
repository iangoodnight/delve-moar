"""Health check router."""

from fastapi import APIRouter
from pydantic import BaseModel, Field

from app.config import settings

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    """Response schema for the health check endpoint."""

    status: str
    version: str = Field(description="Release version of the running build.")
    commit: str | None = Field(
        description=(
            "Full git commit SHA the running build was made from, or null when "
            "the build did not record one (local runs)."
        ),
    )


@router.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Return API status and the running build's release version and commit."""
    return HealthResponse(
        status="ok", version=settings.version, commit=settings.git_sha
    )
