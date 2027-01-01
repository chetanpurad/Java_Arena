# JavaArena

A Java-only learning and coding-assessment platform with two portals:

- **Faculty** maintain a question bank (MCQs and coding problems with public and hidden test cases), run proctored examinations and review results.
- **Students** sign in with their USN, write and run real Java in the browser, solve coding challenges, take timed full-screen examinations and see their results.

JavaArena evolved from the CodeArena project (Django + React). The Django apps `accounts`, `questions` and `submissions` are the originals, extended; `learning` and `exams` are new.

## Architecture

| Part | Folder | Stack |
|---|---|---|
| Web app | `frontend/` | React 18, TypeScript, Vite, Tailwind CSS, Monaco editor, TanStack Query, Recharts |
| API | `backend/` | Django 4.2, Django REST Framework, session-cookie auth |
| Code runner | `runner/` | Small Python service that runs each submission in a throw-away Docker container (Java 21) |
| Database | | PostgreSQL via `DATABASE_URL`; a local SQLite file when it is not set |

**Marks are prepared during the examination.** `backend/exams/precheck.py` judges saved code in the background while students are still writing, so most results are ready at submission. Nothing is recorded or shown before the student submits. An attempt booked for malpractice is final at once (zero marks) and is never judged. Set `PRECHECK_EXAM_CODE=False` to switch the early check off.

**Run Code runs on the student's own computer.** `frontend/src/lib/java` contains a Java compiler that works inside the browser (TeaVM, see `vendor/NOTICE.md`), so a whole class can press Run without loading the server. The server runs the program instead when the browser cannot, and checks it again when the browser's answer may differ from real Java (crashes, `HashMap` order and similar). Submissions and examination marks always come from real Java on the server. After changing a file in `lib/java/runtime`, run `node scripts/build_browser_java.mjs`.

Student code is never executed in the API process. The API sends the source and test inputs to the runner, which starts one container per request with no network, a read-only filesystem, memory / CPU / process / output limits and a non-root user, then removes it. Expected outputs never leave the API; hidden test cases are never sent to the browser.

REST reference: [docs/API.md](docs/API.md).

## Requirements

Python 3.10+, Node 20+, Docker Desktop (for code execution). Roughly 0.5 GB of RAM per concurrent sandbox; set `RUNNER_MAX_CONCURRENCY` in `runner/.env` to suit the machine (default 2).

## First-time setup

```powershell
# API
cd backend
python -m venv venv
venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env          # then set SECRET_KEY and RUNNER_SECRET
venv\Scripts\python manage.py migrate
venv\Scripts\python manage.py seed      # demo accounts, curriculum, questions and one examination

# Runner: same shared secret as the API
cd ..\runner
"RUNNER_SECRET=<same value as in backend\.env>" | Set-Content .env
docker build -t javaarena-sandbox:java21 sandbox

# Web app
cd ..\frontend
npm install
```

## Running

```powershell
.\scripts\start.ps1
```

This opens three windows (API on 8000, runner on 8090, web app on 5173). Then open <http://localhost:5173>.

Seeded demo accounts (password `JavaArena#2026`; change it before real use):

| Role | Email | Sign in at |
|---|---|---|
| Admin (also faculty) | `admin@javaarena.local` | `/portal/kletech-staff` (hidden) |
| Faculty | `faculty@javaarena.local` | `/portal/kletech-staff` (hidden) |
| Student (signs in with USN) | `01FE25BCS001` | `/login` |

Students register themselves at `/register`. Faculty accounts are created by invitation only: an admin sends an invite from **Faculty Team**. The admin also chooses what each person can use: **Exams only** (faculty conduct their own MCQ examinations in any subject, students see only examinations and results) or **Allow all**. With the default console email backend, password-reset and invitation emails are printed in the API window.

## Tests

```powershell
backend\venv\Scripts\python backend\manage.py test tests   # API: auth, roles, confidentiality, judging, exam rules
backend\venv\Scripts\python runner\selftest.py             # sandbox isolation (runner must be running)
backend\venv\Scripts\python scripts\e2e_api.py             # live run through API -> runner -> Docker (after seed)
node scripts\ui_smoke.mjs                                   # loads every screen in headless Edge/Chrome
```

## Security notes

- Passwords are hashed with Argon2id. Sessions use httpOnly cookies with CSRF protection; login and sensitive endpoints are rate limited.
- Every API endpoint checks the role on the server. The route guards in the web app are only for navigation.
- Hidden test cases, MCQ answers and explanations are excluded from all student responses. Answer review is released per examination by faculty.
- Examination deadlines are enforced by the server; the browser timer is a display.
- Examinations run in full-screen mode. A student who leaves it (Esc) has 5 seconds to return; otherwise the attempt is closed as malpractice. Switching tab / window (for example Alt+Tab) is recorded by the server; by default the first violation closes the attempt, books it as malpractice and sets the score to zero. Faculty can book or clear malpractice manually. A browser cannot physically disable Alt+Tab; it can only detect and penalise it.
- Faculty actions (content, questions, examinations, student accounts) are written to an audit log, visible under Settings.
- Output comparison: line endings are normalised, trailing whitespace on each line and trailing blank lines are ignored; everything else must match exactly.

## Hosting on Render (free, no Docker on your side)

See [docs/DEPLOY_RENDER.md](docs/DEPLOY_RENDER.md). One Render web service (built from the `Dockerfile`, configured by `render.yaml`) serves the website and API and runs Java with the built-in runner (`RUNNER_MODE=local`); the database is a free Neon Postgres.

## Production checklist

- Set `DEBUG=False`, a strong `SECRET_KEY`, `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS`, `FRONTEND_URL` and a real email backend.
- Use PostgreSQL (`DATABASE_URL`) and schedule backups (`pg_dump`) together with the `MEDIA_ROOT` folder of uploaded materials.
- Run the runner on a separate host or VM from the API and database, reachable only from the API, with its own `RUNNER_SECRET`.
- Use a shared cache (for example Redis) so rate limits apply across API processes.
- Serve `frontend/dist` and the API from the same origin behind HTTPS.

## Storage location

The project keeps its package caches and temporary files inside the project folder (`.cache/`, `.tmp/`). Docker Desktop stores its images in its own data disk, which by default is on the system drive; it can be moved in Docker Desktop under Settings > Resources > Advanced > Disk image location.
