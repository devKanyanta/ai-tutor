# Socratic: an AI tutor for every course

**Free trial.** Sign up, upload one course file, and get a dedicated AI tutor that teaches the whole course, one lesson at a time, by voice or text. The tutor teaches only from your file, remembers where you stopped, and shows exactly how far through the course you are. The trial has daily limits (below); the final version is still being built and trial users will be told by email when it is released.

> **One tutor, one course file.** Each tutor is built from a single file, and students have no way to add more. Nothing is shared between tutors, so a Chemistry tutor never answers from the History notes. For another subject, create another tutor.

---

## Contents

- [Screenshots](#screenshots)
- [What it does](#what-it-does)
- [How a lesson works](#how-a-lesson-works)
- [Quick start](#quick-start)
- [Using the app](#using-the-app)
- [Configuration](#configuration)
- [Project layout](#project-layout)
- [API overview](#api-overview)
- [Tests](#tests)
- [Deployment](#deployment)
- [Known limitations](#known-limitations)

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/lesson-board.png" alt="A biology lesson: the tutor has drawn the sun, a leaf and a drop of water joined by labelled arrows, with its explanation underneath" width="900">
</p>

*A lesson. The student asked for a picture of a plant making food, and the tutor draws it while explaining.*

<p align="center">
  <img src="docs/screenshots/lesson-progress.png" alt="An economics lesson with the course outline open, showing three lessons and a percentage for each" width="900">
</p>

*The course outline. Each lesson has its own percentage, and any of them can be opened.*

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/tutor-picker.png" alt="Student tutor picker with a progress bar on each course"></td>
    <td width="50%"><img src="docs/screenshots/study-notes.png" alt="Study notes: the key ideas of a finished economics lesson, with a button to print them"></td>
  </tr>
  <tr>
    <td><em>Students choose a tutor; each course shows how far they are through it.</em></td>
    <td><em>Study notes build up as lessons are taught, ready to print.</em></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/studio.png" alt="Instructor studio for one tutor: metrics, course outline editor, uploads and materials"></td>
    <td width="50%"><img src="docs/screenshots/upload-order.png" alt="Put these in teaching order: reorder files before they are processed"></td>
  </tr>
  <tr>
    <td><em>The instructor studio for one tutor: usage, course outline, uploads and materials.</em></td>
    <td><em>Instructors put several files in teaching order before anything is processed.</em></td>
  </tr>
</table>

The people, courses and numbers in the screenshots are made up.

---


## What it does

### The free trial
- **Students only.** There is no instructor sign-up for now. Anyone can create an account and **create a tutor from their own notes** (PDF, Word, TXT, Markdown, CSV, a scan, or a photo of a page).
- **Always "Socratic".** Every trial tutor is named Socratic; the required **subject** tells your tutors apart.
- **One file per tutor.** Mixing materials makes for a worse tutor, so the upload form takes exactly one file and the API offers no way to attach another. To change the material, delete the tutor and create a new one.
- **Private.** A tutor you create is visible only to you.
- **Limits** (all configurable, see [Configuration](#configuration)): 2 tutors per student, 5 MB per file, 40 tutor replies per day and 10 minutes of live voice per day (resets at midnight UTC). A failed upload does not use up a tutor slot.
- **Told up front.** The tutor picker and the account page show what is left of today's allowance. The picker also says the final version is coming and users will be emailed (at their account address) when it is out. When a limit is hit the student gets a clear message instead of an error.
- The instructor studio (`/studio`, admin password) still exists for the operator but is no longer linked from the site.

### For students
- **Accounts and saved progress.** Sign up or sign in before reaching any tutor. Progress is stored on the account, so it follows you across devices.
- **An account page.** Change your name, email or password, sign out other devices, download everything held about you, or delete the account and all its data. A forgotten password is reset by an emailed link, or by a link the operator makes when email isn't set up.
- **Study notes.** Every lesson leaves notes behind: its key ideas, the tutor's boards and the takeaways, for as much as has been taught. Read them at `/notes`, print them or save them as a PDF, and jump back into any lesson.
- **Any lesson, any time.** The outline is clickable: go back over a finished lesson, skip ahead or restart one. Leaving a lesson half done asks first.
- **Nothing lost when something fails.** If the AI service is busy or the connection drops, the student sees what happened and a **Try again** button. A failed reply costs no allowance and never skips a step.
- **Create or pick a tutor, then just learn.** The tutor opens every session itself: it starts lesson 1, or resumes exactly where you stopped, and moves to the next lesson when one is done. It never asks "what topic do you want?".
- **Percentage progress.** Every lesson has its own percentage that updates as you go, not only when the lesson ends. The header shows "Lesson 3 of 8 · 45%", the outline shows each lesson's percentage plus an overall bar, and the tutor picker shows each course's completion.
- **Detailed, unhurried teaching.** Each lesson is planned to cover everything in its notes, one point at a time, with a check question after each. A point is explained at length (terms, reasoning, every step and example) rather than summarised.
- **Honest feedback.** When an answer is wrong, the tutor says so, explains why, gives the correct answer with its reasoning, and offers to go over it again.
- **Breaks and ending early.** Say "let's take a break" or "I want to end the lesson" at any time (or press the buttons). Your place is saved; say "I'm back" to continue.
- **Voice or text.** Hands-free voice lessons (Gemini Live) with interruption, a board that follows the audio, and Normal / Relaxed / Slow pacing. Text chat streams token by token with Markdown, code and LaTeX math.
- **A board, like a real teacher.** While it explains, by voice or text, the tutor writes, works through maths, sketches labelled diagrams, plots graphs and marks up what is already there, stroke by stroke. Students can flip back through pages, replay a drawing or go full screen. See [docs/board.md](docs/board.md).
- **Visual, interactive teaching.** In text lessons the tutor can add programmatic visuals to its explanations: labelled diagrams you can tap for explanations, flowcharts, draggable geometry and function graphs with sliders, physics and algorithm simulations, and 3D molecules/scenes — all declarative data rendered by trusted components (never AI-generated images or code). See [docs/visualizations.md](docs/visualizations.md).

### For the operator (instructor studio)
- **Many specialised tutors.** Create as many as you like, each with a name, subject, description and optional teaching guidance.
- **Upload in teaching order.** Add PDF, Word, text, Markdown or CSV files. When you add several at once you first put them in order (up and down buttons), and nothing is processed until you confirm, so lessons come out in the order you teach.
- **Course outline editor.** Each file is divided into lessons by topic, with real names ("Supply and Demand", not "Part 2"). Rename and reorder them whenever you like.
- **Metrics.** Usage numbers and satisfaction, per tutor or for all tutors together.
- **Students.** Who signed up, when they were last active and how far they have got. Search, download a spreadsheet, or make a password reset link for someone.
- **Feedback.** Every thumbs up or down with the student's comment and the reply it was about.

### Guardrails
- **Grounded in your material.** Retrieval is filtered to the current tutor's documents. Out-of-scope questions are detected and redirected back to the course.
- **Subject matter only.** Title pages, university and course names, instructor names, page headers and numbers are ignored: the tutor never teaches or quizzes on them.
- **Accounts are protected.** Repeated wrong passwords and mass sign-ups are slowed down, sessions can be ended everywhere, the example admin password only works on the server itself, and pages are sent with strict security headers and a content security policy.
- **Safe by default.** Prompt-injection attempts ("ignore previous instructions") are refused and personal data (emails, phone numbers, SSNs) is anonymised before anything is stored.

---

## How a lesson works

```
documents ──► chunks + embeddings (per tutor) ──► course outline (lessons by topic)
                                                          │
student opens tutor ──► next unfinished lesson ──► planner reads that lesson's notes
                                                          │
        Warm-up ──► Learn (one point at a time) ──► Practice ──► Recap ──► next lesson
```

1. **Ingest.** Uploaded files are parsed (scans and photos are read by Gemini), split into overlapping chunks and embedded with Gemini. Vectors are stored with the tutor's id.
2. **Outline.** Gemini divides each file into lessons by topic and names them. If it can't, the file becomes one lesson, or several equal parts when it is long. Instructors can rename and reorder them.
3. **Plan.** For each lesson, a planner reads the lesson's notes and produces a plan: hook and roadmap, a list of points (each tied to the exact excerpts it must teach), check questions, practice tasks and takeaways. Every excerpt of subject matter is assigned to a point, so nothing is skipped.
4. **Teach.** The lesson engine moves through the plan one step per student turn, giving the model a directive for each step plus the exact notes for that point. It holds and re-teaches if the student is stuck, answers side questions without losing its place, and pauses for breaks. Text and voice use the same engine.
5. **Track.** After each step the lesson's percentage is saved (steps done out of total steps; completed lessons are 100%). Overall course progress is the average across lessons.

---

## Quick start

**Requirements:** Python 3.12+ (the Docker image uses 3.12), Node 22+ (the Docker image uses 22), PostgreSQL 14+, and a [Google Gemini API key](https://aistudio.google.com/apikey).

### 1. Backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

createdb ai_tutor              # PostgreSQL 14+; the tables are created automatically on startup
cp ../.env.example .env        # then set GEMINI_API_KEY, DATABASE_URL and the admin values
uvicorn app.main:app --host 0.0.0.0 --port 8006 --reload
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api` (including the voice WebSocket) to the backend on port 8006.

Voice lessons need microphone permission and a secure origin. `localhost` works locally; deployed sites must use HTTPS.

---

## Using the app

1. **Student:** open the app, click **Try it free**, sign up, then **Create a tutor from my notes** (a subject plus one file). The lesson starts by itself. Use the header to see the outline, switch lesson or take a break; the menu has your study notes, restarting and ending the lesson.
2. **Operator (optional):** open `/studio` (not linked from the site) and sign in with `ADMIN_PASSWORD` to create shared tutors with several documents, order them and edit the outline. Shared tutors appear for every student alongside their own.

Routes: `/` home, `/learn` your tutors (a lesson: `?tutor=<id>`), `/notes?tutor=<id>` study notes, `/account`, `/forgot` and `/reset` passwords, `/contact`, `/privacy`, `/terms`, `/studio` operator portal.

---

## Configuration

All settings are environment variables, or entries in `backend/.env`.

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string, e.g. `postgresql+psycopg://user:password@localhost:5432/ai_tutor`. Defaults to the local socket database `ai_tutor`. |
| `TRIAL_MAX_TUTORS` / `TRIAL_MAX_UPLOAD_MB` / `TRIAL_DAILY_TURNS` / `TRIAL_DAILY_VOICE_MINUTES` | No | Free-trial limits per student. Defaults 2 / 5 / 40 / 10. |
| `TRIAL_EXEMPT_EMAILS` | No | Comma-separated emails of accounts without trial limits, such as your own for testing. Create the account before you list it, because sign-up doesn't verify addresses. |
| `GEMINI_API_KEY` | Yes | Gemini key for answers, planning, embeddings and voice. Without it the app runs in offline mode (no AI replies, no voice). |
| `ADMIN_PASSWORD` | **Yes in production** | Instructor portal password. While the default `admin123` is in use, the studio only opens from the server itself. |
| `ADMIN_TOKEN` | **Yes in production** | Secret bearer token issued after instructor login. Use a long random string: `openssl rand -hex 32`. |
| `CORS_ORIGINS` | No | Comma-separated allowed origins. Only needed if the frontend is on a different domain than the backend. Default `*`. |
| `GEMINI_MODEL` / `GEMINI_LIVE_MODEL` / `EMBEDDING_MODEL` | No | Override the default models. |
| `FRONTEND_DIST` | No | Path to the built frontend. Defaults to `frontend/dist`. |
| `PUBLIC_URL` / `SMTP_HOST` / `EMAIL_FROM` | No | All three together turn on password reset emails: the site's address, your mail server and the sender. Without them the operator makes reset links in the studio. |
| `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` | No | Mail server details. Port 587 (STARTTLS, default) or 465 (TLS). |
| `VITE_SITE_URL` | No | The site's address, read when the **frontend is built**, so links shared on WhatsApp or Facebook show a preview image. The CI workflow takes it from the `SITE_URL` variable. |

The server logs a warning at startup if the default admin credentials are still in use.

Retrieval and chunking defaults (chunk size, overlap, top-k, similarity threshold) are in `backend/app/core/config.py`.

---

## Project layout

```
backend/
  app/
    main.py              FastAPI app, startup migrations, serves the built frontend
    api/                 auth.py (accounts) · chat.py (student chat, SSE, voice WebSocket)
                         admin.py (tutors, documents, outline, metrics) · health.py
    core/                config.py · auth.py (passwords, tokens) · security.py (guardrails, PII)
                         ratelimit.py · mailer.py · headers.py (security headers) · gemini.py (retries)
    db/                  database.py (PostgreSQL via SQLAlchemy) · tables.py (schema) · models.py (request/response models)
  alembic/               database migrations (run automatically at startup)
  scripts/               migrate_sqlite_to_postgres.py (one-off import of the old tutor.db)
    ingestion/           parsers.py · scans.py (photos, scanned PDFs) · chunker.py · outline.py (lessons by topic) · pipeline.py
    rag/                 vector_store.py (NumPy cosine search, per-tutor filter) · retriever.py
    tutor/
      lesson.py          planner, lesson state machine, directives, breaks/end, progress hooks
      course.py          course outline and per-student progress
      board.py           what the tutor may write and draw, page turns
      visuals.py         interactive visuals: schemas and extraction from replies
      notes.py           study notes built from the lessons taught so far
      engine.py          streaming responses
      memory.py          sessions and messages
      prompts.py         tutor persona and spoken-style rules
  tests/                 one file per area; fakes.py stands in for Gemini
frontend/src/
  components/            site/ (public pages) · auth/ · account/ · tutors/ (picker) · trial/ · notes/
                         lesson/ (page, voice, progress) · board/ (the drawn board) · viz/ (interactive visuals)
                         admin/ (studio: tutors, documents, outline, students, feedback)
  services/api.ts        all HTTP calls (student calls add the bearer token)
  router.tsx             small router and page titles
```

**Stack:** FastAPI, Uvicorn, PostgreSQL (SQLAlchemy + Alembic), NumPy, Google Gemini (`google-genai`), PyPDF, python-docx on the backend; React 19, TypeScript, Vite, Tailwind CSS v4, KaTeX, React Markdown on the frontend.

---

## API overview

Student endpoints require `Authorization: Bearer <token>` from sign-in; instructor endpoints require the admin token.

| Area | Endpoints |
|---|---|
| Accounts | `POST /api/auth/signup`, `/login`, `/logout`, `/logout-others`, `/forgot`, `/reset`, `/password`, `/delete`, `GET` and `PATCH /api/auth/me`, `GET /api/auth/export` |
| Tutors and course | `GET /api/chat/tutors`, `/tutors/{id}`, `/tutors/{id}/course`, `/tutors/{id}/notes` |
| Sessions | `POST /api/chat/session/new`, `POST /api/chat/open` (tutor speaks first; `lesson_id` picks a lesson), `POST /api/chat/stream`, `GET /api/chat/session/{id}/state`, `POST /api/chat/session/{id}/lesson/reset`, `GET /api/chat/history/{id}`, `POST /api/chat/feedback` |
| Voice | WebSocket `/api/chat/voice/{session_id}`, with the token as a subprotocol (`?token=…` still works) |
| Trial | `GET /api/trial/status`, `POST /api/trial/tutors` (multipart: name, subject, one file), `DELETE /api/trial/tutors/{id}` |
| Operator | `POST /api/admin/login`, `/api/admin/tutors` (CRUD), `/tutors/{id}/lessons` (order and titles), `/documents` (upload, batch upload, update, delete), `/metrics`, `/students` (also `.csv` and `/{id}/reset-link`), `/feedback` |
| Health | `GET /api/health` |

FastAPI's interactive docs are at `/docs` when the server is running.

---

## Tests

```bash
cd backend
source venv/bin/activate
python -m pytest -q
```

Tests run against their own PostgreSQL database (`ai_tutor_test` by default; create it with `createdb ai_tutor_test`, or point `TEST_DATABASE_URL` elsewhere). Uploads and the vector index go to a temporary folder, so your own data is never touched.

Almost everything runs without Gemini. Only `tests/test_api_integration.py` calls it for real, using your key from `.env`; leave it out with `--ignore=tests/test_api_integration.py`, which is what CI does before a deploy.

Frontend unit tests, lint, type-check and production build:

```bash
cd frontend
npm test
npm run lint
npm run build
```

---

## Deployment

The backend serves the built frontend itself, so the whole app is **one service on one port (8006)** under one domain. Data lives in two places that must both be backed up: the **PostgreSQL database**, and `backend/data/` (uploaded files and the vector index). Docker Compose runs Postgres for you; otherwise point `DATABASE_URL` at your own server. Migrations run automatically on every start.

### Option A: Docker (recommended)

```bash
cp .env.example .env     # set GEMINI_API_KEY, POSTGRES_PASSWORD, ADMIN_PASSWORD, ADMIN_TOKEN
docker compose up -d --build
```

The app is now on `http://localhost:8006`. Data persists in the `pg-data` (database) and `tutor-data` (files, vector index) volumes. Update with `git pull && docker compose up -d --build`.

### Option B: A Linux server without Docker

```bash
# Build the frontend once
cd frontend && npm ci && npm run build && cd ..

# Install and run the backend
cd backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp ../.env.example .env   # edit values
uvicorn app.main:app --host 127.0.0.1 --port 8006 --proxy-headers
```

Run it under systemd so it restarts automatically (`/etc/systemd/system/ai-tutor.service`):

```ini
[Unit]
Description=AI Tutor
After=network.target

[Service]
WorkingDirectory=/opt/ai-tutor/backend
EnvironmentFile=/opt/ai-tutor/backend/.env
ExecStart=/opt/ai-tutor/backend/venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8006 --proxy-headers
Restart=always
User=aitutor

[Install]
WantedBy=multi-user.target
```

`sudo systemctl enable --now ai-tutor`

### HTTPS and a domain (required for voice lessons)

Browsers only allow the microphone on HTTPS. Put a reverse proxy in front of port 8006. The simplest is **Caddy**, which gets and renews certificates automatically:

```
tutor.example.com {
    reverse_proxy 127.0.0.1:8006
}
```

For **nginx**, make sure WebSocket upgrades and streaming are enabled (chat uses Server-Sent Events and voice uses WebSockets):

```nginx
location / {
    proxy_pass http://127.0.0.1:8006;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;        # lets chat replies stream token by token
    proxy_read_timeout 3600s;   # keeps voice lessons connected
    client_max_body_size 50m;   # curriculum uploads
}
```

### Managed platforms (Render, Railway, Fly.io, etc.)

Deploy the repository using the included `Dockerfile`, expose port 8006, set the environment variables above, and **attach a persistent volume mounted at `/app/backend/data`**. Without a volume, uploaded curriculum and chat history are lost on every redeploy.

### Launch checklist

- [ ] `ADMIN_PASSWORD` and `ADMIN_TOKEN` changed from defaults
- [ ] The privacy policy and terms (`/privacy`, `/terms`) read and corrected for your situation
- [ ] `GEMINI_API_KEY` set (never commit it; `.env` is git-ignored)
- [ ] HTTPS enabled on your domain
- [ ] `DATABASE_URL` points at your PostgreSQL, and both the database and `backend/data/` are backed up
- [ ] Existing SQLite data imported (if upgrading): `cd backend && python scripts/migrate_sqlite_to_postgres.py data/tutor.db`
- [ ] Created a tutor from a test file and it shows lessons
- [ ] Tried a text chat, an out-of-scope question, and a voice lesson on a phone
- [ ] `GET /api/health` returns `healthy` (use it for uptime monitoring)

> **Scaling note:** the vector index is held in memory and stored on local disk, so run a **single instance** (one container or process). That comfortably serves a classroom or a course; for many concurrent institutions you would move to a hosted vector database.

---

## Known limitations

- **Trial only.** There are no instructor accounts and no paid plan yet. Trial limits are per student per day (UTC). Sign-ups are limited per address, but a determined person could still register several accounts. Email addresses are not verified.
- **Launch emails are not sent automatically.** The site promises to email trial users when the full version is out; download the addresses from **Students** in the studio.
- **Queries are plain SQL.** The database layer runs parameterised SQL on a SQLAlchemy engine and the schema is managed by Alembic; the queries have not been rewritten as ORM models.
- **No answer grading gate.** The tutor moves on after each answer and explains mistakes, but it does not hold a lesson until the student has shown understanding (it re-teaches only when the student asks for help or seems stuck).
- **Voice after "end lesson".** The voice connection stays open after a lesson is ended or paused; the tutor simply stops teaching until the student resumes.
- **Existing lessons keep their old plan.** Lessons planned before an update keep that plan until the student chooses **Restart lesson**, and files uploaded before lessons were divided by topic keep their old parts until they are uploaded again.
- **Single instance.** See the scaling note above.

---

## Contact

- Email: [mapalokanyanta1@gmail.com](mailto:mapalokanyanta1@gmail.com)
- Phone: 0765237189
- GitHub: [@devKanyanta](https://github.com/devKanyanta)

---

## Requirements document

The original product requirements (referenced in code as `REQ-*`, `PERF-*`, `SEC-*` and `KPI-*` ids) are in [`ai_tutor_user_requirements_document.md`](ai_tutor_user_requirements_document.md).
