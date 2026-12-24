"""Stand-ins for Gemini, so tests of our own code are fast, free and work without a key."""
import pytest

from app.core import ratelimit
from app.rag.retriever import retriever
from app.rag.vector_store import embedding_client
from app.tutor.engine import tutor_engine


@pytest.fixture
def offline(monkeypatch):
    """No calls to Gemini: hash embeddings, plans built from the text, scripted replies."""
    monkeypatch.setattr(embedding_client, "client", None)
    monkeypatch.setattr(tutor_engine, "client", None)
    monkeypatch.setattr(retriever, "threshold", -1.0)  # hash embeddings cannot tell on-topic from off-topic
    ratelimit.reset_all()
    yield
    ratelimit.reset_all()
