# SwarNote — Agent & Engineering Rules (`AGENTS.md`)

This file defines the non-negotiable engineering rules for human and AI coding agents working in `/home/diazo/Projects/SwarNote`.

---

## 1. Source of Truth

- Read [`SPEC.md`](SPEC.md) **before** implementing or modifying any API endpoint, database model, Pydantic schema, role rule, or frontend flow.
- Keep `SPEC.md` in sync whenever an intentional contract change is made.
- Keep `application_plan.md` local and gitignored — never commit personal job-application notes or CV plans to the repository.

---

## 2. Repository Structure

```text
SwarNote/
├── SPEC.md            # Product, schema, and REST API contract
├── AGENTS.md          # Engineering, tooling, and review rules (this file)
├── AI_WORKFLOW.md     # Log of AI workflow + real bugs caught in code review
├── README.md          # Project overview, benchmark table, live demo & setup
├── backend/           # Django 5 + DRF + Pydantic v2 + PostgreSQL (uv)
├── frontend/          # React + TypeScript + Vite + Tailwind + shadcn/ui (pnpm)
└── eval/              # Day 2 Colab Pro benchmark notebook & synthetic audio fixtures
```

---

## 3. Toolchain & Commands

### Backend (`backend/` — Python 3.12 via `uv`)
Never run global `pip install`. Always use `uv`:

```bash
cd backend
uv sync
uv run python manage.py migrate
uv run python manage.py runserver
uv run pytest
uv run ruff check .
uv run ruff format --check .
```

### Frontend (`frontend/` — Node / `pnpm`)
Never use `npm` or `npx` to install packages; use `pnpm`:

```bash
cd frontend
pnpm install
pnpm dev
pnpm exec tsc --noEmit
pnpm lint
pnpm test
pnpm exec playwright test
```

---

## 4. Backend Standards (Django REST Framework + Pydantic v2)

1. **Clear Validation Boundary:**
   - Use **DRF Serializers** for HTTP request/response serialization and database persistence.
   - Use **Pydantic v2** (`consultations/schemas.py`) strictly for validating and repairing all AI-generated structured outputs.
2. **Thin Views, Explicit Services:**
   - Keep DRF `APIView` / `ViewSet` classes thin (parse request, enforce permissions, call service, serialize response).
   - Put AI provider calls, retry/fallback logic, deterministic medication safety flags, `evidence_span` offset repair, and visit-signing logic inside `services.py` and `providers/`.
3. **Server-Side Security & Integrity:**
   - Enforce `X-SwarNote-Role` (`doctor` vs `nurse`) via DRF permission classes and service-level checks — never rely on frontend-only hiding.
   - Enforce `signed` visit immutability (`409 VISIT_ALREADY_SIGNED`) in the service layer.
4. **Consistent Error Handling:**
   - Return structured JSON errors (`{"code": "...", "detail": "..."}`) via a custom DRF exception handler.
   - Never swallow exceptions silently or leak raw tracebacks/secrets in API responses.
5. **Offline, Deterministic Tests:**
   - Every `pytest` unit/integration test MUST run offline using `MockConsultationProvider` (no live Gemini/Whisper network calls in CI).
   - Cover edge cases: malformed AI JSON retry & `502` fallback, `needs_verification` enforcement, `evidence_span` repair, >10 MB/invalid audio rejection, `nurse` `403` restrictions, and `signed` visit `409` lock.

---

## 5. Frontend Standards (React + TypeScript)

1. **Strict TypeScript:** Keep `"strict": true` in `tsconfig.json`. Mirror `SPEC.md` API contracts in `src/types/api.ts`; never leave `any` in API boundaries.
2. **Server State via TanStack Query:** All fetches and mutations (`processConsultation`, `saveDraft`, `signVisit`, `fetchPatientSummary`) go through TanStack Query hooks with proper cache invalidation.
3. **Complete UI States:** Explicitly handle loading skeletons, empty patient/visit states, backend error banners, and `MediaRecorder` microphone-permission-denied recovery (offering sample clips).
4. **Zero-Login Demo Guarantee:** Never introduce a mandatory login/signup screen that blocks reviewers from testing the app immediately.

---

## 6. Git, Security & AI Workflow Discipline

- **Small, Logical Commits:** Commit in focused slices using Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). Never bundle unrelated features into one giant commit.
- **Secrets & Hygiene:** Never commit `.env` files, API keys, `db.sqlite3`, or real PHI. Keep `.env.example` up to date whenever a new environment variable is introduced.
- **Mandatory Code Review Pass:** Review every agent-generated diff before committing. Whenever you catch a real bug, edge case, or security/reliability issue in generated code, document it in `AI_WORKFLOW.md` with:
  1. What failed / what was caught
  2. Root cause & fix
  3. Automated regression test verifying the fix

---

## 7. Definition of Done (Before Any Commit)

- [ ] Changes match [`SPEC.md`](SPEC.md)
- [ ] `cd backend && uv run pytest` passes 100%
- [ ] `cd backend && uv run ruff check .` passes with zero errors
- [ ] `cd frontend && pnpm exec tsc --noEmit` passes with zero errors (once frontend exists)
- [ ] Diff reviewed for edge cases, error handling, and secret leaks
