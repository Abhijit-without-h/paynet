"""The limit answers before the route, so a blocked sign-in does not hash a password."""

import time

from fastapi.testclient import TestClient

from app.core import limit
from app.main import app


def test_extra_sign_in_is_rejected_quickly(monkeypatch):
    limit.limiter.reset()
    monkeypatch.setattr(limit, "AUTH", (2, 60.0))
    client = TestClient(app)
    body = {"username": "abhi", "password": "not-the-password"}
    for _ in range(2):
        first = client.post("/api/v1/auth/login", json=body)
        assert first.status_code in {200, 401}
        assert first.headers["x-content-type-options"] == "nosniff"
        assert first.headers["cache-control"] == "no-store"
    started = time.perf_counter()
    blocked = client.post(
        "/api/v1/auth/login",
        json=body,
        headers={"X-Request-ID": "bad id\n"},
    )
    elapsed = time.perf_counter() - started
    assert blocked.status_code == 429
    assert elapsed < 0.05
    assert blocked.json()["code"] == "rate_limited"
    assert blocked.headers["retry-after"]
    assert blocked.headers["x-request-id"] != "bad id\n"
    probe = client.get("/health")
    assert probe.status_code == 200
    limit.limiter.reset()


def test_oversized_body_is_refused_before_the_route():
    limit.limiter.reset()
    client = TestClient(app)
    started = time.perf_counter()
    blocked = client.post(
        "/api/v1/auth/login",
        content=b"x" * 20_000,
        headers={"content-type": "application/json"},
    )
    elapsed = time.perf_counter() - started
    assert blocked.status_code == 413
    assert elapsed < 0.05
    assert blocked.json()["code"] == "body_too_large"
    assert blocked.headers["x-content-type-options"] == "nosniff"
    limit.limiter.reset()
