"""Choosing a lesson, restarting one, and the study notes that build up along the way."""
import asyncio
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.db.database import get_db
from app.main import app
from app.tutor import course, engine, lesson, notes
from app.tutor.engine import tutor_engine
from app.tutor.memory import memory
from fakes import offline  # noqa: F401
from helpers import ADMIN, make_tutor, sign_up, upload_text

pytestmark = pytest.mark.usefixtures("offline")
FACTS = {
    "rocks.txt": "Igneous rocks form when magma cools and hardens into solid rock over time.",
    "rivers.txt": "Rivers carry sediment downstream and drop it where the water slows down.",
    "winds.txt": "Winds blow from areas of high pressure towards areas of lower pressure.",
}


@pytest.fixture
def lessons():
    with TestClient(app) as client:
        tutor = make_tutor(client, "Earth")
        for name, text in FACTS.items():
            assert upload_text(client, tutor, name, text)["status"] == "READY"
        _, user = sign_up(client, "Ada")
        sid = client.post("/api/chat/session/new", json={"tutor_id": tutor}).json()["session_id"]
        outline = client.get(f"/api/chat/tutors/{tutor}/course").json()["lessons"]
        yield client, tutor, user, sid, outline
        client.delete(f"/api/admin/tutors/{tutor}", headers=ADMIN)


def open_lesson(client, sid, lesson_id=None, restart=False):
    res = client.post("/api/chat/open", json={"session_id": sid, "lesson_id": lesson_id, "restart": restart})
    assert res.status_code == 200 and '"type": "done"' in res.text, res.text
    return client.get(f"/api/chat/session/{sid}/state").json()


def finish(sid):
    state = lesson.load_state(sid)
    state.beat = len(state.beats)
    lesson.save_state(sid, state)


def test_pick_any_lesson_from_the_outline(lessons):
    client, _, _, sid, outline = lessons
    assert open_lesson(client, sid)["course"]["current_id"] == outline[0]["id"]
    assert open_lesson(client, sid, outline[2]["id"])["course"]["current_id"] == outline[2]["id"]
    # Opening the page again resumes; it never starts another greeting.
    before = memory.count_assistant_messages(sid)
    assert open_lesson(client, sid)["course"]["current_id"] == outline[2]["id"]
    assert memory.count_assistant_messages(sid) == before


def test_a_lesson_id_from_another_course_is_ignored(lessons):
    client, _, _, sid, outline = lessons
    other = make_tutor(client, "Private")
    try:
        upload_text(client, other, "secret.txt", "The secret ingredient of the sauce is a spoonful of plum jam.")
        foreign = course.outline(other)[0]["id"]
        assert open_lesson(client, sid, foreign)["course"]["current_id"] == outline[0]["id"]
        assert "plum" not in str(client.get(f"/api/chat/history/{sid}").json())
    finally:
        client.delete(f"/api/admin/tutors/{other}", headers=ADMIN)


def test_restarting_a_lesson_keeps_earlier_ones(lessons):
    client, tutor, _, sid, outline = lessons
    open_lesson(client, sid)
    first = [m["id"] for m in client.get(f"/api/chat/history/{sid}").json()["messages"]]
    open_lesson(client, sid, outline[1]["id"])
    assert client.post(f"/api/chat/session/{sid}/clear").status_code == 200
    assert [m["id"] for m in client.get(f"/api/chat/history/{sid}").json()["messages"]] == first
    state = open_lesson(client, sid, outline[1]["id"])
    assert state["course"]["current_id"] == outline[1]["id"] and state["beat"] == 0

    # Without naming a lesson, a cleared session still opens the next unfinished one.
    client.post(f"/api/chat/session/{sid}/clear")
    assert open_lesson(client, sid, restart=True)["course"]["current_id"] == outline[0]["id"]


def test_notes_only_show_what_has_been_taught(lessons):
    client, tutor, user, sid, outline = lessons
    assert client.get(f"/api/chat/tutors/{tutor}/notes").json()["lessons"] == []
    open_lesson(client, sid)
    fresh = client.get(f"/api/chat/tutors/{tutor}/notes").json()["lessons"]
    assert [n["id"] for n in fresh] == [outline[0]["id"]] and fresh[0]["points"] == [] and fresh[0]["takeaways"] == []

    memory.add_message(sid, "assistant", "Look at the board.", board=[{"id": "a", "op": "title", "text": "Rocks"}])
    finish(sid)
    done = client.get(f"/api/chat/tutors/{tutor}/notes").json()["lessons"][0]
    assert done["status"] == "completed" and done["completed_at"]
    assert "magma" in " ".join(done["points"]) and done["takeaways"] and done["practice"]
    assert [m["board"][0]["text"] for m in done["messages"]] == ["Rocks"]

    # The boards of a finished lesson are still there after restarting a different one.
    open_lesson(client, sid, outline[1]["id"])
    client.post(f"/api/chat/session/{sid}/clear")
    assert client.get(f"/api/chat/tutors/{tutor}/notes").json()["lessons"][0]["messages"]

    sign_up(client, "Someone else")
    assert client.get(f"/api/chat/tutors/{tutor}/notes").json()["lessons"] == []


def test_notes_follow_the_lesson_step_by_step():
    full = {"topic": "T", "objective": "O", "points": ["a", "b"], "practice": ["p"], "takeaways": ["t"]}
    steps = {p: notes._covered(full, p, False) for p in (0, 20, 40, 60, 80)}   # 5 steps: warm-up, a, b, practice, recap
    assert [len(steps[p]["points"]) for p in steps] == [0, 0, 1, 2, 2]
    assert steps[40]["practice"] == [] and steps[60]["practice"] == ["p"] and steps[80]["takeaways"] == []
    assert notes._covered(full, 100, True) == full


def test_history_shows_ratings_and_a_changed_mind(lessons):
    client, _, _, sid, _ = lessons
    open_lesson(client, sid)
    message = client.get(f"/api/chat/history/{sid}").json()["messages"][-1]
    assert message["feedback"] is None
    for rating, comment in ((1, None), (-1, "Too fast for me")):
        assert client.post("/api/chat/feedback", json={"session_id": sid, "message_id": message["id"], "rating": rating, "comment": comment}).status_code == 200
    assert client.get(f"/api/chat/history/{sid}").json()["messages"][-1]["feedback"] == -1
    with get_db() as db:
        rows = db.execute("SELECT rating, comment FROM feedback WHERE session_id = ?", (sid,)).fetchall()
    assert [(r["rating"], r["comment"]) for r in rows] == [(-1, "Too fast for me")]
    listed = client.get("/api/admin/feedback", headers=ADMIN).json()["feedback"][0]
    assert listed["comment"] == "Too fast for me" and listed["excerpt"]


def test_a_failed_reply_never_shows_internal_errors(lessons, monkeypatch):
    client, _, _, sid, _ = lessons
    open_lesson(client, sid)

    async def broken(*_, **__):
        raise RuntimeError("psycopg password=hunter2")
    monkeypatch.setattr(lesson, "prepare_turn", broken)
    body = client.post("/api/chat/stream", json={"session_id": sid, "message": "what is magma?"}).text
    assert '"type": "error"' in body and "hunter2" not in body and "try again" in body


def test_documents_cut_off_by_a_restart_are_marked_failed(lessons):
    client, tutor, *_ = lessons
    with get_db() as db:
        db.execute("UPDATE documents SET status = 'INDEXING' WHERE tutor_id = ? AND filename = 'winds.txt'", (tutor,))
        db.commit()
    with TestClient(app):   # a restart
        pass
    docs = client.get("/api/admin/documents", params={"tutor_id": tutor}, headers=ADMIN).json()["documents"]
    stuck = next(d for d in docs if d["filename"] == "winds.txt")
    assert stuck["status"] == "FAILED" and "upload it again" in stuck["error_message"]


def test_when_gemini_is_down_the_student_can_retry_without_losing_anything(lessons, monkeypatch):
    client, _, user, sid, outline = lessons

    class Down:
        """Every call fails, then works again. `cut`: the reply stops part-way."""
        broken = True
        cut = False

        def __init__(self):
            self.aio = self.models = self

        async def generate_content_stream(self, **_):
            if self.broken:
                raise RuntimeError("503 overloaded")

            async def words():
                if self.cut:
                    yield SimpleNamespace(text="Magma is molten rock. What happens when")
                    raise RuntimeError("503 overloaded")
                yield SimpleNamespace(text="Magma is molten rock. What happens when it cools?")
            return words()

        def generate_content(self, **_):
            raise RuntimeError("503 overloaded")   # the planner falls back to a plan built from the text

    async def no_wait(_):
        return None
    gemini = Down()
    monkeypatch.setattr(tutor_engine, "client", gemini)
    monkeypatch.setattr(engine.asyncio, "sleep", no_wait)

    failed = client.post("/api/chat/open", json={"session_id": sid}).text
    assert '"type": "error"' in failed and "great question" not in failed
    assert client.get(f"/api/chat/history/{sid}").json()["messages"] == []
    assert client.get("/api/trial/status").json()["usage"]["turns"] == 0
    opened = lesson_module_open(sid)
    assert "Do NOT ask what topic they want, do not restart" not in opened and "SESSION OPENING" in opened

    state = client.get(f"/api/chat/session/{sid}/state").json()
    assert state["unopened"] is True, "the page must know to ask for the first words again"

    gemini.broken = False
    state = open_lesson(client, sid)
    assert state["course"]["current_id"] == outline[0]["id"] and state["unopened"] is False

    gemini.broken = True
    ask = {"session_id": sid, "message": "Yes, I am ready"}
    assert '"type": "error"' in client.post("/api/chat/stream", json=ask).text
    beat = lesson.load_state(sid).beat
    gemini.broken = False
    assert '"type": "done"' in client.post("/api/chat/stream", json=ask).text
    assert lesson.load_state(sid).beat == beat, "a retry must not skip a step"
    said = [m["content"] for m in client.get(f"/api/chat/history/{sid}").json()["messages"] if m["role"] == "user"]
    assert said == ["Yes, I am ready"], "a retry must not repeat the student's words"

    # A reply that breaks off mid-sentence is not kept as if it were finished.
    before, gemini.cut = len(client.get(f"/api/chat/history/{sid}").json()["messages"]), True
    cut_off = client.post("/api/chat/open", json={"session_id": sid, "lesson_id": outline[1]["id"]}).text
    assert "What happens when" in cut_off and '"type": "error"' in cut_off and '"type": "done"' not in cut_off
    assert len(client.get(f"/api/chat/history/{sid}").json()["messages"]) == before
    assert client.get(f"/api/chat/session/{sid}/state").json()["unopened"] is True

    # Coming back to that lesson later, with earlier lessons in the conversation, opens it properly.
    gemini.cut = False
    state = open_lesson(client, sid)
    messages = client.get(f"/api/chat/history/{sid}").json()["messages"]
    assert len(messages) == before + 1 and messages[-1]["role"] == "assistant"
    assert state["course"]["current_id"] == outline[1]["id"] and state["unopened"] is False
    open_lesson(client, sid)
    assert len(client.get(f"/api/chat/history/{sid}").json()["messages"]) == before + 1, "no second greeting"


def test_saying_hello_in_a_lesson_does_not_lose_the_place(lessons):
    client, _, _, sid, outline = lessons
    open_lesson(client, sid)
    body = client.post("/api/chat/stream", json={"session_id": sid, "message": "hello"}).text
    assert "What concept from your course materials" not in body.replace('"}\n\ndata: {"type": "token", "content": "', "")
    assert client.get(f"/api/chat/session/{sid}/state").json()["course"]["current_id"] == outline[0]["id"]


def lesson_module_open(sid):
    """The directive the tutor would get if the page were opened now."""
    return asyncio.run(lesson.open_session(sid, lambda *_: ([], False), None)).directive


def test_voice_accepts_the_token_as_a_subprotocol(lessons, monkeypatch):
    client, _, _, sid, _ = lessons
    token = client.headers["Authorization"].removeprefix("Bearer ")
    with client.websocket_connect(f"/api/chat/voice/{sid}", subprotocols=["bearer", token]) as ws:
        assert ws.accepted_subprotocol == "bearer"
        assert "not configured" in ws.receive_json()["message"]   # signed in; there is just no Gemini in this test
    with client.websocket_connect(f"/api/chat/voice/{sid}", subprotocols=["bearer", "wrong"]) as ws:
        assert "sign in" in ws.receive_json()["message"]
