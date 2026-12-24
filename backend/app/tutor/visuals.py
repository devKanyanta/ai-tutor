"""
Programmatic visualisations for the tutor.

The tutor teaches in streamed markdown. When a picture would genuinely help, the model appends a
fenced ```viz block containing *declarative JSON only* (never code). This module:

  1. defines the strict schemas those blocks must satisfy (one per renderer),
  2. provides the prompt block that teaches the model when and how to emit them,
  3. extracts the blocks from the token stream (VizStreamFilter), validates them, and replaces each
     with a `[[viz:N]]` marker in the text; the validated spec is sent to the UI as its own event
     and persisted with the message.

The frontend renders specs with trusted, predefined components (SVG, Mermaid, JSXGraph, p5 and
Three.js templates). Nothing the model produces is ever executed as code: a block that fails
validation is dropped silently and the lesson text continues unharmed.
"""
import json
import logging
import math
import re
from typing import Any, Dict, List, Literal, Optional, Tuple, Union

from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator

from app.tutor.board import ItemScanner

logger = logging.getLogger(__name__)

# --------------------------------------------------------------------------- limits
MAX_VISUALS_PER_MESSAGE = 3
MAX_STEPS = 12
MAX_SVG_ELEMENTS = 40
MAX_JSX_ELEMENTS = 30
MAX_MERMAID_CHARS = 4000
MAX_MERMAID_LINES = 120
MAX_ATOMS = 60
MAX_BONDS = 90
MAX_BODIES = 12
MAX_SHAPES = 12
MAX_PARAMS = 12
MAX_DATA_POINTS = 40
COORD_LIMIT = 10_000.0

RENDERERS = ("svg", "mermaid", "jsxgraph", "simulation", "three")

Color = Literal["blue", "navy", "amber", "green", "red", "purple", "teal", "gray", "brown", "white"]

# Math expressions the frontend evaluates with its own tiny whitelisted parser (never JS eval).
_EXPR_RE = re.compile(r"^[0-9a-zA-Z_+\-*/^().,\s]*$")


def _clip(text: Any, limit: int) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()[:limit]


def _num(value: Any) -> float:
    v = float(value)
    if not math.isfinite(v):
        raise ValueError("coordinate must be finite")
    return max(-COORD_LIMIT, min(COORD_LIMIT, v))


class _Base(BaseModel):
    model_config = {"extra": "ignore"}


# --------------------------------------------------------------------------- shared pieces
class VizStep(_Base):
    """One step of a step-by-step visual explanation, synchronised with the diagram."""
    title: str = ""
    description: str = ""
    highlight: List[str] = Field(default_factory=list)  # element ids to emphasise

    @field_validator("title")
    @classmethod
    def _t(cls, v): return _clip(v, 120)

    @field_validator("description")
    @classmethod
    def _d(cls, v): return _clip(v, 500)

    @field_validator("highlight")
    @classmethod
    def _h(cls, v): return [_clip(i, 60) for i in v[:20]]


# --------------------------------------------------------------------------- SVG diagrams
class SvgElement(_Base):
    """A shape on a fixed 100x60 canvas. Only these attributes exist; anything else is ignored."""
    id: str = ""
    type: Literal["rect", "circle", "ellipse", "line", "arrow", "polygon", "text"]
    x: Optional[float] = None
    y: Optional[float] = None
    width: Optional[float] = None
    height: Optional[float] = None
    cx: Optional[float] = None
    cy: Optional[float] = None
    r: Optional[float] = None
    rx: Optional[float] = None
    ry: Optional[float] = None
    x1: Optional[float] = None
    y1: Optional[float] = None
    x2: Optional[float] = None
    y2: Optional[float] = None
    points: Optional[List[List[float]]] = None
    label: str = ""      # short caption drawn on/near the shape
    text: str = ""       # content of a `text` element
    tooltip: str = ""    # shown on hover/tap: the explanation of this part
    color: Color = "blue"
    filled: bool = True
    dashed: bool = False

    @field_validator("id")
    @classmethod
    def _id(cls, v): return _clip(v, 60)

    @field_validator("label", "text")
    @classmethod
    def _lbl(cls, v): return _clip(v, 120)

    @field_validator("tooltip")
    @classmethod
    def _tip(cls, v): return _clip(v, 300)

    @field_validator("x", "y", "width", "height", "cx", "cy", "r", "rx", "ry", "x1", "y1", "x2", "y2")
    @classmethod
    def _coords(cls, v): return None if v is None else _num(v)

    @field_validator("points")
    @classmethod
    def _pts(cls, v):
        if v is None:
            return None
        return [[_num(p[0]), _num(p[1])] for p in v[:60] if isinstance(p, (list, tuple)) and len(p) >= 2]


class SvgConfig(_Base):
    elements: List[SvgElement]

    @field_validator("elements")
    @classmethod
    def _els(cls, v):
        if not v:
            raise ValueError("an svg diagram needs at least one element")
        return v[:MAX_SVG_ELEMENTS]


# --------------------------------------------------------------------------- Mermaid
_MERMAID_FORBIDDEN = re.compile(
    r"<\s*script|javascript\s*:|data\s*:text/html|srcdoc|onerror|onload", re.I
)
_MERMAID_DROP_LINE = re.compile(r"^\s*(click\s|.*callback|%%\{)", re.I)


def sanitize_mermaid(code: str) -> str:
    """Remove interaction/directive lines; reject anything that smells like script injection."""
    code = str(code or "")[:MAX_MERMAID_CHARS]
    if _MERMAID_FORBIDDEN.search(code):
        raise ValueError("mermaid code contains forbidden content")
    lines = [ln for ln in code.splitlines() if not _MERMAID_DROP_LINE.match(ln)]
    cleaned = "\n".join(lines[:MAX_MERMAID_LINES]).strip()
    if not cleaned:
        raise ValueError("mermaid code is empty")
    return cleaned


class MermaidConfig(_Base):
    code: str

    @field_validator("code")
    @classmethod
    def _code(cls, v): return sanitize_mermaid(v)


# --------------------------------------------------------------------------- JSXGraph (interactive maths)
Coord = Union[str, List[float]]  # an element id, or [x, y]


def _coord(v: Any) -> Any:
    if isinstance(v, str):
        return _clip(v, 60)
    if isinstance(v, (list, tuple)) and len(v) >= 2:
        return [_num(v[0]), _num(v[1])]
    raise ValueError("expected an element id or [x, y]")


class JsxElement(_Base):
    type: Literal["point", "line", "segment", "vector", "circle", "polygon",
                  "functiongraph", "slider", "angle", "text"]
    id: str = ""
    x: Optional[float] = None
    y: Optional[float] = None
    draggable: bool = False
    frm: Optional[Coord] = Field(default=None, alias="from")
    to: Optional[Coord] = None
    points: Optional[List[Coord]] = None
    center: Optional[Coord] = None
    radius: Optional[float] = None
    expression: str = ""   # e.g. "a*x^2 + 1"; `x` plus slider ids are the only variables
    min: Optional[float] = None
    max: Optional[float] = None
    value: Optional[float] = None
    label: str = ""
    text: str = ""
    color: Color = "blue"

    model_config = {"extra": "ignore", "populate_by_name": True}

    @field_validator("id", "label", "text")
    @classmethod
    def _s(cls, v): return _clip(v, 120)

    @field_validator("expression")
    @classmethod
    def _expr(cls, v):
        v = str(v or "").strip()[:160]
        if v and not _EXPR_RE.match(v):
            raise ValueError("expression contains unsupported characters")
        return v

    @field_validator("x", "y", "radius", "min", "max", "value")
    @classmethod
    def _n(cls, v): return None if v is None else _num(v)

    @field_validator("frm", "to", "center")
    @classmethod
    def _c(cls, v): return None if v is None else _coord(v)

    @field_validator("points")
    @classmethod
    def _ps(cls, v): return None if v is None else [_coord(p) for p in v[:20]]


class JsxConfig(_Base):
    bounds: List[float] = Field(default_factory=lambda: [-5.0, 5.0, -5.0, 5.0])  # xmin, xmax, ymin, ymax
    axes: bool = True
    grid: bool = True
    elements: List[JsxElement]

    @field_validator("bounds")
    @classmethod
    def _b(cls, v):
        if len(v) != 4:
            raise ValueError("bounds must be [xmin, xmax, ymin, ymax]")
        xmin, xmax, ymin, ymax = (_num(n) for n in v)
        if xmin >= xmax or ymin >= ymax:
            raise ValueError("bounds must have min < max")
        return [xmin, xmax, ymin, ymax]

    @field_validator("elements")
    @classmethod
    def _els(cls, v):
        if not v:
            raise ValueError("a jsxgraph board needs at least one element")
        return v[:MAX_JSX_ELEMENTS]


# --------------------------------------------------------------------------- p5 simulations (trusted templates)
SIM_TEMPLATES = ("projectile", "pendulum", "gravity_balls", "waves", "sorting", "circuit")


class SimulationConfig(_Base):
    """The model only picks a trusted template and numeric parameters; it never supplies code."""
    template: Literal["projectile", "pendulum", "gravity_balls", "waves", "sorting", "circuit"]
    params: Dict[str, float] = Field(default_factory=dict)
    variant: str = ""                       # e.g. sorting algorithm: bubble | selection | insertion
    data: Optional[List[float]] = None      # e.g. the array a sorting demo starts from

    @field_validator("params")
    @classmethod
    def _params(cls, v):
        out: Dict[str, float] = {}
        for key, value in list(v.items())[:MAX_PARAMS]:
            key = re.sub(r"[^a-zA-Z0-9_]", "", str(key))[:40]
            if key:
                out[key] = _num(value)
        return out

    @field_validator("variant")
    @classmethod
    def _variant(cls, v): return re.sub(r"[^a-zA-Z0-9_]", "", str(v or ""))[:30]

    @field_validator("data")
    @classmethod
    def _data(cls, v): return None if v is None else [_num(n) for n in v[:MAX_DATA_POINTS]]


# --------------------------------------------------------------------------- Three.js scenes (trusted templates)
class Atom(_Base):
    element: str = "C"
    x: float = 0.0
    y: float = 0.0
    z: float = 0.0

    @field_validator("element")
    @classmethod
    def _el(cls, v): return re.sub(r"[^A-Za-z]", "", str(v))[:2] or "C"

    @model_validator(mode="before")
    @classmethod
    def _position_list(cls, v):
        """Shapes take "position": [x, y, z], so the tutor sometimes writes atoms that way too."""
        if isinstance(v, dict) and isinstance(v.get("position"), list) and not {"x", "y", "z"} & v.keys():
            v = {**v, **dict(zip("xyz", v["position"]))}
        return v

    @field_validator("x", "y", "z")
    @classmethod
    def _n(cls, v): return _num(v)


class Body(_Base):
    name: str = ""
    radius: float = 1.0
    distance: float = 0.0
    speed: float = 1.0
    color: Color = "blue"

    @field_validator("name")
    @classmethod
    def _nm(cls, v): return _clip(v, 40)

    @field_validator("radius", "distance", "speed")
    @classmethod
    def _n(cls, v): return _num(v)


class Shape3D(_Base):
    type: Literal["cube", "sphere", "cone", "cylinder", "pyramid", "torus"]
    size: float = 1.0
    position: List[float] = Field(default_factory=lambda: [0.0, 0.0, 0.0])
    color: Color = "blue"
    label: str = ""

    @field_validator("size")
    @classmethod
    def _sz(cls, v): return max(0.05, min(50.0, _num(v)))

    @field_validator("position")
    @classmethod
    def _pos(cls, v):
        v = [_num(n) for n in v[:3]]
        return v + [0.0] * (3 - len(v))

    @field_validator("label")
    @classmethod
    def _lb(cls, v): return _clip(v, 60)


class ThreeConfig(_Base):
    template: Literal["molecule", "solar_system", "shapes"]
    atoms: List[Atom] = Field(default_factory=list)
    bonds: List[List[int]] = Field(default_factory=list)
    bodies: List[Body] = Field(default_factory=list)
    shapes: List[Shape3D] = Field(default_factory=list)
    spin: bool = True

    @field_validator("atoms")
    @classmethod
    def _a(cls, v): return v[:MAX_ATOMS]

    @field_validator("bodies")
    @classmethod
    def _b(cls, v): return v[:MAX_BODIES]

    @field_validator("shapes")
    @classmethod
    def _s(cls, v): return v[:MAX_SHAPES]

    @field_validator("bonds")
    @classmethod
    def _bonds(cls, v):
        out = []
        for pair in v[:MAX_BONDS]:
            if isinstance(pair, (list, tuple)) and len(pair) >= 2:
                a, b = int(pair[0]), int(pair[1])
                if 0 <= a < MAX_ATOMS and 0 <= b < MAX_ATOMS and a != b:
                    out.append([a, b])
        return out

    @model_validator(mode="after")
    def _content(self):
        if self.template == "molecule" and not self.atoms:
            raise ValueError("a molecule needs atoms")
        if self.template == "molecule" and len(self.atoms) > 1 and len({(a.x, a.y, a.z) for a in self.atoms}) == 1:
            raise ValueError("every atom is in the same place")
        if self.template == "solar_system" and not self.bodies:
            raise ValueError("a solar system needs bodies")
        if self.template == "shapes" and not self.shapes:
            raise ValueError("a shapes scene needs shapes")
        # Bonds must reference existing atoms.
        self.bonds = [p for p in self.bonds if p[0] < len(self.atoms) and p[1] < len(self.atoms)]
        return self


# --------------------------------------------------------------------------- the spec
_CONFIG_MODELS = {
    "svg": SvgConfig,
    "mermaid": MermaidConfig,
    "jsxgraph": JsxConfig,
    "simulation": SimulationConfig,
    "three": ThreeConfig,
}


class VisualizationSpec(_Base):
    renderer: Literal["svg", "mermaid", "jsxgraph", "simulation", "three"]
    title: str = ""
    description: str = ""
    steps: List[VizStep] = Field(default_factory=list)
    config: Dict[str, Any] = Field(default_factory=dict)

    @field_validator("title")
    @classmethod
    def _t(cls, v): return _clip(v, 120)

    @field_validator("description")
    @classmethod
    def _d(cls, v): return _clip(v, 500)

    @field_validator("steps")
    @classmethod
    def _steps(cls, v): return v[:MAX_STEPS]

    @model_validator(mode="after")
    def _validate_config(self):
        model = _CONFIG_MODELS[self.renderer]
        self.config = model.model_validate(self.config).model_dump(by_alias=True, exclude_none=True)
        return self


def validate_spec(data: Any) -> Optional[Dict[str, Any]]:
    """Validate one visualisation instruction from the model. Returns a clean dict, or None if unusable."""
    if not isinstance(data, dict):
        return None
    try:
        return VisualizationSpec.model_validate(data).model_dump(exclude_none=True)
    except (ValidationError, ValueError, TypeError) as exc:
        logger.info(f"Dropped invalid visualization from model: {exc}")
        return None


def validate_visuals_json(raw: Optional[str]) -> List[Dict[str, Any]]:
    """Re-validate a stored JSON array of specs (e.g. loaded from the database)."""
    if not raw:
        return []
    try:
        items = json.loads(raw)
    except ValueError:
        return []
    if not isinstance(items, list):
        return []
    out = []
    for item in items[:MAX_VISUALS_PER_MESSAGE]:
        spec = validate_spec(item)
        if spec:
            out.append(spec)
    return out


# --------------------------------------------------------------------------- stream extraction
MARKER = "[[viz:{n}]]"
MARKER_RE = re.compile(r"\[\[viz:(\d+)\]\]")

# Opens on a newline or directly on same-line JSON; a bare "```viz" at the buffer's end stays held
# back (it may still be growing into "```visualization"). ```board blocks hold teaching-board items.
_FENCE_OPEN = re.compile(r"```(visualisation|visualization|viz|board)[ \t]*(?:\r?\n|(?=[\[{]))")
_FENCE_WORDS = ("```visualisation", "```visualization", "```viz", "```board")


class VizStreamFilter:
    """
    Feeds on streamed token text. Plain text passes through; ```viz fenced blocks are held back,
    parsed and validated. Each valid block becomes a ("viz", spec) event and a [[viz:N]] marker in
    the text; invalid blocks disappear without reaching the student.

    A ```board block becomes one ("board", [raw_item, ...]) event when it closes. Blocks are short, so the
    tutor still starts drawing right away. The caller validates the items (board.BoardState).
    """

    def __init__(self):
        self._buf = ""
        self._in_block = False
        self._board: Optional[ItemScanner] = None  # set while inside a ```board block
        self._items: List[Any] = []                # items read from that block so far
        self.visuals: List[Dict[str, Any]] = []

    def _finish_block(self, body: str) -> List[Tuple[str, Any]]:
        self._in_block = False
        if len(self.visuals) >= MAX_VISUALS_PER_MESSAGE:
            return []
        try:
            data = json.loads(body.strip().rstrip("`").strip())
        except ValueError:
            logger.info("Dropped visualization block with malformed JSON")
            return []
        spec = validate_spec(data)
        if not spec:
            return []
        self.visuals.append(spec)
        marker = MARKER.format(n=len(self.visuals) - 1)
        # The spec goes out before its marker so the UI already holds it when the marker renders.
        return [("viz", spec), ("text", f"\n\n{marker}\n\n")]

    def _finish_board(self) -> List[Tuple[str, Any]]:
        items, self._items, self._board = self._items, [], None
        return [("board", items)] if items else []

    def feed(self, chunk: str) -> List[Tuple[str, Any]]:
        """Returns an ordered list of ("text", str), ("viz", spec) and ("board", items) events."""
        self._buf += chunk
        events: List[Tuple[str, Any]] = []
        while True:
            if self._board:
                end = self._buf.find("```")
                # Keep a trailing backtick or two back: they may be the start of the closing fence.
                cut = end if end >= 0 else len(self._buf) - (len(self._buf) - len(self._buf.rstrip("`")))
                self._items.extend(self._board.feed(self._buf[:cut]))
                self._buf = self._buf[cut:]
                if end < 0:
                    return events
                self._buf = self._buf[3:]
                events.extend(self._finish_board())
                events.append(("text", "\n\n"))  # prose on either side of the block stays separate paragraphs
                continue
            if self._in_block:
                end = self._buf.find("```")
                if end < 0:
                    return events  # keep buffering the block
                body, self._buf = self._buf[:end], self._buf[end + 3:]
                events.extend(self._finish_block(body))
                continue
            match = _FENCE_OPEN.search(self._buf)
            if match:
                before, self._buf = self._buf[:match.start()], self._buf[match.end():]
                if before:
                    events.append(("text", before))
                if match.group(1) == "board":
                    self._board = ItemScanner()
                else:
                    self._in_block = True
                continue
            # Emit what cannot still become a fence opener: hold back any suffix that is a prefix
            # of "```viz...\n" (the fence may arrive split across tokens).
            safe = len(self._buf)
            max_hold = min(len(self._buf), max(len(w) for w in _FENCE_WORDS) + 8)
            for k in range(max_hold, 0, -1):
                suffix = self._buf[-k:]
                tick = suffix.find("`")
                if tick < 0 or "\n" in suffix[tick:]:
                    continue
                candidate = suffix[tick:].rstrip()
                if any(word.startswith(candidate) for word in _FENCE_WORDS):
                    safe = len(self._buf) - (k - tick)
                    break
            if safe > 0:
                events.append(("text", self._buf[:safe]))
                self._buf = self._buf[safe:]
            return events

    def flush(self) -> List[Tuple[str, Any]]:
        """End of stream: close an unterminated block (the model may omit the final fence)."""
        events: List[Tuple[str, Any]] = []
        if self._board:
            events.extend(self._finish_board())
            self._buf = ""
        elif self._in_block:
            events.extend(self._finish_block(self._buf))
            self._buf = ""
        elif self._buf:
            events.append(("text", self._buf))
            self._buf = ""
        return events


def strip_markers(text: str) -> str:
    """Lesson text without visual markers (for contexts that cannot show them, e.g. prompts)."""
    return MARKER_RE.sub("", text or "").strip()


# --------------------------------------------------------------------------- prompting
VISUALIZATION_GUIDE = """
=== INTERACTIVE VISUALS ===
The board is your everyday tool. When the student would learn more by exploring something themselves, you can also
show ONE interactive visual: a graph with sliders, a movable geometric figure, a physics or sorting simulation, a 3D
scene, or a large flowchart. It opens on its own page of the board, so put it at the END of your explanation, at most
one per turn, and never to repeat something you have already sketched on the board. Like board blocks it is data, never read aloud.

Append a fenced block, exactly like:

```viz
{"renderer": "svg", "title": "...", "description": "...", "config": {...}}
```

Strict rules:
- The block contains ONE JSON object, nothing else. Never write code, HTML or scripts.
- Mention the visual naturally in your prose ("Take a look at the diagram of...").
- Keep it simple and clearly labelled; prefer a few well-chosen elements over clutter.
- Optional top-level "steps": [{"title", "description", "highlight": ["elementId"]}] turns the
  visual into a step-by-step walkthrough the student clicks through (great for processes).

Renderers and their "config":

1. "svg" - labelled concept diagrams on a 100x60 canvas (x right, y down).
   config.elements: list of shapes, each with an "id" and a "tooltip" (shown when the student taps it):
   {"id":"sun","type":"circle","cx":15,"cy":12,"r":6,"color":"amber","label":"Sun","tooltip":"..."}
   {"id":"a1","type":"arrow","x1":20,"y1":15,"x2":45,"y2":28,"color":"gray","label":"light"}
   Types: rect(x,y,width,height), circle(cx,cy,r), ellipse(cx,cy,rx,ry), line/arrow(x1,y1,x2,y2),
   polygon(points:[[x,y],...]), text(x,y,text). Colors: blue, navy, amber, green, red, purple,
   teal, gray, brown, white. Use steps+highlight to walk through processes (photosynthesis,
   digestion, data flow...).

2. "mermaid" - flowcharts, sequence/class/ER diagrams, mind maps, timelines.
   config.code: Mermaid source, e.g. "flowchart TD\\n  A[Start] --> B{x > 5?}\\n  B -->|yes| C[...]".

3. "jsxgraph" - interactive coordinate geometry and function graphs.
   config: {"bounds":[xmin,xmax,ymin,ymax], "elements":[...]}. Element types:
   point(x,y, draggable:true to let the student move it), segment/line/vector(from,to: [x,y] or a
   point id), circle(center,radius), polygon(points:[ids or coords]), angle(points:[A,B,C] ids),
   functiongraph(expression using x and any slider ids, e.g. "a*x^2+b"),
   slider(id,min,max,value,label) so the student changes a value and watches the graph update,
   text(x,y,text). Example: a draggable triangle = three draggable points + polygon + angles.

4. "simulation" - interactive experiments (p5). config: {"template": name, "params": {...}}.
   Templates and their main params (the student gets sliders for them):
   - "projectile": speed, angle, gravity        - "pendulum": length, gravity, damping
   - "gravity_balls": gravity, elasticity, count - "waves": amplitude, frequency, speed
   - "sorting": variant "bubble"|"selection"|"insertion", data: [numbers to sort]
   - "circuit": voltage, resistance (a simple series circuit: current responds)

5. "three" - 3D scenes. config.template one of:
   - "molecule": atoms:[{"element":"O","x":0,"y":0,"z":0},...], bonds:[[0,1],...]
   - "solar_system": bodies:[{"name":"Earth","radius":1,"distance":10,"speed":1,"color":"blue"},...]
   - "shapes": shapes:[{"type":"cube","size":2,"position":[0,0,0],"color":"teal","label":"..."}]

A block that does not follow these schemas is discarded, so follow them exactly.
=== END INTERACTIVE VISUALS ===
"""
