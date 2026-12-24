"""The teaching board: item validation, tolerant parsing, state across turns, and both lesson engines."""
import json
import re
from pathlib import Path

import pytest

from app.tutor import board
from app.tutor.board import BoardState, ItemScanner, clean_expression, load_board, validate_item
from app.tutor.visuals import VizStreamFilter
from fakes import offline  # noqa: F401

FRONTEND = Path(__file__).resolve().parents[2] / "frontend" / "src" / "components" / "board"


# --------------------------------------------------------------------------- items
def test_valid_items_of_every_kind():
    items = [
        {"op": "write", "text": "Photosynthesis", "style": "title"},
        {"op": "math", "latex": "x^2 = 4"},
        {"op": "draw", "shape": "arrow", "points": [[0, 0], [10, 10]]},
        {"op": "draw", "shape": "rect", "x": 50, "y": 50, "w": 20, "h": 10, "label": "cell"},
        {"op": "icon", "name": "sun", "x": 10, "y": 10},
        {"op": "plot", "exprs": ["x^2"], "range": [-1, 1, -1, 1]},
        {"op": "mark", "target": "a", "kind": "circle"},
        {"op": "erase", "target": "a"},
        {"op": "page"},
    ]
    assert all(validate_item(i) for i in items)


@pytest.mark.parametrize("bad", [
    None, "write", {}, {"op": "explode"}, {"op": "write"}, {"op": "write", "text": "   "},
    {"op": "math", "latex": r"\href{javascript:alert(1)}{x}"}, {"op": "math", "latex": r"\def\x{y}"},
    {"op": "draw", "shape": "arrow", "points": [[1, 1]]}, {"op": "draw", "shape": "rect", "label": "nowhere"},
    {"op": "icon", "name": "no-such-thing", "x": 1, "y": 1}, {"op": "icon", "name": "sun", "x": "NaN", "y": 1},
    {"op": "plot", "exprs": ["alert('x')"]}, {"op": "plot", "exprs": ["x"], "range": [5, 1, 0, 1]},
])
def test_unusable_items_are_skipped(bad):
    assert validate_item(bad) is None


def test_items_are_clamped_and_unknown_fields_dropped():
    item = validate_item({"op": "icon", "name": "Water", "x": 900, "y": -5, "size": 1000, "color": "purple", "onclick": "x"})
    assert (item["name"], item["x"], item["y"], item["size"], item["color"]) == ("droplet", 100, 0, 45, "pink")
    assert "onclick" not in item
    assert len(validate_item({"op": "write", "text": "a" * 5000})["text"]) == board.MAX_TEXT


def test_shapes_and_marks_named_directly_are_understood():
    assert validate_item({"op": "arrow", "points": [10, 10, 40, 40]})["points"] == [[10, 10], [40, 40]]
    assert validate_item({"op": "circle", "x": 5, "y": 5, "w": 9})["op"] == "draw"
    assert validate_item({"op": "circle", "target": "m1"})["op"] == "mark"


@pytest.mark.parametrize("raw, clean", [
    ("y = 2x^2 - 3(x+1)(x-2)", "2*x^2 - 3*(x+1)*(x-2)"), ("f(x) = x**2", "x^2"), ("sin(2x)", "sin(2*x)"),
    ("x(x+1)", "x*(x+1)"), ("exp(-x)", "exp(-x)"), ("log2", "log2"),
])
def test_expressions_are_normalised(raw, clean):
    assert clean_expression(raw) == clean


def test_icons_match_the_frontend_drawings():
    source = (FRONTEND / "iconPaths.ts").read_text()
    assert set(re.findall(r'^  "([a-z0-9-]+)": \[', source, re.M)) == set(board.ICONS)
    assert set(board._ICON_ALIASES.values()) <= set(board.ICONS)


# --------------------------------------------------------------------------- parsing
def scan(text, size=5):
    scanner, out = ItemScanner(), []
    for i in range(0, len(text), size):
        out.extend(scanner.feed(text[i:i + size]))
    return out


def test_scanner_reads_lines_arrays_and_wrappers_and_skips_broken_items():
    a, b = '{"op":"write","text":"a } { b"}', '{"op":"page"}'
    for text in (f"{a}\n{b}\n", f"[{a},\n{b}]", f'{{"items": [{a}, {b}]}}', f"{a}\n{{broken: yes}}\n{b}"):
        assert [i["op"] for i in scan(text)] == ["write", "page"], text


@pytest.mark.parametrize("written", [r'"\frac{a}{b} \neq \theta"', r'"\\frac{a}{b} \\neq \\theta"'])
def test_latex_survives_missing_escapes(written):
    assert scan('{"op":"math","latex":' + written + "}")[0]["latex"] == r"\frac{a}{b} \neq \theta"


def test_stream_filter_turns_blocks_into_items_and_keeps_prose_apart():
    text = 'Before.\n```board\n{"op":"write","text":"Hi"}\n{"op":"page"}\n```\nAfter. ```python\nprint(1)\n```'
    for size in (1, 3, 7, 500):
        f, prose, items = VizStreamFilter(), "", []
        events = [e for i in range(0, len(text), size) for e in f.feed(text[i:i + size])] + f.flush()
        for kind, payload in events:
            if kind == "text":
                prose += payload
            else:
                items.extend(payload)
        assert [i["op"] for i in items] == ["write", "page"]
        assert "board" not in prose and prose.split() == ["Before.", "After.", "```python", "print(1)", "```"]


def test_stream_filter_keeps_items_from_a_block_that_never_closed():
    f = VizStreamFilter()
    events = f.feed('```board\n{"op":"write","text":"Hi"}\n{"op":"wri') + f.flush()
    assert events == [("board", [{"op": "write", "text": "Hi"}])]


# --------------------------------------------------------------------------- state
def ops(items):
    return [i["op"] for i in items]


SUN = {"op": "icon", "id": "sun", "name": "sun", "x": 10, "y": 10}
TITLE = {"op": "write", "id": "t", "text": "Next idea", "style": "title"}


def test_ids_stay_unique_and_targets_follow_the_newest():
    state = BoardState()
    first, second = state.apply_batch([{"op": "math", "id": "m", "latex": "a"}, {"op": "math", "id": "m", "latex": "b"}])
    assert first["id"] == "m" and second["id"] != "m"
    assert state.apply_batch([{"op": "mark", "target": "m"}])[0]["target"] == second["id"]
    assert state.apply_batch([{"op": "mark", "target": "nothing"}]) == []


def test_a_new_drawing_turns_the_page_before_its_writing():
    state = BoardState()
    state.apply_batch([SUN])
    assert ops(state.apply_batch([{**SUN, "name": "leaf"}])) == ["icon"]          # same turn: same drawing
    state.begin_turn()
    assert ops(state.apply_batch([{"op": "write", "text": "x"}, SUN])) == ["page", "write", "icon"]
    state.begin_turn()
    assert ops(state.apply_batch([TITLE])) == ["page", "write"]                    # so does a new title
    state.apply_batch([SUN])
    state.begin_turn()
    assert ops(state.apply_batch([{**SUN, "add": True}])) == ["icon"]              # adding to the old drawing
    state.begin_turn()
    assert ops(state.apply_batch([{"op": "math", "latex": "x"}])) == ["math"]      # carrying on beside it
    assert ops(state.apply_batch([{"op": "page"}, SUN])) == ["page", "icon"]       # never two page turns


def test_erase_and_clearing_the_board():
    state = BoardState()
    state.apply_batch([SUN, {"op": "erase", "target": "sun"}])
    assert "sun" not in state.summary()
    assert ops(state.apply_batch([TITLE, {"op": "erase", "target": "all"}, {"op": "page"}])) == ["write", "page"]


def test_board_survives_a_reload_and_can_still_point_back():
    state = BoardState()
    saved = board.apply_all(state, [TITLE, SUN], at=12)
    assert all(i["at"] == 12 for i in saved)
    reloaded = load_board([{"board": saved}, {"board": None}, {}])
    assert reloaded.summary() == state.summary() and "Next idea" in state.summary()
    assert ops(reloaded.apply_batch([SUN])) == ["page", "icon"]
    assert ops(reloaded.apply_batch([{"op": "mark", "target": "t"}])) == ["mark"]


def test_arrows_and_pointing_build_on_the_drawing_that_is_up():
    def drawn_before():
        state = BoardState()
        state.apply_batch([{"op": "draw", "id": "cell", "shape": "rect", "x": 50, "y": 60, "w": 30, "h": 18}])
        state.begin_turn()
        return state
    arrow = {"op": "draw", "shape": "arrow", "points": [[20, 80], [40, 70]], "label": "water"}
    assert ops(drawn_before().apply_batch([arrow])) == ["draw"], "an arrow alone points at what is there"
    assert ops(drawn_before().apply_batch([arrow, SUN])) == ["page", "draw", "icon"], "a new picture that starts with an arrow"
    assert ops(drawn_before().apply_batch([{"op": "mark", "target": "cell"}, SUN])) == ["mark", "icon"]
    state = drawn_before()
    state.apply_batch([{"op": "mark", "target": "cell"}])
    assert ops(state.apply_batch([SUN])) == ["icon"], "pointing first, drawing in the next step"
    state.begin_turn()
    assert ops(state.apply_batch([{**SUN, "id": "s2"}])) == ["page", "icon"]


def test_a_new_lesson_starts_on_a_clean_page():
    state = BoardState()
    state.apply_batch([{"op": "write", "id": "t", "text": "Lesson Complete", "style": "title"}])
    state.begin_turn()
    state.new_lesson()
    assert "clean page" in state.summary() and "Lesson Complete" not in state.summary()
    assert ops(state.apply_batch([{"op": "mark", "target": "t"}])) == ["mark"], "pointing back at the last lesson is fine"
    # Writing first and then drawing turns the page once, before the writing.
    assert ops(state.apply_batch([{"op": "write", "text": "Market Failure", "style": "title"}, SUN])) == ["page", "write", "icon"]
    assert ops(state.apply_batch([{"op": "write", "text": "Externalities"}])) == ["write"]

    asked = BoardState()   # the tutor turning the page itself must not turn it twice
    asked.apply_batch([{"op": "write", "text": "Old"}])
    asked.new_lesson()
    assert ops(asked.apply_batch([{"op": "page"}, {"op": "write", "text": "Old"}])) == ["page", "write"]
    empty = BoardState()
    empty.new_lesson()
    assert ops(empty.apply_batch([{"op": "write", "text": "First"}])) == ["write"]


def test_a_turn_cannot_flood_the_board():
    state = BoardState()
    assert len(state.apply_batch([{"op": "write", "text": f"x {n}"} for n in range(500)])) == board.MAX_ITEMS_PER_TURN


# --------------------------------------------------------------------------- lessons
def test_text_lesson_streams_and_saves_the_board(offline, monkeypatch):
    from fastapi.testclient import TestClient
    from app.core.config import settings
    from app.main import app
    from app.tutor.engine import tutor_engine
    from helpers import make_tutor, sign_up, upload_text
    from test_visuals import _collect, _FakeClient

    reply = (
        '```board\n{"op":"write","id":"t1","text":"Factoring","style":"title"}\n{"op":"math","id":"m1","latex":"\\frac{x}{2}"}\n```\n'
        'Look at this line.\n\n```board\n{"op":"mark","target":"m1","kind":"box"}\n{"op":"nonsense"}\n```\nDoes that make sense?'
    )
    with TestClient(app) as client:
        sign_up(client)
        tid = make_tutor(client, "Board Maths")
        upload_text(client, tid, "algebra.txt", "Factoring splits a quadratic into two brackets. " * 20)
        sid = client.post("/api/chat/session/new", json={"tutor_id": tid}).json()["session_id"]
        monkeypatch.setattr(tutor_engine, "client", _FakeClient([reply[i:i + 9] for i in range(0, len(reply), 9)]))

        events = _collect(tutor_engine.stream_response(sid, "teach me factoring"))
        drawn = [e["item"] for e in events if e["type"] == "board"]
        text = "".join(e["content"] for e in events if e["type"] == "token")
        assert ops(drawn) == ["write", "math", "mark"]
        assert drawn[1]["latex"] == r"\frac{x}{2}"
        assert "```" not in text and '"op"' not in text
        assert drawn[0]["at"] == 0 and text[:drawn[2]["at"]].strip() == "Look at this line."

        last = client.get(f"/api/chat/history/{sid}").json()["messages"][-1]
        assert last["board"] == drawn
        client.delete(f"/api/admin/tutors/{tid}", headers={"Authorization": f"Bearer {settings.ADMIN_TOKEN}"})


class _FakeLive:
    """Just enough of a Gemini Live session: replays messages, records what the server sends back."""

    def __init__(self, messages):
        self._messages, self.tool_responses, self.config = messages, [], None

    async def __aenter__(self): return self
    async def __aexit__(self, *_): return False
    async def send_realtime_input(self, **_): pass
    async def send_client_content(self, **_): pass
    async def send_tool_response(self, function_responses): self.tool_responses.extend(function_responses)

    async def receive(self):
        import asyncio
        messages, self._messages = self._messages, []
        for message in messages:
            yield message
        if not messages:
            await asyncio.sleep(30)


def test_voice_lesson_draws_in_step_with_speech_and_saves_the_board(monkeypatch):
    from fastapi.testclient import TestClient
    from google.genai import types
    from app.core.config import settings
    from app.main import app
    from app.tutor import lesson
    from app.tutor.engine import tutor_engine
    from app.tutor.memory import memory
    from helpers import make_tutor, sign_up, upload_text

    def said(text): return types.LiveServerMessage(server_content=types.LiveServerContent(output_transcription=types.Transcription(text=text)))
    def draws(*items): return types.LiveServerMessage(tool_call=types.LiveServerToolCall(function_calls=[
        types.FunctionCall(id="1", name=board.DRAW_TOOL_NAME, args={"items": list(items)})]))
    live = _FakeLive([
        draws(TITLE), said("Hello there."), draws({"op": "math", "id": "m1", "latex": "a^2"}, {"op": "bogus"}), said("Look at this."),
        types.LiveServerMessage(server_content=types.LiveServerContent(turn_complete=True)),
        draws(SUN), said("And here is the sun"),   # the student leaves in the middle of this one
    ])

    def connect(model, config):
        live.config = config
        return live

    async def no_lesson(*_args): return None
    client_stub = type("Client", (), {})()
    client_stub.aio = type("Aio", (), {"live": type("Live", (), {"connect": staticmethod(connect)})()})()

    with TestClient(app) as client:
        token, _ = sign_up(client)
        tid = make_tutor(client, "Board Voice")
        upload_text(client, tid, "algebra.txt", "Squares are numbers times themselves. " * 20)
        sid = client.post("/api/chat/session/new", json={"tutor_id": tid}).json()["session_id"]
        monkeypatch.setattr(tutor_engine, "client", client_stub)
        monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
        monkeypatch.setattr(lesson, "open_session", no_lesson)
        packets = []
        with client.websocket_connect(f"/api/chat/voice/{sid}?token={token}") as ws:
            while not packets or (packets[-1]["type"] != "error" and packets[-1].get("content") != "And here is the sun"):
                packets.append(ws.receive_json())
            ws.send_json({"type": "stop"})

        order = [p["type"] if p["type"] != "board" else p["item"]["op"] for p in packets if p["type"] in ("board", "assistant_text")]
        assert order == ["write", "assistant_text", "math", "assistant_text", "icon", "assistant_text"]
        saved, unfinished = memory.get_recent_messages(sid)
        assert unfinished["content"] == "And here is the sun" and ops(unfinished["board"]) == ["icon"]
        assert saved["content"] == "Hello there. Look at this.", "the transcript leaves out the space after a drawing"
        assert ops(saved["board"]) == ["write", "math"] and saved["board"][1]["at"] == len("Hello there.")
        assert live.tool_responses[1].response["result"] == "1 drawn, 1 skipped (not a valid item)"
        # Both tools must block: otherwise Gemini 3.8 Live ends its turn at every drawing and answers before searching.
        declared = {d["name"]: d["behavior"] for d in live.config["tools"][0]["function_declarations"]}
        assert declared == {"draw_on_board": "BLOCKING", "search_curriculum": "BLOCKING"}
        client.delete(f"/api/admin/tutors/{tid}", headers={"Authorization": f"Bearer {settings.ADMIN_TOKEN}"})


@pytest.mark.parametrize("raw, shown", [
    ("Price > Equilibrium", r"\text{Price} > \text{Equilibrium}"),
    ("Force = mass \\times acceleration", r"\text{Force} = \text{mass} \times \text{acceleration}"),
    ("\\text{speed} = \\frac{distance}{time}", r"\text{speed} = \frac{\text{distance}}{\text{time}}"),
    ("x^2 - 5x + 6 = 0", "x^2 - 5x + 6 = 0"),
    ("\\sin(2x) + abc", "\\sin(2x) + abc"),
    ("\\ce{2NaOH + H2SO4 -> Na2SO4 + 2H2O}", "\\ce{2NaOH + H2SO4 -> Na2SO4 + 2H2O}"),
    ("\\begin{aligned} y &= 2x \\end{aligned}", "\\begin{aligned} y &= 2x \\end{aligned}"),
    ("\\operatorname{rank}(A) = rank of A", "\\operatorname{rank}(A) = \\text{rank of} A"),
])
def test_words_in_maths_are_set_as_words(raw, shown):
    assert board.MathItem(op="math", latex=raw).latex == shown


def test_misnamed_text_is_still_written():
    assert board.WriteItem.model_validate({"op": "write", "id": "b8", "note": "Shortage: prices rise"}).text == "Shortage: prices rise"
    with pytest.raises(ValueError):
        board.WriteItem.model_validate({"op": "write", "id": "b8", "style": "bullet"})


def test_the_same_line_is_not_written_twice_on_a_page():
    state = BoardState()
    first = state.apply({"op": "write", "id": "a", "text": "• Prices rise", "style": "bullet"})
    assert first[0]["text"] == "Prices rise", "the board draws its own bullet"
    assert state.apply({"op": "write", "id": "b", "text": "prices  rise", "style": "bullet"}) == []
    mark = state.apply({"op": "mark", "target": "b", "kind": "underline"})
    assert mark[0]["target"] == "a", "a mark on the repeated line goes to the one on the board"
    state.apply({"op": "page"})
    assert state.apply({"op": "write", "text": "Prices rise"}), "a clean page may repeat it"
