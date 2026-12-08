"""Tiny in-memory sliding-window rate limiter for the paid (Gemini) endpoints.

Per client IP, per process. Good enough to stop a stranger burning the API quota
on a single-instance demo deploy; use a shared store (Redis) if you scale out.
"""
import os
import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict

from fastapi import HTTPException, Request

WINDOW_SECONDS = 60.0
_hits: Dict[str, Deque[float]] = defaultdict(deque)
_lock = threading.Lock()


def _limit() -> int:
    try:
        return int(os.environ.get('RATE_LIMIT_PER_MIN', '20'))
    except ValueError:
        return 20


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get('x-forwarded-for', '')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.client.host if request.client else 'unknown'


def reset() -> None:
    with _lock:
        _hits.clear()


def rate_limit(request: Request) -> None:
    """FastAPI dependency: 429 once a client exceeds RATE_LIMIT_PER_MIN (0 disables)."""
    limit = _limit()
    if limit <= 0:
        return
    now = time.monotonic()
    key = _client_ip(request)
    with _lock:
        hits = _hits[key]
        while hits and now - hits[0] > WINDOW_SECONDS:
            hits.popleft()
        if len(hits) >= limit:
            retry = max(1, int(WINDOW_SECONDS - (now - hits[0])))
            raise HTTPException(
                status_code=429,
                detail='Too many AI requests. Please wait a moment and try again.',
                headers={'Retry-After': str(retry)},
            )
        hits.append(now)
