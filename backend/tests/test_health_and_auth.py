"""Tests for health probes, keep-alive token auth, and dual-mode Supabase JWT validation."""

from datetime import UTC, datetime, timedelta

import jwt
from fastapi.testclient import TestClient

from app.core.auth import get_jwk_client
from app.core.config import Settings, get_settings
from app.main import app
from tests.conftest import (
    TEST_HEALTH_TOKEN,
    USER_A_ID,
    InMemoryRepository,
    auth_headers,
    make_hs256_token,
    make_none_alg_token,
    stub_jwk_client,
)


def test_liveness_health_returns_ok_without_auth(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "environment": "test"}


def test_db_health_requires_valid_health_ping_token(
    client: TestClient, repo: InMemoryRepository
) -> None:
    assert client.get("/health/db").status_code == 401
    assert client.get("/health/db", headers={"X-Health-Token": "wrong-token"}).status_code == 401

    ok_resp = client.get("/health/db", headers={"X-Health-Token": TEST_HEALTH_TOKEN})
    assert ok_resp.status_code == 200
    assert ok_resp.json() == {"status": "ok", "database": "reachable"}

    repo.db_reachable = False
    down_resp = client.get("/health/db", headers={"X-Health-Token": TEST_HEALTH_TOKEN})
    assert down_resp.status_code == 503


def test_db_health_returns_503_when_token_unconfigured(client: TestClient) -> None:
    unconfigured = Settings(environment="test", health_ping_token="")
    app.dependency_overrides[get_settings] = lambda: unconfigured
    resp = client.get("/health/db", headers={"X-Health-Token": "anything"})
    assert resp.status_code == 503


def test_protected_route_rejects_missing_and_invalid_tokens(client: TestClient) -> None:
    assert client.get("/api/v1/profile/me").status_code == 401

    expired = make_hs256_token(exp_delta=timedelta(minutes=-5))
    assert client.get("/api/v1/profile/me", headers=auth_headers(expired)).status_code == 401

    wrong_aud = make_hs256_token(aud="anon")
    assert client.get("/api/v1/profile/me", headers=auth_headers(wrong_aud)).status_code == 401

    none_alg = make_none_alg_token()
    assert client.get("/api/v1/profile/me", headers=auth_headers(none_alg)).status_code == 401


def test_protected_route_accepts_valid_hs256_jwt(client: TestClient) -> None:
    token = make_hs256_token(sub=USER_A_ID)
    resp = client.get("/api/v1/profile/me", headers=auth_headers(token))
    assert resp.status_code == 200
    assert resp.json()["id"] == USER_A_ID


def test_protected_route_accepts_valid_rs256_jwks_jwt(
    client: TestClient, rsa_keypair, monkeypatch
) -> None:
    private_key, public_key = rsa_keypair
    get_jwk_client.cache_clear()
    monkeypatch.setattr("app.core.auth.get_jwk_client", lambda _url: stub_jwk_client(public_key))

    now = datetime.now(UTC)
    rs_token = jwt.encode(
        {
            "sub": USER_A_ID,
            "aud": "authenticated",
            "role": "authenticated",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        private_key,
        algorithm="RS256",
        headers={"kid": "test-kid-1"},
    )

    resp = client.get("/api/v1/profile/me", headers=auth_headers(rs_token))
    assert resp.status_code == 200
    assert resp.json()["id"] == USER_A_ID
