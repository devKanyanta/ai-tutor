"""Shared tutor/document housekeeping used by both the instructor studio and the student trial."""
import json
from pathlib import Path
from typing import Any, Dict, Iterable, List

from app.db.database import get_db
from app.rag.vector_store import vector_store

ALLOWED_EXTENSIONS = {"pdf", "txt", "docx", "md", "markdown", "csv", "jpg", "jpeg", "png", "webp", "heic"}
FORMATS = "PDF, Word (.docx), TXT, Markdown, CSV, or a photo (JPG, PNG)"


def unsupported_message(ext: str) -> str:
    if ext == "doc":
        return "Older Word files (.doc) can't be read. In Word, choose Save As and pick .docx or PDF, then upload that."
    return f"That file type isn't supported. Use {FORMATS}."


def fail_interrupted_documents() -> int:
    """Indexing runs inside the server process, so anything unfinished at startup was cut off by a restart."""
    with get_db() as db:
        count = db.execute(
            "UPDATE documents SET status = 'FAILED', error_message = ?, updated_at = CURRENT_TIMESTAMP WHERE status IN ('PENDING', 'INDEXING')",
            ("The server restarted while reading this file. Please upload it again.",),
        ).rowcount
        db.commit()
    return count


def delete_tutor_data(tutor_id: str) -> None:
    """Remove a tutor with its files, vectors, outline, student sessions and progress."""
    with get_db() as db:
        docs = db.execute("SELECT id, file_path FROM documents WHERE tutor_id = ?", (tutor_id,)).fetchall()
        for doc in docs:
            try:
                Path(doc["file_path"]).unlink(missing_ok=True)
            except OSError:
                pass
            vector_store.delete_document(doc["id"])
        # Chunks, lessons, progress, documents, sessions, messages, feedback and deflections all cascade from the tutor.
        db.execute("DELETE FROM tutors WHERE id = ?", (tutor_id,))
        db.commit()


# --------------------------------------------------------------------------- a student's own data
def delete_user_data(user_id: str) -> None:
    """Erase a student: their tutors with files and vectors, then everything else linked to the account."""
    with get_db() as db:
        owned = [r["id"] for r in db.execute("SELECT id FROM tutors WHERE owner_id = ?", (user_id,))]
    for tutor_id in owned:
        delete_tutor_data(tutor_id)
    with get_db() as db:
        # Sign-ins, reset links, sessions, messages, feedback, progress and usage all cascade from the user.
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))
        db.commit()


def _plain(rows: Iterable[Any], *json_columns: str) -> List[Dict[str, Any]]:
    result = []
    for row in rows:
        item = {}
        for key, value in dict(row).items():
            if value is None:
                continue
            if key in json_columns:
                try:
                    value = json.loads(value)
                except ValueError:
                    pass
            item[key] = value if isinstance(value, (int, float, str, list, dict)) else str(value)
        result.append(item)
    return result


def export_user_data(user_id: str) -> Dict[str, Any]:
    with get_db() as db:
        def rows(sql: str, *json_columns: str) -> List[Dict[str, Any]]:
            return _plain(db.execute(sql, (user_id,)).fetchall(), *json_columns)

        return {
            "account": rows("SELECT name, email, created_at FROM users WHERE id = ?")[0],
            "tutors": rows(
                "SELECT t.subject, t.created_at, d.filename, d.file_size FROM tutors t LEFT JOIN documents d ON d.tutor_id = t.id "
                "WHERE t.owner_id = ? ORDER BY t.created_at"),
            "progress": rows(
                "SELECT t.subject, l.title AS lesson, p.status, p.percent, p.updated_at, p.completed_at, p.notes FROM lesson_progress p "
                "JOIN course_lessons l ON l.id = p.lesson_id JOIN tutors t ON t.id = l.tutor_id WHERE p.user_id = ? ORDER BY t.id, l.position",
                "notes"),
            "messages": rows(
                "SELECT t.subject, m.role, m.content, m.created_at FROM messages m JOIN sessions s ON s.id = m.session_id "
                "LEFT JOIN tutors t ON t.id = s.tutor_id WHERE s.user_id = ? ORDER BY m.seq"),
            "feedback": rows(
                "SELECT f.rating, f.comment, f.created_at FROM feedback f JOIN sessions s ON s.id = f.session_id WHERE s.user_id = ? ORDER BY f.created_at"),
            "daily_usage": rows("SELECT day, turns, voice_seconds FROM usage_daily WHERE user_id = ? ORDER BY day"),
        }
