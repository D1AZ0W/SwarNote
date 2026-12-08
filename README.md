# SwarNote

Bilingual Nepali–English voice-to-SOAP clinical note co-pilot built around human-in-the-loop verification.

SwarNote transcribes mixed Nepali–English consultations, validates structured SOAP notes, vitals, and medications through a Pydantic v2 contract, links extracted items back to transcript spans, and flags missing medication dosages (`Verify dosage`) before clinician sign-off. It ships in zero-login demo mode with seeded synthetic patients, three sample consultations, and a server-enforced Doctor/Nurse role switcher.

> **Disclaimer:** SwarNote is a synthetic demo clinical co-pilot. Do not enter real Protected Health Information (PHI).

## Live Demo

- **Frontend:** _(deployment pending — see deployment milestone)_
- **Backend API:** _(deployment pending)_

## Architecture

```mermaid
flowchart LR
  UI["React SPA (Vite)"] -->|"fetch + X-SwarNote-Role"| API["DRF /api"]
  API --> CORE["core: errors, roles, health"]
  API --> CONS["consultations: process, samples"]
  API --> PAT["patients: patients, visits, sign, export, summary"]
  CONS --> SVC["services.process_consultation"]
  SVC --> PROV["providers: mock | gemini | whisper-llm"]
  SVC --> SAFE["safety + spans (pure)"]
  PAT --> SAFE
  PAT --> PROV
  PAT --> DB[("PostgreSQL / SQLite in tests")]
  NB["eval/benchmark.ipynb"] --> PROV
```

- **Backend (`backend/`):** Python 3.12 (`uv`), Django 5.1, Django REST Framework, Pydantic v2, PostgreSQL (`psycopg` with SQLite fallback for local development and tests).
- **Frontend (`frontend/`):** React 19, TypeScript (`strict`), Vite, Tailwind CSS v4, shadcn/ui, TanStack Query v5 (`pnpm`).
- **Evaluation (`eval/`):** Standalone Colab Pro notebook (`eval/benchmark.ipynb`) importing production providers, schemas, span repair, and safety rules directly without Django setup.

## Local Setup

### Prerequisites

- Python 3.12 + [`uv`](https://docs.astral.sh/uv/)
- Node.js 22 + [`pnpm`](https://pnpm.io/) (v10+)

### 1. Backend

```bash
cd backend
cp .env.example .env
uv sync
uv run python manage.py migrate
uv run python manage.py seed_demo
uv run python manage.py runserver 8000
```

The default `SWARNOTE_AI_PROVIDER=mock` runs completely offline using the bundled Nepali–English clinical fixtures. To use the `whisper-llm` provider locally, install the optional extra with `uv sync --extra whisper`.

### 2. Frontend

```bash
cd frontend
pnpm install
pnpm dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://localhost:8000`.

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `DJANGO_SECRET_KEY` | `dev-insecure-swarnote-key` | Django cryptographic signing key (set a random value in production). |
| `DJANGO_DEBUG` | `true` | Enable Django debug mode (`false` in production). |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1,testserver` | Comma-separated allowed hostnames. |
| `DATABASE_URL` | _(unset)_ | PostgreSQL connection URL; falls back to `backend/db.sqlite3` when unset. |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173` | Comma-separated frontend origins allowed by CORS. |
| `SWARNOTE_AI_PROVIDER` | `mock` | Active extraction provider: `mock`, `gemini`, or `whisper-llm`. |
| `GEMINI_API_KEY` | _(empty)_ | Google Gemini API key (required for `gemini` and `whisper-llm`). |
| `GEMINI_MODEL` | `gemini-4-hydrogen` | Gemini model ID for extraction and history summaries. |
| `WHISPER_MODEL` | `large-v3` | `faster-whisper` model size used by `whisper-llm`. |

### Frontend (`frontend/.env`, optional)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | _(empty — uses `/api` proxy)_ | Base URL for backend API requests when hosted on a separate origin. |

## Testing & Verification

### Backend

```bash
cd backend
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

### Frontend & End-to-End

```bash
cd frontend
pnpm exec tsc --noEmit
pnpm lint
pnpm test
pnpm exec playwright install chromium   # first run only
pnpm exec playwright test
```

Playwright starts both the Django backend (migrated and seeded with `SWARNOTE_AI_PROVIDER=mock`) and the Vite dev server automatically, and fails any test that produces an uncaught page error or unexpected console error.

## Pipeline Benchmark

Evaluates `gemini-flash` (native multimodal audio) against `whisper-llm` (`faster-whisper large-v3` + Gemini text extraction) on synthetic Nepali–English clinic recordings via [`eval/benchmark.ipynb`](eval/benchmark.ipynb). See [`eval/README.md`](eval/README.md) for recording and run instructions.

| Pipeline | Schema Pass (1st Try) | Schema Pass (After Repair) | Medication Field Exact Match | Vital Value Match | Nepali–English Term Recall | Latency p50 / p95 (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `gemini-flash` | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| `whisper-llm` | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |

_(Populate this table after running `eval/benchmark.ipynb` on Colab Pro with the recorded clip set.)_

## Documentation

- [`SPEC.md`](SPEC.md) — Product specification, permission matrix, Pydantic v2 extraction contract, and REST API schema.
- [`AGENTS.md`](AGENTS.md) — Engineering standards, toolchain rules, and commit discipline.
- [`AI_WORKFLOW.md`](AI_WORKFLOW.md) — Log of real bugs and edge cases caught in code review with root causes and regression tests.
- [`eval/README.md`](eval/README.md) — Synthetic clip recording scripts, ground-truth label schema, and Colab Pro benchmark guide.
