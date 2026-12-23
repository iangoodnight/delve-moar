import pytest
from fastapi import status
from httpx import AsyncClient

from app.config import Settings, _read_version, settings


async def test_health_returns_ok(client: AsyncClient) -> None:
    response = await client.get("/health")
    assert response.status_code == status.HTTP_200_OK


async def test_health_response_body(client: AsyncClient) -> None:
    response = await client.get("/health")
    data = response.json()
    assert data["status"] == "ok"
    assert isinstance(data["version"], str)
    assert len(data["version"]) > 0
    assert "commit" in data


async def test_health_reports_the_build_identity(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "version", "0.1.6")
    monkeypatch.setattr(settings, "git_sha", "a" * 40)
    data = (await client.get("/health")).json()
    assert data["version"] == "0.1.6"
    assert data["commit"] == "a" * 40


async def test_health_reports_null_commit_when_unknown(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "git_sha", None)
    data = (await client.get("/health")).json()
    assert data["commit"] is None


def test_settings_read_build_identity_from_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("VERSION", "0.1.6")
    monkeypatch.setenv("GIT_SHA", "a" * 40)
    built = Settings()
    assert built.version == "0.1.6"
    assert built.git_sha == "a" * 40


def test_settings_treat_blank_build_args_as_unset(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # an image built without --build-arg bakes empty strings, not unset vars
    monkeypatch.setenv("VERSION", "")
    monkeypatch.setenv("GIT_SHA", "")
    built = Settings()
    assert built.version == _read_version()
    assert built.git_sha is None
