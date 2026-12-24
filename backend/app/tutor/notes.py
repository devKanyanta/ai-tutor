"""Study notes: what each lesson covered and what the tutor drew, for revising later."""
import json
from typing import Any, Dict, List

from app.db.database import get_db
from app.tutor import course


def save_from_plan(session_id: str, plan: Dict[str, Any]) -> None:
    """Keep the lesson's key points with the student's progress, where they outlive the lesson itself."""
    info = course.session_info(session_id)
    if not info or not info["user_id"] or not info["course_lesson_id"]:
        return
    notes = {
        "topic": plan["topic"], "objective": plan["objective"],
        "points": [item["point"] for item in plan["learn"]],
        "practice": [item["task"] for item in plan["practice"]],
        "takeaways": plan["takeaways"],
    }
    with get_db() as db:
        db.execute(
            "UPDATE lesson_progress SET notes = ? WHERE user_id = ? AND lesson_id = ?",
            (json.dumps(notes), info["user_id"], info["course_lesson_id"]),
        )
        db.commit()


def _parse(raw: Any, fallback: Any) -> Any:
    try:
        return json.loads(raw) if raw else fallback
    except ValueError:
        return fallback


def _covered(notes: Dict[str, Any], percent: int, completed: bool) -> Dict[str, Any]:
    """Only what has been taught so far, so the notes never run ahead of the lesson."""
    if completed or not notes:
        return notes
    steps = 2 + len(notes["points"]) + len(notes["practice"])   # warm-up, points, practice, recap
    done = round(percent / 100 * steps)
    points = notes["points"][:max(0, done - 1)]
    all_taught = len(points) == len(notes["points"])
    return {**notes, "points": points, "practice": notes["practice"] if all_taught else [], "takeaways": []}


def for_tutor(tutor_id: str, user_id: str) -> List[Dict[str, Any]]:
    """Every lesson the student has started with this tutor, in course order."""
    lessons = course.outline(tutor_id, user_id)
    with get_db() as db:
        saved = {
            r["lesson_id"]: r for r in db.execute(
                "SELECT lesson_id, notes, completed_at FROM lesson_progress WHERE user_id = ? AND lesson_id IN "
                "(SELECT id FROM course_lessons WHERE tutor_id = ?)", (user_id, tutor_id),
            )
        }
        boards: Dict[str, List[Dict[str, Any]]] = {}
        for r in db.execute(
            "SELECT m.id, m.lesson_id, m.board, m.visuals FROM messages m JOIN sessions s ON s.id = m.session_id "
            "WHERE s.user_id = ? AND s.tutor_id = ? AND m.role = 'assistant' AND m.lesson_id IS NOT NULL AND m.board IS NOT NULL "
            "ORDER BY m.seq", (user_id, tutor_id),
        ):
            boards.setdefault(r["lesson_id"], []).append(
                {"id": r["id"], "role": "assistant", "content": "", "board": _parse(r["board"], []), "visuals": _parse(r["visuals"], [])}
            )
    result = []
    for lesson in lessons:
        row = saved.get(lesson["id"])
        if not row:
            continue
        completed = lesson["status"] == "completed"
        notes = _covered(_parse(row["notes"], {}), lesson["percent"], completed)
        result.append({
            **lesson, "completed_at": str(row["completed_at"]) if row["completed_at"] else None,
            "topic": notes.get("topic", ""), "objective": notes.get("objective", ""),
            "points": notes.get("points", []), "practice": notes.get("practice", []), "takeaways": notes.get("takeaways", []),
            "messages": boards.get(lesson["id"], []),
        })
    return result
