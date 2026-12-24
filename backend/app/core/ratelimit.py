"""Sliding-window limits kept in memory. The app runs as a single process (see the scaling note in the README)."""
import threading
import time
from collections import deque
from typing import Deque, Dict

from fastapi import HTTPException, Request, status

_hits: Dict[str, Deque[float]] = {}
_lock = threading.Lock()
_MAX_KEYS = 20_000


def _recent(key: str, window: float, now: float) -> Deque[float]:
    hits = _hits.setdefault(key, deque())
    while hits and hits[0] <= now - window:
        hits.popleft()
    return hits


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def check(key: str, limit: int, window: float, message: str = "Too many attempts. Please wait a few minutes and try again.") -> None:
    """429 when `key` already has `limit` hits in the last `window` seconds. Does not count this call: see `hit`."""
    now = time.monotonic()
    with _lock:
        hits = _recent(key, window, now)
        if len(hits) < limit:
            if not hits:
                _hits.pop(key, None)
            return
        retry = max(1, int(hits[0] + window - now))
    raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=message, headers={"Retry-After": str(retry)})


def hit(key: str) -> None:
    with _lock:
        if len(_hits) >= _MAX_KEYS:  # someone is cycling through keys: drop the ones idle the longest
            for stale in sorted(_hits, key=lambda k: _hits[k][-1] if _hits[k] else 0)[: _MAX_KEYS // 4]:
                del _hits[stale]
        _hits.setdefault(key, deque()).append(time.monotonic())


def limit(key: str, limit_: int, window: float, message: str = "Too many requests. Please wait a while and try again.") -> None:
    """Check and count in one go, for actions where every call counts."""
    check(key, limit_, window, message)
    hit(key)


def clear(key: str) -> None:
    with _lock:
        _hits.pop(key, None)


def reset_all() -> None:
    """For tests."""
    with _lock:
        _hits.clear()
