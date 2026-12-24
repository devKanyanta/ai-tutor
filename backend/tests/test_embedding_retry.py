"""Embedding rate limits (free tier 429s) must be waited out, not fail the upload."""
import pytest

from app.rag import vector_store as vs
from app.rag.vector_store import GeminiEmbeddingClient, RATE_LIMIT_MESSAGE, _suggested_delay

RATE_LIMIT_ERROR = (
    "429 RESOURCE_EXHAUSTED. {'error': {'code': 429, 'message': 'You exceeded your current quota... "
    "Please retry in 24.762148931s.', 'status': 'RESOURCE_EXHAUSTED', "
    "'details': [{'retryDelay': '24s'}]}}"
)


class _FlakyModels:
    """Raises a 429 a fixed number of times, then succeeds."""

    def __init__(self, failures: int):
        self.failures = failures
        self.calls = 0

    def embed_content(self, model, contents):
        self.calls += 1
        if self.calls <= self.failures:
            raise RuntimeError(RATE_LIMIT_ERROR)
        return type("R", (), {"embeddings": [type("E", (), {"values": [0.1, 0.2]})() for _ in contents]})()


def _client(models) -> GeminiEmbeddingClient:
    client = GeminiEmbeddingClient(api_key="")
    client.client = type("C", (), {"models": models})()
    return client


def test_suggested_delay_honours_the_api_hint():
    exc = RuntimeError(RATE_LIMIT_ERROR)
    delay = _suggested_delay(exc, attempt=0)
    assert 24 <= delay <= 27  # "retry in 24.76s" + 1s margin
    # Without a hint: exponential backoff, capped.
    assert _suggested_delay(RuntimeError("429 RESOURCE_EXHAUSTED"), attempt=0) <= 20
    assert _suggested_delay(RuntimeError("429 RESOURCE_EXHAUSTED"), attempt=5) <= 72


def test_rate_limited_batches_are_retried_and_succeed(monkeypatch):
    sleeps: list[float] = []
    monkeypatch.setattr(vs.time, "sleep", sleeps.append)
    models = _FlakyModels(failures=2)
    vectors = _client(models).embed_texts(["a", "b", "c"], strict=True)
    assert len(vectors) == 3 and vectors[0] == [0.1, 0.2]
    assert models.calls == 3            # two 429s, then success
    assert len(sleeps) == 2
    assert all(23 <= s <= 71 for s in sleeps)


def test_persistent_rate_limit_fails_with_a_human_message(monkeypatch):
    monkeypatch.setattr(vs.time, "sleep", lambda _s: None)
    with pytest.raises(RuntimeError) as err:
        _client(_FlakyModels(failures=99)).embed_texts(["a"], strict=True)
    assert str(err.value) == RATE_LIMIT_MESSAGE
    assert "RESOURCE_EXHAUSTED" not in str(err.value)


def test_other_errors_are_not_retried(monkeypatch):
    sleeps: list[float] = []
    monkeypatch.setattr(vs.time, "sleep", sleeps.append)

    class _Broken:
        calls = 0

        def embed_content(self, model, contents):
            self.calls += 1
            raise RuntimeError("500 Internal error")

    models = _Broken()
    with pytest.raises(RuntimeError) as err:
        _client(models).embed_texts(["a"], strict=True)
    assert models.calls == 1 and sleeps == []
    assert "Embedding service failed" in str(err.value)


def test_non_strict_mode_still_falls_back_after_retries(monkeypatch):
    monkeypatch.setattr(vs.time, "sleep", lambda _s: None)
    vectors = _client(_FlakyModels(failures=99)).embed_texts(["hello world"])
    assert len(vectors) == 1 and len(vectors[0]) == 3072  # deterministic hash fallback
