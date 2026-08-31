"""Token authentication for the host agent.

Everything under ``/api`` and the WebSocket requires the token. The static
shell (HTML/CSS/JS) is served without it -- it contains no secrets and is
useless without a token.
"""

from __future__ import annotations

import secrets
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

MAX_FAILURES = 10
FAILURE_WINDOW = 60.0
LOCKOUT_SECONDS = 60.0
MAX_TRACKED_CLIENTS = 512


class TokenAuth:
    """Constant-time token check with a simple per-IP brute-force throttle."""

    def __init__(self, token: str) -> None:
        if not token:
            raise ValueError("An access token is required")
        self._token = token
        self._failures: dict[str, deque[float]] = defaultdict(deque)
        self._locked_until: dict[str, float] = {}

    @property
    def token(self) -> str:
        return self._token

    def is_locked(self, client: str, now: float | None = None) -> bool:
        now = time.monotonic() if now is None else now
        until = self._locked_until.get(client)
        if until is None:
            return False
        if until <= now:
            self._locked_until.pop(client, None)
            self._failures.pop(client, None)
            return False
        return True

    def check(self, provided: str | None, client: str = "-") -> bool:
        now = time.monotonic()
        if self.is_locked(client, now):
            return False
        ok = bool(provided) and secrets.compare_digest(str(provided), self._token)
        if ok:
            self._failures.pop(client, None)
            self._locked_until.pop(client, None)
            return True
        self._record_failure(client, now)
        return False

    def _record_failure(self, client: str, now: float) -> None:
        if client not in self._failures and len(self._failures) >= MAX_TRACKED_CLIENTS:
            self._failures.clear()
            self._locked_until.clear()
        bucket = self._failures[client]
        bucket.append(now)
        while bucket and now - bucket[0] > FAILURE_WINDOW:
            bucket.popleft()
        if len(bucket) >= MAX_FAILURES:
            self._locked_until[client] = now + LOCKOUT_SECONDS
            bucket.clear()


def extract_token(request_or_ws) -> str | None:
    """Pull the token from the Authorization header, ?t= or ?token=."""
    headers = request_or_ws.headers
    auth = headers.get("authorization")
    if auth and auth.lower().startswith("bearer "):
        return auth[7:].strip()
    header_token = headers.get("x-ruv-token")
    if header_token:
        return header_token.strip()
    params = request_or_ws.query_params
    return params.get("t") or params.get("token")


def client_key(request_or_ws) -> str:
    client = getattr(request_or_ws, "client", None)
    return getattr(client, "host", None) or "-"


def make_dependency(auth: TokenAuth):
    """FastAPI dependency guarding the REST API."""

    async def require_token(request: Request) -> None:
        client = client_key(request)
        if auth.is_locked(client):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed attempts, try again later",
            )
        if not auth.check(extract_token(request), client):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or missing token",
                headers={"WWW-Authenticate": "Bearer"},
            )

    return require_token
