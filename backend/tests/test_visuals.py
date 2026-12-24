"""Visualization engine: schema validation, stream extraction and engine integration."""
import json

import pytest

from app.tutor import visuals
from app.tutor.visuals import (
    MAX_SVG_ELEMENTS,
    MAX_VISUALS_PER_MESSAGE,
    VizStreamFilter,
    sanitize_mermaid,
    strip_markers,
    validate_spec,
    validate_visuals_json,
)
from fakes import offline  # noqa: F401


def svg_spec(**overrides):
    spec = {
        "renderer": "svg",
        "title": "Photosynthesis",
        "description": "How a leaf makes food.",
        "config": {"elements": [
            {"id": "sun", "type": "circle", "cx": 15, "cy": 10, "r": 6, "color": "amber",
             "label": "Sun", "tooltip": "The energy source"},
            {"id": "flow", "type": "arrow", "x1": 20, "y1": 12, "x2": 50, "y2": 30, "color": "gray"},
        ]},
        "steps": [{"title": "Light arrives", "description": "The sun shines.", "highlight": ["sun"]}],
    }
    spec.update(overrides)
    return spec


# --------------------------------------------------------------------------- schema validation
def test_valid_specs_for_every_renderer():
    assert validate_spec(svg_spec())["renderer"] == "svg"
    assert validate_spec({"renderer": "mermaid", "config": {"code": "flowchart TD\n A-->B"}})
    assert validate_spec({"renderer": "jsxgraph", "config": {
        "bounds": [-5, 5, -5, 5],
        "elements": [
            {"type": "point", "id": "A", "x": 1, "y": 2, "draggable": True},
            {"type": "functiongraph", "expression": "a*x^2", "color": "teal"},
            {"type": "slider", "id": "a", "min": -3, "max": 3, "value": 1},
        ],
    }})
    assert validate_spec({"renderer": "simulation", "config": {
        "template": "projectile", "params": {"speed": 30, "angle": 45}}})
    assert validate_spec({"renderer": "three", "config": {
        "template": "molecule",
        "atoms": [{"element": "O", "x": 0, "y": 0, "z": 0}, {"element": "H", "x": 1, "y": 0, "z": 0}],
        "bonds": [[0, 1]],
    }})


def test_atoms_accept_a_position_list_and_never_pile_up():
    molecule = lambda *atoms: validate_spec({"renderer": "three", "config": {"template": "molecule", "atoms": list(atoms), "bonds": [[0, 1]]}})
    water = molecule({"element": "O", "position": [0, 0, 0]}, {"element": "H", "position": [1, 0.5, 0]})
    assert [(a["x"], a["y"]) for a in water["config"]["atoms"]] == [(0, 0), (1, 0.5)]
    assert molecule({"element": "O"}, {"element": "H"}) is None


def test_rejects_unknown_renderer_and_garbage():
    assert validate_spec({"renderer": "iframe", "config": {"url": "https://evil"}}) is None
    assert validate_spec({"renderer": "svg", "config": {}}) is None          # no elements
    assert validate_spec({"renderer": "svg"}) is None                        # no config
    assert validate_spec("just text") is None
    assert validate_spec(None) is None
    assert validate_spec({"renderer": "simulation", "config": {"template": "rm_rf"}}) is None
    assert validate_spec({"renderer": "three", "config": {"template": "molecule", "atoms": []}}) is None


def test_limits_are_enforced():
    many = svg_spec()
    many["config"]["elements"] = [
        {"id": f"e{i}", "type": "rect", "x": 0, "y": 0, "width": 5, "height": 5}
        for i in range(MAX_SVG_ELEMENTS + 30)
    ]
    out = validate_spec(many)
    assert len(out["config"]["elements"]) == MAX_SVG_ELEMENTS

    spec = svg_spec(title="x" * 500, steps=[{"title": "s"}] * 40)
    out = validate_spec(spec)
    assert len(out["title"]) <= 120
    assert len(out["steps"]) <= 12

    # Coordinates are clamped and non-finite values rejected.
    clamped = validate_spec(svg_spec(config={"elements": [
        {"id": "big", "type": "circle", "cx": 1e9, "cy": 0, "r": 4}]}))
    assert clamped["config"]["elements"][0]["cx"] == 10_000
    assert validate_spec(svg_spec(config={"elements": [
        {"id": "nan", "type": "circle", "cx": float("nan"), "cy": 0, "r": 4}]})) is None


def test_extra_fields_are_ignored_not_fatal():
    spec = svg_spec()
    spec["config"]["elements"][0]["onclick"] = "alert(1)"
    spec["evil"] = {"nested": True}
    out = validate_spec(spec)
    assert out is not None
    assert "onclick" not in out["config"]["elements"][0]
    assert "evil" not in out


def test_jsxgraph_expression_charset_and_bounds():
    bad = {"renderer": "jsxgraph", "config": {
        "bounds": [-5, 5, -5, 5],
        "elements": [{"type": "functiongraph", "expression": "window.alert(1)"}],
    }}
    # Parentheses and letters are allowed characters, but JS punctuation like [ ] ; is not.
    worse = {"renderer": "jsxgraph", "config": {
        "bounds": [-5, 5, -5, 5],
        "elements": [{"type": "functiongraph", "expression": "a[0]; fetch()"}],
    }}
    assert validate_spec(worse) is None
    assert validate_spec(bad) is not None  # harmless text; the frontend's whitelist parser rejects it
    assert validate_spec({"renderer": "jsxgraph", "config": {
        "bounds": [5, -5, 0, 1], "elements": [{"type": "point", "x": 0, "y": 0}]}}) is None


def test_mermaid_sanitization():
    cleaned = sanitize_mermaid("flowchart TD\n A-->B\n click A href \"https://x\"\n%%{init: {}}%%\n B-->C")
    assert "click" not in cleaned and "%%{" not in cleaned
    assert "A-->B" in cleaned and "B-->C" in cleaned
    with pytest.raises(ValueError):
        sanitize_mermaid("graph TD\n A[<script>alert(1)</script>]")
    assert validate_spec({"renderer": "mermaid", "config": {"code": "graph TD\n A[x onerror=alert(1)]"}}) is None


# --------------------------------------------------------------------------- stream extraction
def feed_all(chunks):
    f = VizStreamFilter()
    events = []
    for chunk in chunks:
        events += f.feed(chunk)
    events += f.flush()
    text = "".join(payload for kind, payload in events if kind == "text")
    specs = [payload for kind, payload in events if kind == "viz"]
    return text, specs, f


def test_stream_filter_extracts_block_split_across_chunks():
    block = "```viz\n" + json.dumps(svg_spec()) + "\n```"
    stream = "Look at this diagram.\n\n" + block + "\n\nWhat do you notice?"
    # Feed in tiny chunks to exercise every boundary.
    text, specs, f = feed_all([stream[i:i + 7] for i in range(0, len(stream), 7)])
    assert "[[viz:0]]" in text
    assert "```" not in text
    assert "Look at this diagram." in text and "What do you notice?" in text
    assert len(specs) == 1 and specs[0]["renderer"] == "svg"
    assert f.visuals == specs


def test_stream_filter_drops_malformed_json_silently():
    text, specs, _ = feed_all(["before\n```viz\n{this is not json}\n```\nafter"])
    assert specs == []
    assert "[[viz" not in text and "{this is not json}" not in text
    assert "before" in text and "after" in text


def test_stream_filter_drops_invalid_spec():
    bad = json.dumps({"renderer": "nope", "config": {}})
    text, specs, _ = feed_all([f"a\n```viz\n{bad}\n```\nb"])
    assert specs == [] and "[[viz" not in text


def test_stream_filter_closes_unterminated_block_at_flush():
    text, specs, _ = feed_all(["intro\n```viz\n", json.dumps(svg_spec())])
    assert len(specs) == 1
    assert "[[viz:0]]" in text


def test_stream_filter_leaves_normal_code_fences_alone():
    code = "Here:\n\n```python\nprint('hi')\n```\n\ndone"
    text, specs, _ = feed_all([code[i:i + 5] for i in range(0, len(code), 5)])
    assert specs == []
    assert text == code


def test_stream_filter_enforces_per_message_limit():
    block = "```viz\n" + json.dumps(svg_spec()) + "\n```\n"
    text, specs, _ = feed_all([block * (MAX_VISUALS_PER_MESSAGE + 2)])
    assert len(specs) == MAX_VISUALS_PER_MESSAGE
    markers = [f"[[viz:{i}]]" for i in range(MAX_VISUALS_PER_MESSAGE)]
    assert all(m in text for m in markers)
    assert f"[[viz:{MAX_VISUALS_PER_MESSAGE}]]" not in text


def test_strip_markers_and_stored_json_revalidation():
    assert strip_markers("a [[viz:0]] b [[viz:12]]") == "a  b"
    stored = json.dumps([svg_spec(), {"renderer": "bad"}, "junk"])
    out = validate_visuals_json(stored)
    assert len(out) == 1 and out[0]["renderer"] == "svg"
    assert validate_visuals_json("not json") == []
    assert validate_visuals_json(None) == []


def test_guide_mentions_every_renderer():
    for renderer in visuals.RENDERERS:
        assert f'"{renderer}"' in visuals.VISUALIZATION_GUIDE


# --------------------------------------------------------------------------- engine integration
class _FakeChunk:
    def __init__(self, text):
        self.text = text


class _FakeAioModels:
    def __init__(self, pieces):
        self._pieces = pieces

    async def generate_content_stream(self, **_kwargs):
        pieces = self._pieces

        async def gen():
            for piece in pieces:
                yield _FakeChunk(piece)
        return gen()


class _FakeClient:
    def __init__(self, pieces):
        self.aio = type("Aio", (), {"models": _FakeAioModels(pieces)})()


def _collect(agen):
    import asyncio

    async def run():
        return [event async for event in agen]
    return asyncio.run(run())


def test_engine_streams_visualization_events_and_persists_them(offline, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    from app.tutor.engine import tutor_engine
    from app.tutor.memory import memory
    from helpers import sign_up, make_tutor, upload_text

    reply = (
        "Plants turn light into food. Look at the diagram.\n\n"
        "```viz\n" + json.dumps(svg_spec()) + "\n```\n\nWhat part surprised you?"
    )
    pieces = [reply[i:i + 13] for i in range(0, len(reply), 13)]

    with TestClient(app) as client:
        sign_up(client)
        tid = make_tutor(client, "Bio Visuals")
        upload_text(client, tid, "bio.txt", "Photosynthesis converts light energy into glucose. " * 20)
        sid = client.post("/api/chat/session/new", json={"tutor_id": tid}).json()["session_id"]

        monkeypatch.setattr(tutor_engine, "client", _FakeClient(pieces))

        events = _collect(tutor_engine.stream_response(sid, "teach me photosynthesis"))

        kinds = [e["type"] for e in events]
        assert "visualization" in kinds and "done" in kinds
        viz_event = next(e for e in events if e["type"] == "visualization")
        assert viz_event["index"] == 0
        assert viz_event["spec"]["renderer"] == "svg"

        streamed_text = "".join(e["content"] for e in events if e["type"] == "token")
        assert "[[viz:0]]" in streamed_text
        assert "```" not in streamed_text

        # Persisted with the message, and returned by the history endpoint for reloads.
        saved = [m for m in memory.get_recent_messages(sid) if m["role"] == "assistant"]
        assert saved and saved[-1]["visuals"][0]["renderer"] == "svg"
        assert "[[viz:0]]" in saved[-1]["content"]

        history = client.get(f"/api/chat/history/{sid}").json()
        last = history["messages"][-1]
        assert last["visuals"][0]["title"] == "Photosynthesis"

        from app.core.config import settings
        client.delete(f"/api/admin/tutors/{tid}", headers={"Authorization": f"Bearer {settings.ADMIN_TOKEN}"})


def test_engine_survives_text_without_any_visuals(offline, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app
    from app.tutor.engine import tutor_engine
    from helpers import sign_up, make_tutor, upload_text

    with TestClient(app) as client:
        sign_up(client)
        tid = make_tutor(client, "Plain Lessons")
        upload_text(client, tid, "notes.txt", "Recursion is a function calling itself. " * 20)
        sid = client.post("/api/chat/session/new", json={"tutor_id": tid}).json()["session_id"]

        monkeypatch.setattr(tutor_engine, "client", _FakeClient(["Recursion is simple. ", "What is a base case?"]))
        events = _collect(tutor_engine.stream_response(sid, "teach me recursion"))
        assert not any(e["type"] == "visualization" for e in events)
        text = "".join(e["content"] for e in events if e["type"] == "token")
        assert "Recursion is simple." in text

        from app.core.config import settings
        client.delete(f"/api/admin/tutors/{tid}", headers={"Authorization": f"Bearer {settings.ADMIN_TOKEN}"})
