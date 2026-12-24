"""Dividing a course file into lessons (no Gemini: its answers are scripted)."""
import json
import uuid
from types import SimpleNamespace

import pytest

from app.db.database import get_db
from app.ingestion import outline
from app.ingestion.pipeline import MAX_LESSON_CHUNKS, IngestionPipeline
from app.rag.vector_store import embedding_client
from app.tutor import course

TOPICS = {
    "Cells": "All living things are made of cells. The nucleus holds the DNA. " * 12,
    "Diffusion and osmosis": "Particles spread from high to low concentration. Water crosses a membrane. " * 12,
    "Enzymes": "Enzymes are proteins that speed up reactions. The substrate fits the active site. " * 12,
}
TEXT = "\n\n".join(f"{title}\n\n{body.strip()}" for title, body in TOPICS.items())


class Scripted:
    """A Gemini client that answers from a function of the prompt."""

    def __init__(self, answer):
        self.answer, self.prompts = answer, []
        self.models = SimpleNamespace(generate_content=self._reply)

    def _reply(self, model, contents, config):
        self.prompts.append(contents)
        return SimpleNamespace(text=self.answer(contents))


def _by_heading(prompt: str) -> str:
    lines = [l for l in prompt.splitlines() if l.startswith("[")]
    starts = {t: next(int(l[1:l.index("]")]) for l in lines if l.split("] ", 1)[1].startswith(t)) for t in TOPICS}
    return json.dumps({"lessons": [{"title": f"Lesson {n}: {t}", "starts_at": s} for n, (t, s) in enumerate(starts.items(), 1)]})


def _use(monkeypatch, answer) -> Scripted:
    client = Scripted(answer)
    monkeypatch.setattr(embedding_client, "client", client)
    return client


@pytest.mark.parametrize("text", [TEXT, "word " * 5000, "One line. " * 900, "a\nb\n\n\nc", "x" * 5000, "Short."])
def test_passages_keep_every_character(text):
    parts = outline.passages(text)
    assert "".join(parts) == text
    assert max(map(len, parts)) <= 2 * outline.PASSAGE


def test_huge_files_stay_within_the_passage_limit():
    parts = outline.passages("A sentence about rocks. " * 60_000)
    assert len(parts) <= 2 * outline.MAX_PASSAGES


def test_lessons_follow_the_topics_and_lose_nothing(monkeypatch):
    _use(monkeypatch, _by_heading)
    sections = outline.plan(TEXT, "notes.pdf")
    assert [s.title for s in sections] == list(TOPICS)
    for section, body in zip(sections, TOPICS.values()):
        assert body.strip() in section.text


def test_odd_answers_are_repaired():
    parts = [f"Passage {n}. " + "text " * 150 for n in range(6)]
    picks = [("", 1), ("Second", 4), ("First", 2), ("Same place", 4), ("Out of range", 99), ("Negative", -3)]
    sections = outline.assemble(parts, [SimpleNamespace(title=t, starts_at=s) for t, s in picks])
    assert [s.title for s in sections] == ["First", "Second"]
    assert "Passage 0" in sections[0].text and "Passage 5" in sections[1].text
    assert outline.assemble(parts, []) == []


def test_a_tiny_section_joins_its_neighbour():
    parts = ["Contents page. ", "Real topic. " * 100, "The end."]
    sections = outline.assemble(parts, [SimpleNamespace(title=t, starts_at=n) for n, t in enumerate(["Contents", "Rocks", "Closing"], 1)])
    assert [s.title for s in sections] == ["Rocks"]
    assert "Contents page" in sections[0].text and "The end" in sections[0].text


@pytest.mark.parametrize("answer", ["", "not json", '{"lessons": []}'])
def test_without_a_plan_the_whole_text_is_still_used(monkeypatch, answer):
    _use(monkeypatch, lambda _: answer)
    chunks, lessons = IngestionPipeline().chunk_lessons(TEXT, "notes.pdf")
    assert lessons == [] and len(chunks) > 3


def test_a_very_long_topic_is_taught_in_parts(monkeypatch):
    _use(monkeypatch, lambda _: '{"lessons": [{"title": "Rocks", "starts_at": 1}]}')
    chunks, lessons = IngestionPipeline().chunk_lessons("Rocks are made of minerals of many kinds. " * 400, "r.txt")
    assert len(lessons) > 1 and lessons[0]["title"] == f"Rocks (part 1 of {len(lessons)})"
    assert sum(l["chunks"] for l in lessons) == len(chunks) and max(l["chunks"] for l in lessons) <= MAX_LESSON_CHUNKS


def test_the_outline_uses_the_plan_and_survives_a_broken_one():
    tutor, doc = str(uuid.uuid4()), str(uuid.uuid4())
    plan = [{"title": "Cells", "chunks": 2}, {"title": "Enzymes", "chunks": 3}]
    with get_db() as db:
        db.execute("INSERT INTO tutors (id, name) VALUES (?, 'T')", (tutor,))
        db.execute(
            "INSERT INTO documents (id, tutor_id, filename, file_path, file_type, file_size, chunk_count, status, lessons) "
            "VALUES (?, ?, 'week_1.pdf', '', 'pdf', 1, 5, 'READY', ?)", (doc, tutor, json.dumps(plan)))
        for n in range(5):
            db.execute("INSERT INTO chunks (id, document_id, chunk_index, content, token_count) VALUES (?, ?, ?, ?, 1)", (str(uuid.uuid4()), doc, n, f"c{n}"))
        db.commit()
    try:
        lessons = course.outline(tutor)
        assert [l["title"] for l in lessons] == ["Cells", "Enzymes"]
        assert [c["content"] for c in course.lesson_chunks(lessons[1]["id"])] == ["c2", "c3", "c4"]
        with get_db() as db:   # the numbers don't add up: teach the file in equal parts instead
            db.execute("UPDATE documents SET lessons = ? WHERE id = ?", (json.dumps(plan[:1]), doc))
            db.commit()
        assert [l["title"] for l in course.outline(tutor)] == ["week 1"]
    finally:
        with get_db() as db:
            db.execute("DELETE FROM tutors WHERE id = ?", (tutor,))
            db.commit()
