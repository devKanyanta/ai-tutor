import json
import math
import uuid
import logging
from pathlib import Path
from typing import Any, Dict, List, Tuple
from app.db.database import get_db
from app.ingestion import outline
from app.ingestion.parsers import DocumentParser
from app.ingestion.chunker import TextChunker
from app.ingestion.scans import UnreadableFile
from app.rag.vector_store import RATE_LIMIT_MESSAGE, vector_store, embedding_client

logger = logging.getLogger(__name__)

# Shown instead of a library's own error text, which means nothing to the person who uploaded the file.
GENERIC_ERROR = "Something went wrong while reading this file. Check that it opens on your computer, then try again in a minute."

MAX_LESSON_CHUNKS = 16  # a longer topic is taught in parts

class IngestionPipeline:
    """End-to-end ingestion pipeline: Upload -> Parse -> Chunk -> Embed -> Store (REQ-IN-01..04)."""

    def __init__(self):
        self.chunker = TextChunker()

    def chunk_lessons(self, text: str, filename: str) -> Tuple[List[str], List[Dict[str, Any]]]:
        """All chunks in order, and how many of them belong to each planned lesson (none if there is no plan)."""
        chunks: List[str] = []
        lessons: List[Dict[str, Any]] = []
        for title, section in outline.plan(text, filename):
            own = self.chunker.chunk_text(section)
            if not own:
                continue
            parts = math.ceil(len(own) / MAX_LESSON_CHUNKS)
            size = math.ceil(len(own) / parts)
            for part in range(parts):
                count = len(own[part * size:(part + 1) * size])
                lessons.append({"title": f"{title} (part {part + 1} of {parts})" if parts > 1 else title, "chunks": count})
            chunks += own
        return (chunks, lessons) if chunks else (self.chunker.chunk_text(text), [])

    def process_file(self, doc_id: str, file_path: Path, filename: str, file_type: str) -> Dict[str, Any]:
        """Process an uploaded educational document and index it into vector store."""
        try:
            # Mark document as INDEXING (REQ-IN-04)
            with get_db() as db:
                db.execute(
                    "UPDATE documents SET status = 'INDEXING', updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (doc_id,)
                )
                db.commit()

            with get_db() as db:
                owner = db.execute("SELECT tutor_id FROM documents WHERE id = ?", (doc_id,)).fetchone()
            tutor_id = owner["tutor_id"] if owner else None

            # 1. Parse document
            raw_text = DocumentParser.parse(file_path, file_type)
            if not raw_text.strip():
                raise UnreadableFile("We found no readable text in this file.")

            # 2. Plan the lessons and chunk the text, so that no chunk crosses from one lesson into the next
            chunks, lessons = self.chunk_lessons(raw_text, filename)
            if not chunks:
                raise UnreadableFile("We found no readable text in this file.")

            # 3. Generate embeddings
            vectors = embedding_client.embed_texts(chunks, strict=True)

            # 4. Save chunks to SQLite
            with get_db() as db:
                for idx, chunk in enumerate(chunks):
                    chunk_id = str(uuid.uuid4())
                    db.execute(
                        "INSERT INTO chunks (id, document_id, chunk_index, content, token_count) VALUES (?, ?, ?, ?, ?)",
                        (chunk_id, doc_id, idx, chunk, len(chunk.split()))
                    )
                db.commit()

            # 5. Add to vector store
            vector_store.add_chunks(
                document_id=doc_id,
                filename=filename,
                chunks=chunks,
                vectors=vectors,
                tutor_id=tutor_id,
            )

            # 6. Mark document as READY (REQ-IN-04)
            with get_db() as db:
                db.execute(
                    "UPDATE documents SET status = 'READY', chunk_count = ?, lessons = ?, error_message = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (len(chunks), json.dumps(lessons) if lessons else None, doc_id)
                )
                db.commit()

            logger.info(f"Successfully processed document {filename} ({len(chunks)} chunks).")
            return {"status": "READY", "chunk_count": len(chunks)}

        except Exception as e:
            logger.error(f"Error processing document {filename}: {e}", exc_info=True)
            with get_db() as db:
                db.execute(
                    "UPDATE documents SET status = 'FAILED', error_message = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                    (str(e) if isinstance(e, UnreadableFile) or str(e) == RATE_LIMIT_MESSAGE else GENERIC_ERROR, doc_id)
                )
                db.commit()
            raise e

pipeline = IngestionPipeline()
