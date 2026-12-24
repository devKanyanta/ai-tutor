import json
import os
import random
import re
import threading
import time
import logging
import numpy as np
from pathlib import Path
from typing import List, Dict, Any, Optional
from google import genai
from app.core.config import settings

logger = logging.getLogger(__name__)

# The Gemini free tier allows a limited number of embedded items per minute, and every text in a
# batch counts. Indexing a document can legitimately exceed one minute's allowance, so a 429 is an
# expected, temporary condition: wait the delay the API suggests, then continue where we were.
RATE_LIMIT_MESSAGE = (
    "The AI service hit its per-minute embedding limit while indexing this document. "
    "Please wait a minute and upload again, or try a smaller file."
)
_RETRY_SECONDS = re.compile(r"retry in ([0-9.]+)\s*s|retryDelay['\"]?\s*:\s*['\"]?([0-9.]+)s", re.I)
_MAX_RETRIES_PER_BATCH = 4
_MAX_WAIT_SECONDS = 70.0


def _is_rate_limit(exc: Exception) -> bool:
    text = str(exc)
    return "RESOURCE_EXHAUSTED" in text or "429" in text


def _suggested_delay(exc: Exception, attempt: int) -> float:
    """The wait the API asked for (RetryInfo / 'Please retry in Ns'), else exponential backoff."""
    match = _RETRY_SECONDS.search(str(exc))
    if match:
        try:
            return min(_MAX_WAIT_SECONDS, float(match.group(1) or match.group(2)) + 1.0)
        except (TypeError, ValueError):
            pass
    return min(_MAX_WAIT_SECONDS, 15.0 * (2 ** attempt)) + random.uniform(0, 2)


class GeminiEmbeddingClient:
    """Client for generating text embeddings using Google Gemini API."""

    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or settings.GEMINI_API_KEY
        self.client = None
        if self.api_key:
            try:
                self.client = genai.Client(api_key=self.api_key)
            except Exception as e:
                logger.warning(f"Failed to initialize Google GenAI Client: {e}")

    def _embed_batch(self, batch: List[str]) -> List[List[float]]:
        """Embed one batch, waiting out per-minute rate limits instead of failing the document."""
        for attempt in range(_MAX_RETRIES_PER_BATCH + 1):
            try:
                response = self.client.models.embed_content(
                    model=settings.EMBEDDING_MODEL,
                    contents=batch,
                )
                vectors = [e.values for e in (response.embeddings or [])]
                if len(vectors) != len(batch):
                    raise ValueError("Unexpected response format from Gemini embed_content")
                return vectors
            except Exception as e:
                if _is_rate_limit(e) and attempt < _MAX_RETRIES_PER_BATCH:
                    delay = _suggested_delay(e, attempt)
                    logger.warning(
                        f"Gemini embedding rate limit hit; waiting {delay:.0f}s before retrying "
                        f"(attempt {attempt + 1} of {_MAX_RETRIES_PER_BATCH})"
                    )
                    time.sleep(delay)
                    continue
                raise
        raise RuntimeError("unreachable")  # the loop always returns or raises

    def embed_texts(self, texts: List[str], *, strict: bool = False) -> List[List[float]]:
        """
        Generate embeddings for a list of texts.

        With strict=True (document indexing) API failures raise instead of silently
        falling back to hash vectors, which would pollute the index with mismatched embeddings.
        """
        if not texts:
            return []

        if self.client:
            try:
                embeddings: List[List[float]] = []
                batch_size = 50
                for i in range(0, len(texts), batch_size):
                    embeddings.extend(self._embed_batch(texts[i:i + batch_size]))
                return embeddings
            except Exception as e:
                logger.error(f"Error calling Gemini Embedding API: {e}")
                if strict:
                    # Students see this message, so keep it human for the common quota case.
                    if _is_rate_limit(e):
                        raise RuntimeError(RATE_LIMIT_MESSAGE) from e
                    raise RuntimeError(f"Embedding service failed: {e}") from e
                return [self._fallback_embedding(t) for t in texts]

        # Deterministic fallback embedding for offline/testing when no key is set
        return [self._fallback_embedding(t) for t in texts]

    def embed_query(self, query: str) -> List[float]:
        return self.embed_texts([query])[0]

    def _fallback_embedding(self, text: str, dim: int = 3072) -> List[float]:
        """Deterministic, process-stable term-frequency hash embedding vector for testing/offline mode."""
        import hashlib
        import re
        vec = np.zeros(dim, dtype=np.float32)
        # Extract word tokens
        words = re.findall(r'\b[a-zA-Z0-9_]+\b', text.lower())
        for word in words:
            # Cryptographically stable hash independent of Python process hash seed
            idx = int(hashlib.md5(word.encode("utf-8")).hexdigest(), 16) % dim
            vec[idx] += 1.0
        norm = np.linalg.norm(vec)
        if norm > 0:
            vec = vec / norm
        return vec.tolist()


class EmbeddedVectorStore:
    """
    Embedded local vector database using normalized numpy vectors and persistent JSON metadata.
    Provides fast (<500ms per PERF-02) cosine similarity search without external services.
    """

    def __init__(self, storage_dir: Optional[Path] = None, vector_dim: int = 3072):
        self.storage_dir = storage_dir or settings.VECTOR_STORE_DIR
        self.vectors_file = self.storage_dir / "vectors.npy"
        self.metadata_file = self.storage_dir / "metadata.json"
        self.vector_dim = vector_dim
        
        self.embeddings: np.ndarray = np.empty((0, vector_dim), dtype=np.float32)
        self.metadata: List[Dict[str, Any]] = []
        self._lock = threading.RLock()
        self._load()

    def _load(self):
        """Load persisted vectors and metadata from disk."""
        if self.vectors_file.exists() and self.metadata_file.exists():
            try:
                self.embeddings = np.load(str(self.vectors_file))
                with open(self.metadata_file, "r", encoding="utf-8") as f:
                    self.metadata = json.load(f)
                if len(self.metadata) != len(self.embeddings):
                    # Stopped between the two swaps. Adding appends, so the part both files share is still right.
                    shared = min(len(self.metadata), len(self.embeddings))
                    logger.error("The vector store files disagree (%s vectors, %s entries); keeping the first %s. "
                                 "Upload the newest documents again.", len(self.embeddings), len(self.metadata), shared)
                    self.embeddings, self.metadata = self.embeddings[:shared], self.metadata[:shared]
                logger.info(f"Loaded {len(self.metadata)} vectors from local store.")
            except Exception as e:
                logger.error(f"Failed to load vector store: {e}")
                self.embeddings = np.empty((0, self.vector_dim), dtype=np.float32)
                self.metadata = []
        else:
            self.embeddings = np.empty((0, self.vector_dim), dtype=np.float32)
            self.metadata = []

    def _save(self):
        """Persist to disk. Each file is written beside the old one and swapped in, so a crash never leaves half a file."""
        self.storage_dir.mkdir(parents=True, exist_ok=True)
        new_vectors, new_metadata = self.vectors_file.with_suffix(".npy.new"), self.metadata_file.with_suffix(".json.new")
        with open(new_vectors, "wb") as f:
            np.save(f, self.embeddings)
            f.flush()
            os.fsync(f.fileno())
        with open(new_metadata, "w", encoding="utf-8") as f:
            json.dump(self.metadata, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(new_vectors, self.vectors_file)
        os.replace(new_metadata, self.metadata_file)

    def add_chunks(self, document_id: str, filename: str, chunks: List[str], vectors: List[List[float]], tutor_id: Optional[str] = None):
        """Add document chunks and corresponding embedding vectors to index."""
        if not chunks or not vectors:
            return
        with self._lock:
            self._add_chunks_locked(document_id, filename, chunks, vectors, tutor_id)

    def _add_chunks_locked(self, document_id: str, filename: str, chunks: List[str], vectors: List[List[float]], tutor_id: Optional[str] = None):
        new_vecs = np.array(vectors, dtype=np.float32)
        # Normalize vectors for fast cosine similarity dot product
        norms = np.linalg.norm(new_vecs, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        new_vecs = new_vecs / norms

        if self.embeddings.shape[0] == 0:
            self.embeddings = new_vecs
        else:
            # Match dimensions if differing
            if self.embeddings.shape[1] != new_vecs.shape[1]:
                # Re-initialize if dimension changed
                self.embeddings = new_vecs
                self.metadata = []
            else:
                self.embeddings = np.vstack([self.embeddings, new_vecs])

        for idx, chunk in enumerate(chunks):
            self.metadata.append({
                "document_id": document_id,
                "tutor_id": tutor_id,
                "filename": filename,
                "chunk_index": idx,
                "snippet": chunk[:200] + ("..." if len(chunk) > 200 else ""),
                "content": chunk
            })

        self._save()

    def delete_document(self, document_id: str):
        """Remove all chunks associated with a document_id (REQ-IN-03)."""
        with self._lock:
            self._delete_document_locked(document_id)

    def _delete_document_locked(self, document_id: str):
        keep_indices = [i for i, meta in enumerate(self.metadata) if meta.get("document_id") != document_id]
        if len(keep_indices) == len(self.metadata):
            return

        if keep_indices:
            self.embeddings = self.embeddings[keep_indices]
            self.metadata = [self.metadata[i] for i in keep_indices]
        else:
            self.embeddings = np.empty((0, self.vector_dim), dtype=np.float32)
            self.metadata = []

        self._save()

    def backfill_tutor_ids(self, owner_of: Dict[str, str]) -> int:
        """Stamp chunks indexed before multi-tutor support with their document's tutor. Returns how many changed."""
        with self._lock:
            changed = 0
            for meta in self.metadata:
                if not meta.get("tutor_id") and meta.get("document_id") in owner_of:
                    meta["tutor_id"] = owner_of[meta["document_id"]]
                    changed += 1
            if changed:
                self._save()
            return changed

    def search(self, query_vector: List[float], top_k: int = settings.RETRIEVAL_TOP_K, tutor_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Cosine similarity retrieval in sub-millisecond execution (PERF-02).
        Returns top_k items with relevance scores. With tutor_id, only that tutor's chunks are searched.
        """
        with self._lock:
            embeddings, metadata = self.embeddings, self.metadata
        if embeddings.shape[0] == 0 or not metadata:
            return []

        q_vec = np.array(query_vector, dtype=np.float32)
        q_norm = np.linalg.norm(q_vec)
        if q_norm > 0:
            q_vec = q_vec / q_norm

        # Cosine similarity via dot product against normalized vectors
        if embeddings.shape[1] != q_vec.shape[0]:
            return []
        scores = np.dot(embeddings, q_vec)
        if tutor_id is not None:
            owned = np.fromiter((m.get("tutor_id") == tutor_id for m in metadata), dtype=bool, count=len(metadata))
            scores = np.where(owned, scores, -np.inf)

        # Sort descending
        top_indices = [i for i in np.argsort(scores)[::-1][:top_k] if np.isfinite(scores[i])]
        
        results = []
        for idx in top_indices:
            score = float(scores[idx])
            meta = metadata[idx].copy()
            meta["score"] = score
            results.append(meta)

        return results

    def count(self, tutor_id: Optional[str] = None) -> int:
        if tutor_id is None:
            return len(self.metadata)
        return sum(1 for m in self.metadata if m.get("tutor_id") == tutor_id)


# Global instances
embedding_client = GeminiEmbeddingClient()
vector_store = EmbeddedVectorStore()
