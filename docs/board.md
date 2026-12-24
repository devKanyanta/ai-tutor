# The Board

While it teaches, the tutor writes and draws on a chalk board: titles and notes, worked maths, labelled
sketches, graphs, and marks on what is already there. Drawings appear stroke by stroke, in step with the
explanation, in both text and voice lessons. The tutor's words sit in a panel under the board.

The board is made of **data, not pictures or code**. The model sends small instructions ("write this", "arrow
from here to there"); trusted components draw them.

## What the tutor can do

| `op`     | What it does | Main fields |
|----------|--------------|-------------|
| `write`  | A title, note or bullet in the writing column | `text`, `style`, `color` |
| `math`   | A line of LaTeX (KaTeX, with `\ce{…}` for chemistry) | `latex`, `color` |
| `draw`   | A line, arrow, curve, rectangle, circle, ellipse, polygon or loose label | `shape`, `points` or `x y w h`, `label`, `fill`, `dashed` |
| `icon`   | A simple line drawing (sun, leaf, server…) | `name`, `x`, `y`, `size`, `label` |
| `plot`   | A graph with axes | `exprs`, `range`, `points` |
| `mark`   | Underline, circle, box, cross out or point at something already drawn | `target`, `kind` |
| `erase`  | Rub something out | `target` |
| `page`   | Turn to a clean page | |
| `figure` | An interactive visual on a page of its own ([visualizations](visualizations.md)). Added by the server, not the model | `viz` |

Sketches (`draw`, `icon`) use a 0–100 square, with y going down. The writing column lays itself out, so the model never
positions text. Every item has an `id`, which `mark` and `erase` refer to, including in later replies.

## How it works

1. **Prompting** (`backend/app/tutor/board.py`). `TEXT_GUIDE` / `VOICE_GUIDE` explain the board, the prompt
   includes a summary of what is on it now, and `text_nudge` / `voice_nudge` ask for board work on the Learn,
   Practice and Recap steps.
2. **Text lessons.** The model puts ```` ```board ```` blocks (one JSON object per line) in its reply.
   `VizStreamFilter` takes them out of the stream, and each valid item is sent as `{"type": "board", "item": {…}}`.
3. **Voice lessons.** The model calls the `draw_on_board` tool. Items go down the same WebSocket as the audio, and
   the browser holds each one until the voice reaches that point.
4. **State.** `BoardState` keeps ids unique, resolves targets and decides page turns: a new sketch or title in a
   new reply starts a clean page, unless the item says `"add": true`, the tutor has just pointed at the current drawing, or it
   only adds arrows and lines. A new lesson always starts on a clean page.
5. **Saving.** Items are stored with the message in `messages.board` (migration `0003_message_board`). `at` is how
   far into the reply's words each item was drawn. A voice reply that is cut short is saved too.
6. **Drawing** (`frontend/src/components/board/`). `validate.ts` checks every item again, `pages.ts` lays out the
   pages, `sketch.ts` turns shapes into hand-drawn strokes, `usePlayback.ts` draws one item at a time.

Students can flip through pages, replay a page being drawn, and open the board full screen. With "reduce motion"
on, everything appears at once. Screen readers get a text description of each item.

## Things to know before changing it

- **`draw_on_board` must stay `BLOCKING`.** With the non-blocking modes, Gemini 3.8 Live ended its turn after drawing
  and never spoke. Blocking adds no audible gap. The same goes for `search_curriculum`.
- **The tool's reply matters.** `after_drawing` points the model back to its script; without it, the voice model
  sometimes drew, said one line and skipped to its question.
- **The model's LaTeX is often under-escaped** (`"\frac"` in JSON is a form feed). `ItemScanner` repairs it.
- **A bad item is skipped, never an error.** The lesson carries on without it.

## Limits and safety

- Unknown fields are dropped, coordinates clamped, text and item counts capped. See the constants at the top of `board.py`.
- LaTeX is rendered with `trust: false`; links, images, HTML and macro definitions are refused.
- Graph expressions are compiled by the whitelist parser in `viz/expr.ts`. Nothing is evaluated as code.
- Students cannot draw on the board, and pictures from uploaded PDFs are not shown on it.

## Adding an icon

1. Add the [Lucide](https://lucide.dev) name to `ICONS` in `board.py`.
2. Add it to `frontend/scripts/build-board-icons.mjs` and run `node scripts/build-board-icons.mjs` from `frontend/`.

`test_board.py` fails if the two lists differ.

## Tests

`backend/tests/test_board.py` covers parsing, state and both lesson engines.
`frontend/src/components/board/board.test.ts` covers validation, page layout, drawing and timing helpers.
