# Visualization Engine

The AI tutor can teach with programmatic visuals alongside its explanations: labelled diagrams,
flowcharts, interactive geometry and function graphs, physics/CS simulations, and 3D scenes.
Everything is rendered from **declarative data** by trusted components — no AI-generated images,
and no AI-generated code is ever executed.

These are the interactive visuals. For everyday writing, maths and sketches the tutor uses [the board](board.md).

## How it works, end to end

1. **Prompting.** For text lessons, the engine appends `VISUALIZATION_GUIDE`
   (`backend/app/tutor/visuals.py`) to the tutor prompt. It tells the model it *may* add a
   fenced block to its normal markdown answer when a picture would genuinely help:

   ````
   Take a look at this diagram of the process.

   ```viz
   {"renderer": "svg", "title": "…", "config": {…}}
   ```
   ````

2. **Stream extraction.** `VizStreamFilter` (same file) sits on the Gemini token stream inside
   `TutorEngine.stream_response`. Prose passes straight through as `token` SSE events; a
   ```viz fence is held back, parsed and validated. A valid block becomes:
   - a `[[viz:N]]` marker in the message text (its own markdown block), and
   - a `{"type": "visualization", "index": N, "spec": {…}}` SSE event.

   Malformed JSON, unknown renderers, or anything over the limits is dropped silently — the
   lesson text continues unharmed. At most `MAX_VISUALS_PER_MESSAGE` (3) visuals per turn.

3. **Persistence.** Validated specs are stored as JSON in the new `messages.visuals` column
   (Alembic migration `0002_message_visuals`), so visuals survive page reloads: the
   `/chat/history` endpoint returns them with each message.

4. **Rendering.** The frontend (`frontend/src/components/viz/`) re-validates every spec
   (`validate.ts`), and each visual gets a page of its own on [the board](board.md), rendered by
   `VisualizationCard`, which looks up the renderer in the registry.

## Supported renderers

| Renderer     | Library    | Used for | Interactivity |
|--------------|-----------|----------|---------------|
| `svg`        | plain SVG (no library) | Labelled concept diagrams (photosynthesis, digestion, data flow) on a fixed 100×60 canvas | Tap/hover a part for its explanation; steps highlight elements |
| `mermaid`    | mermaid   | Flowcharts, sequence/class/ER diagrams, mind maps, timelines | Static diagram |
| `jsxgraph`   | jsxgraph  | Coordinate geometry, function graphs, vectors, angles | Draggable points, sliders bound to function parameters, live angles |
| `simulation` | p5.js     | Experiments: `projectile`, `pendulum`, `gravity_balls`, `waves`, `sorting`, `circuit` | Parameter sliders, play/pause/reset, real-time updates |
| `three`      | three.js  | 3D: `molecule`, `solar_system`, `shapes` | Drag to rotate, scroll to zoom, animated orbits |

Every library is **lazy-loaded** (dynamic import + its own Vite chunk), so text-only lessons
download none of them.

### Subjects covered by the current templates

- **Biology / processes** — `svg` step-by-step diagrams with highlights and tap-to-explain.
- **Mathematics** — `jsxgraph`: draggable triangles with live angles, `a*x^2+b` graphs driven by sliders.
- **Physics** — `simulation`: projectile motion, pendulum, gravity/elasticity, waves, series circuit (Ohm's law).
- **Chemistry** — `three` molecules (CPK colors, bonds).
- **Computer science** — `mermaid` flowcharts plus `simulation: sorting` (bubble/selection/insertion, step-by-step).
- **Astronomy / geometry** — `three` solar systems and labelled 3D shapes.

## The spec schema (what the AI produces)

Top level (validated by `VisualizationSpec` in `backend/app/tutor/visuals.py`):

```json
{
  "renderer": "svg | mermaid | jsxgraph | simulation | three",
  "title": "≤120 chars",
  "description": "≤500 chars",
  "steps": [{ "title": "…", "description": "…", "highlight": ["elementId"] }],
  "config": { "…renderer-specific…" }
}
```

`steps` (≤12) turns any visual into a click-through walkthrough with prev/next/play/reset;
`highlight` dims everything except the named element ids (svg and jsxgraph).

### Examples the tutor can produce

**SVG diagram (biology):**
```json
{"renderer": "svg", "title": "Photosynthesis", "config": {"elements": [
  {"id": "sun", "type": "circle", "cx": 15, "cy": 10, "r": 6, "color": "amber", "label": "Sun",
   "tooltip": "Light energy drives the whole process"},
  {"id": "leaf", "type": "ellipse", "cx": 55, "cy": 30, "rx": 14, "ry": 7, "color": "green", "label": "Leaf"},
  {"id": "light", "type": "arrow", "x1": 20, "y1": 13, "x2": 45, "y2": 26, "color": "gray", "label": "sunlight"}
 ]},
 "steps": [{"title": "Sunlight reaches the plant", "description": "The leaves absorb light.", "highlight": ["sun", "light"]}]}
```

**Interactive geometry (maths):**
```json
{"renderer": "jsxgraph", "title": "Angles of a triangle", "config": {
  "bounds": [-1, 9, -1, 7],
  "elements": [
    {"type": "point", "id": "A", "x": 1, "y": 1, "draggable": true},
    {"type": "point", "id": "B", "x": 7, "y": 1, "draggable": true},
    {"type": "point", "id": "C", "x": 4, "y": 5, "draggable": true},
    {"type": "polygon", "points": ["A", "B", "C"], "color": "blue"},
    {"type": "angle", "points": ["B", "A", "C"]},
    {"type": "angle", "points": ["C", "B", "A"]},
    {"type": "angle", "points": ["A", "C", "B"]}
  ]}}
```

**Function graph with a slider:**
```json
{"renderer": "jsxgraph", "config": {"bounds": [-5, 5, -2, 10], "elements": [
  {"type": "slider", "id": "a", "min": -3, "max": 3, "value": 1, "label": "a"},
  {"type": "functiongraph", "expression": "a*x^2", "color": "teal"}]}}
```

**Physics experiment:**
```json
{"renderer": "simulation", "title": "Projectile motion",
 "config": {"template": "projectile", "params": {"speed": 30, "angle": 45, "gravity": 9.8}}}
```

**Sorting algorithm (CS):**
```json
{"renderer": "simulation", "config": {"template": "sorting", "variant": "bubble",
 "data": [7, 2, 9, 4, 11, 1, 8]}}
```

**Molecule (chemistry):**
```json
{"renderer": "three", "title": "Water", "config": {"template": "molecule",
 "atoms": [{"element": "O", "x": 0, "y": 0, "z": 0},
            {"element": "H", "x": 0.96, "y": 0, "z": 0},
            {"element": "H", "x": -0.24, "y": 0.93, "z": 0}],
 "bonds": [[0, 1], [0, 2]]}}
```

**Flowchart:**
```json
{"renderer": "mermaid", "config": {"code": "flowchart TD\n  A[Start] --> B{n > 1?}\n  B -->|yes| C[n = n - 1]\n  C --> B\n  B -->|no| D[Done]"}}
```

## Security and validation rules

- **No code execution.** The model only produces declarative JSON. p5 and three render
  *trusted templates* that accept validated numeric parameters; there is no path from AI output
  to `eval`, `Function`, injected HTML or script loading.
- **Double validation.** Backend: strict Pydantic schemas (unknown renderers/templates rejected,
  unknown fields stripped, strings clipped, coordinates clamped to ±10 000 and must be finite,
  element/step/atom counts capped). Frontend: `validate.ts` re-checks everything it renders,
  including history data.
- **Math expressions** (`functiongraph`) are restricted to a safe charset on the backend and
  compiled by a whitelist-only recursive-descent parser on the frontend (`expr.ts`) — numbers,
  variables, arithmetic and a fixed set of math functions. `alert(1)` fails to compile.
- **Mermaid** runs with `securityLevel: "strict"`; the backend additionally rejects
  script/javascript:/event-handler content and strips `click`, callback and `%%{…}%%` lines.
- **SVG** is built from a fixed element vocabulary (rect, circle, ellipse, line, arrow, polygon,
  text) with a fixed attribute set and a named color palette — never raw markup.
- **Resource hygiene.** Libraries load lazily; p5 instances are `remove()`d, Three.js
  geometries/materials/renderer disposed and RAF loops cancelled on unmount; sorting playback is
  capped at 600 frames; every visual sits inside an error boundary so a failure can never break
  the lesson.
- Note: jsxgraph bundles its JessieCode parser which contains an `eval` *inside the library*;
  we never use JessieCode — expressions go through our own parser and are passed as compiled
  JS functions.

## How to extend

**Add a renderer**
1. Backend: add a config model + entry in `_CONFIG_MODELS` and document it in
   `VISUALIZATION_GUIDE` (`backend/app/tutor/visuals.py`).
2. Frontend: add the type to `viz/types.ts`, a check in `validate.ts`, a component in
   `viz/renderers/` taking `RendererProps`, and one entry in `viz/registry.ts`.
3. Add tests in `backend/tests/test_visuals.py` and `frontend/src/components/viz/viz.test.ts`.

**Add a simulation template** (new experiment)
1. Frontend: add `{ params, sketch }` to `viz/renderers/p5templates.ts` (parameters declare
   their ranges; the sketch reads live state via `get()`).
2. Backend: add the name to `SimulationConfig.template` / `SIM_TEMPLATES` and to the guide.

**Introduce a new subject**
Usually no code is needed — pick the fitting renderer(s) and, if the subject benefits from a
dedicated experiment (e.g. titration for chemistry), add one simulation template as above. The
prompt guide's wording ("when a picture would genuinely help") already lets the model use the
existing renderers for any subject.

## Limitations

- **Voice lessons** stream live audio (Gemini Live) and cannot emit JSON blocks, so these interactive
  visuals appear in text lessons only; markers are stripped from voice prompt history. The tutor
  does write, sketch and plot graphs on [the board](board.md) in voice lessons.
- Mermaid diagrams are static (no step highlighting).
- The p5/three template set is intentionally small and curated; broaden it template by template
  rather than accepting free-form drawing instructions.

## Dependencies added

Frontend: `mermaid`, `jsxgraph`, `p5`, `three` (+ dev: `@types/p5`, `@types/three`, `vitest`).
Backend: none (pydantic was already in use).
