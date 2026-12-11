"""In-process request limit. The check is a list trim, then the route runs.

ponytail: one process, one dict. A second API process would not share this.
"""

from __future__ import annotations

import time

from starlette.requests import Request

# (max hits, window seconds). Auth is tight because password hashing is slow.
AUTH = (8, 30.0)
WRITE = (20, 10.0)
READ = (120, 10.0)

_AUTH_PATHS = {"/api/v1/auth/login", "/api/v1/auth/register"}


class Limiter:
    def __init__(self) -> None:
        self._hits: dict[tuple[str, str], list[float]] = {}

    def reset(self) -> None:
        self._hits.clear()

    def retry_after(self, request: Request) -> float | None:
        if request.method == "OPTIONS" or request.url.path in {"/health", "/ready"}:
            return None
        rule = _rule(request.method, request.url.path)
        if rule is None:
            return None
        limit, window = rule
        host = request.client.host if request.client else "local"
        key = (host, _bucket(request.method, request.url.path))
        now = time.monotonic()
        bucket = self._hits.get(key)
        if bucket is None:
            self._hits[key] = [now]
            return None
        cutoff = now - window
        drop = 0
        for stamp in bucket:
            if stamp > cutoff:
                break
            drop += 1
        if drop:
            del bucket[:drop]
        if len(bucket) >= limit:
            return max(0.0, window - (now - bucket[0]))
        bucket.append(now)
        if len(self._hits) > 4000:
            self._hits.clear()
            self._hits[key] = [now]
        return None


def _rule(method: str, path: str) -> tuple[int, float] | None:
    if method == "POST" and path in _AUTH_PATHS:
        return AUTH
    if method in {"POST", "PUT", "PATCH", "DELETE"}:
        return WRITE
    if method == "GET":
        return READ
    return None


def _bucket(method: str, path: str) -> str:
    if method == "POST" and path in _AUTH_PATHS:
        return "auth"
    if method in {"POST", "PUT", "PATCH", "DELETE"}:
        return "write"
    return "read"


limiter = Limiter()
