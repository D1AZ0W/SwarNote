# SwarNote Implementation Plan

> **For agentic workers:** Dispatch with `/swarm` using the briefs in section 9. Each worker uses superpowers:executing-plans on its own task block. Steps use checkbox (`- [ ]`) syntax. Load `.agents/skills/anti-slop` on every task. Also load the domain skill named in the task.

**Goal:** Ship the SwarNote demo from `SPEC.md`: a bilingual Nepali–English voice → SOAP co-pilot with human-in-the-loop verification, a patient timeline, an AI summary, and Doctor/Nurse roles. No login.

**Architecture:** A Django 5 + DRF backend with three apps. `core` holds errors, roles and health. `consultations` holds the AI pipeline: Pydantic contracts, safety rules, span repair, swappable providers and the stateless process endpoint. `patients` holds the ORM records, visits, sign/export and the summary. A React + Vite SPA talks to `/api/*` through one typed fetch client and TanStack Query hooks. Providers are plain Python with no Django imports, so `eval/benchmark.ipynb` benchmarks the exact production code.

**Tech Stack:**
- Backend: Python 3.12 (`uv`), Django 5.1, DRF, Pydantic v2, psycopg 3, dj-database-url, django-cors-headers, google-genai, faster-whisper (optional extra), pytest + pytest-django, ruff.
- Frontend: React 19 + TS strict, Vite, Tailwind v4, shadcn/ui, TanStack Query v5, sonner, Vitest + Testing Library, Playwright.

**Spec:** `SPEC.md` (source of truth) · `AGENTS.md` (rules) · `.agents/skills/anti-slop/SKILL.md` (quality bar).

## 1. Global Constraints
- All `4xx`/`5xx` bodies are exactly `{"code": "<UPPER_SNAKE>", "detail": "<human sentence>"}`. No tracebacks or secrets.
- Role header: `X-SwarNote-Role: doctor | nurse`. Missing → `doctor`. Unknown → `400 INVALID_ROLE`. Enforced server-side on every endpoint.
- UUIDv4 PKs, UTC timestamps. `signed` visits are immutable (`409 VISIT_ALREADY_SIGNED`).
- Audio ≤ 10 MB (`10 * 1024 * 1024` bytes). MIME allowlist: `audio/webm, audio/wav, audio/x-wav, audio/mpeg, audio/mp4, audio/ogg`. Compare after stripping `;codecs=...` params.
- `/api/consultations/process/` throttles: `10/min` and `60/day` per IP. AI timeout: 25 s → `504 AI_PROVIDER_TIMEOUT`.
- `pytest` runs 100% offline (`SWARNOTE_AI_PROVIDER=mock`). No test touches the network.
- `uv` only (no pip). `pnpm` only (no npm/npx). Conventional Commits, one logical slice per commit.
- Every real bug caught in review → an entry in `AI_WORKFLOW.md` (what, root cause + fix, regression test).
- UI: no violet/lavender, no gradients/glows, no AI-slop words. Buttons are a verb + object. Fonts: IBM Plex Sans and IBM Plex Mono via `@fontsource` (no CDN). Semantic colours: amber = verify/warning, emerald = signed, slate = draft.
- Never commit `.env`, `db.sqlite3`, `application_plan.md`, or real PHI.

## 2. Review Focus (failure modes that each have a pinned test)
1. Chrome sends `audio/webm;codecs=opus`. It must be accepted, not `400` → test in W1 `test_upload_accepts_codec_params`.
2. The SPEC example offsets are off by one (`"Temperature 101.4 F"` is `[48:67]`, not `[48:66]`). Repair must fix this, not null it → P0b `test_repair_fixes_spec_example_offsets`.
3. Editing `transcript_text` on PATCH silently breaks every stored span. Spans must be re-repaired or nulled → W2 `test_patch_transcript_rerepairs_spans`.
4. A doctor signs with unsaved local edits. The workspace must PATCH before it signs → W4 `signs after saving pending edits`.
5. The same quote appears twice in a transcript ("Paracetamol ... Paracetamol"). Repair picks the occurrence nearest the original `start_char` → P0b `test_repair_prefers_nearest_duplicate`.

## 3. Architecture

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

```text
backend/
  pyproject.toml  manage.py  conftest.py  .env.example
  swarnote/{settings,urls,wsgi}.py
  core/{exceptions,roles,views,urls}.py  core/tests/
  consultations/
    schemas.py safety.py spans.py samples.py
    fixtures/{acute-febrile,gastritis-followup,incomplete-prescription}.json
    sample_audio/            # user-recorded .webm clips (git-tracked, small)
    providers/{__init__,base,mock,prompts,gemini,whisper_llm}.py
    services.py upload.py views.py urls.py  tests/
  patients/{models,serializers,services,views,urls}.py
    management/commands/seed_demo.py  tests/
frontend/
  src/types/api.ts  src/lib/{api,role}.ts(x)  src/api/queries.ts
  src/components/ui/*        # shadcn
  src/features/patients/*    # W3
  src/features/consultation/*# W4
  src/App.tsx src/main.tsx src/index.css
  e2e/*.spec.ts playwright.config.ts
eval/benchmark.ipynb eval/README.md
.github/workflows/ci.yml  README.md  AI_WORKFLOW.md  .gitignore
```

## 4. Pinned Contracts (every worker codes against these, unchanged)

**`core/exceptions.py`**
- `class ApiError(APIException)`. Subclasses set `status_code`, `default_code`, `default_detail`:
  `InvalidRole 400 INVALID_ROLE`, `RolePermissionDenied 403 ROLE_PERMISSION_DENIED`, `VisitAlreadySigned 409 VISIT_ALREADY_SIGNED`, `UnverifiedMedications 400 UNVERIFIED_MEDICATIONS`, `AudioTooLarge 413 AUDIO_TOO_LARGE`, `InvalidAudioFile 400 INVALID_AUDIO_FILE`, `MissingAudioInput 400 MISSING_AUDIO_INPUT`, `AIExtractionFailed 502 AI_EXTRACTION_FAILED`, `AIProviderTimeout 504 AI_PROVIDER_TIMEOUT`.
- `api_exception_handler(exc, context) -> Response | None`. `ApiError` → its code. DRF `ValidationError` → `400 VALIDATION_ERROR` with detail `"field: message"` (first error). `NotFound`/`Http404` → `404 NOT_FOUND`. `Throttled` → `429 RATE_LIMIT_EXCEEDED`. `MethodNotAllowed` → `405 METHOD_NOT_ALLOWED`. Any other exception → `500 INTERNAL_ERROR`, detail `"Something went wrong on our side."` (logged with `logger.exception`).

**`core/roles.py`**
- `Role = Literal["doctor", "nurse"]`. `get_role(request) -> Role` (strip + lowercase; missing → `"doctor"`; unknown → `InvalidRole`).
- `class ValidRole(BasePermission)`: in `DEFAULT_PERMISSION_CLASSES`; calls `get_role`.
- `class IsDoctor(BasePermission)`: raises `RolePermissionDenied("Nurses cannot modify medications or sign clinical notes.")` for nurse.

**`consultations/schemas.py`** (Pydantic v2, `model_config = ConfigDict(extra="ignore")`)
- `EvidenceSpan(start_char: int ≥0, end_char: int ≥0, quote: str min_length=1)`
- `TranscriptSegment(start_sec: float ≥0, end_sec: float ≥0, speaker: str = "clinician", text: str)`
- `Transcript(raw_text: str min_length=1, detected_languages: list[str], segments: list[TranscriptSegment] = [])`
- `Soap(subjective: str = "", objective: str = "", assessment: str = "", plan: str = "")`
- `Vital(type: str, label: str, value: str min_length=1, unit: str = "", confidence: float | None (0–1), evidence_span: EvidenceSpan | None = None)`
- `Medication(name: str min_length=1, dose/frequency/duration: str | None = None, confidence: float | None, needs_verification: bool = False, verified_by_clinician: bool = False, evidence_span: EvidenceSpan | None = None)`
- `Warning(code: str, severity: Literal["info","warning","error"], field_path: str, message: str)`
- `ExtractionMeta(provider: str, latency_ms: int ≥0, schema_retries: int 0–1)`
- `AIExtraction(transcript, soap, vitals: list[Vital]=[], medications: list[Medication]=[], warnings: list[Warning]=[])`: what providers must return.
- `ConsultationExtraction(AIExtraction)` + `meta: ExtractionMeta | None = None`: the API response.

**`consultations/safety.py`**
- `enforce_medication_safety(medications: list[Medication], warnings: list[Warning]) -> tuple[list[Medication], list[Warning]]`. Drops every existing `MISSING_DOSAGE` warning. For each med with `dose`/`frequency`/`duration` `None` or blank: sets `needs_verification=True` and appends `Warning(code="MISSING_DOSAGE", severity="warning", field_path=f"medications[{i}]", message=f"{name} is missing {fields}. Verify before signing.")`. `fields` uses an Oxford-comma join: `dose` · `dose and duration` · `dose, frequency, and duration`. Never sets `needs_verification` back to `False`.

**`consultations/spans.py`**
- `repair_span(raw_text: str, span: EvidenceSpan | None) -> EvidenceSpan | None`. Valid when `0 ≤ start < end ≤ len` and `raw_text[start:end].strip().lower() == quote.strip().lower()`. Otherwise search for exact matches, then case-insensitive ones, choosing the occurrence nearest the old `start_char`. Not found → `None`. The returned quote is the actual slice.
- `repair_extraction_spans(extraction: AIExtraction) -> AIExtraction` (vitals + medications).

**`consultations/providers/base.py`** (no Django imports)
```python
class ProviderError(Exception): ...
class ProviderTimeoutError(ProviderError): ...
class TranscriptionExtractionProvider(Protocol):
    name: str
    def process_audio(self, audio_bytes: bytes, mime_type: str, repair_errors: str | None = None) -> dict: ...
    def summarize_history(self, visits: list[dict]) -> list[str]: ...
```
- `visits` dicts passed to `summarize_history`: `{"date": "YYYY-MM-DD", "status": str, "soap": {...4 keys}, "vitals": [{"label","value","unit"}], "medications": [{"name","dose","frequency","duration"}]}`, oldest first.
- `providers/__init__.py`: `get_provider(sample_id: str | None = None) -> TranscriptionExtractionProvider`. Reads `settings.SWARNOTE_AI_PROVIDER` (`mock`|`gemini`|`whisper-llm`). For `mock` it returns `MockConsultationProvider(fixture_id=sample_id or "acute-febrile")`.
- `providers/mock.py`: `MockConsultationProvider(fixture_id: str = "acute-febrile", responses: list[dict] | None = None, summary: list[str] | None = None, raise_timeout: bool = False)`, `name = "mock"`. `responses` are returned in order (for retry tests).

**`consultations/samples.py`**
- `@dataclass(frozen=True) DemoSample(id, title, description, duration_sec: float, audio_filename: str)`. `SAMPLES: dict[str, DemoSample]` with ids `acute-febrile`, `gastritis-followup`, `incomplete-prescription`. `load_fixture(sample_id) -> dict` (AIExtraction-shaped). `sample_audio_path(sample_id) -> Path | None` (`None` if not recorded).

**`consultations/services.py`** (W1)
- `process_consultation(audio_bytes: bytes, mime_type: str, provider: TranscriptionExtractionProvider) -> ConsultationExtraction`
- `process_sample(sample_id: str) -> ConsultationExtraction` (unknown id → `MissingAudioInput`)
- `summarize_patient_history(visits: list[dict]) -> list[str]` (≤ 3 bullets, trimmed; maps provider errors like above)

**REST shapes (backend serializers output = `frontend/src/types/api.ts`)**
- `Patient {id, full_name, age, sex, phone, is_demo, created_at, updated_at, visit_count}`
- `Visit {id, patient, status: "draft"|"signed", transcript_text, transcript_segments, detected_languages, warnings, ai_provider, created_by_role, signed_by_role, signed_at, created_at, updated_at, soap_note: Soap, vitals: (Vital & {id})[], medications: (Medication & {id})[]}`
- `PatientDetail = Patient & {visits: Visit[]}` (visits by `created_at` ascending)
- `VisitCreate = ConsultationExtraction` (`meta` optional; `ai_provider = meta?.provider ?? "manual"`)
- `VisitUpdate = {transcript_text?, soap_note?: Partial<Soap>, vitals?: Vital[], medications?: Medication[]}` (lists replace wholesale)
- `PatientSummary {patient_id, bullets: string[], visit_count, cached}` · `DemoSample {id, title, description, duration_sec, audio_url: string | null}`

**Frontend**
- `src/lib/role.tsx`: `RoleProvider`, `useRole(): {role: Role; setRole(r: Role): void}`, persisted in `localStorage["swarnote.role"]`. `getCurrentRole(): Role` for non-React code.
- `src/lib/api.ts`: `class ApiError extends Error {status: number; code: string; detail: string}`. `apiFetch<T>(path: string, init?: RequestInit): Promise<T>`: base `import.meta.env.VITE_API_BASE_URL ?? ""`, sets `X-SwarNote-Role`, sets JSON headers unless the body is `FormData`, and throws `ApiError` on non-2xx.
- `src/api/queries.ts`: keys `qk.patients = ["patients"]`, `qk.patient(id)`, `qk.summary(id)`, `qk.samples`. Hooks: `usePatients()`, `usePatient(id)`, `usePatientSummary(id)`, `useDemoSamples()`, `useCreatePatient()`, `useProcessConsultation()` (input `{sampleId} | {audio: Blob, filename}`), `useCreateVisit(patientId)`, `useUpdateVisit(visitId, patientId)`, `useSignVisit(visitId, patientId)` (input `{acknowledge_warnings: boolean}`). Visit mutations invalidate `patients`, `patient(id)`, `summary(id)`.
- `src/features/consultation/ConsultationWorkspace.tsx`: `export function ConsultationWorkspace(props: {patientId: string; visit?: Visit; onClose: () => void})`. W3 mounts it; W4 owns it. Until W4 merges, W3 can use the placeholder that P0c ships.

**Fixture scripts (`raw_text`; the user reads these aloud for the recordings)**
- `acute-febrile` (≈14 s): `Patient lai 3 din dekhi fever ra dry cough cha. Temperature 101.4 F, BP 130/85 mmHg cha. Azithromycin 500mg OD for 3 days ra Paracetamol dine.`
- `gastritis-followup` (≈16 s): `Patient lai 2 hapta dekhi pet dukhne ra acidity cha, khana khaye pachi badhi huncha. BP 118/76 mmHg, pulse 82. Pantoprazole 40mg OD before breakfast for 14 days, ani spicy khana nakhane.`
- `incomplete-prescription` (≈12 s): `Bachha lai hijo dekhi khoki ra halka jwaro cha. Temperature 100.2 F, SpO2 97 percent. Amoxicillin dine, ra cough syrup 5ml TDS.` (Amoxicillin is missing all 3 fields. The cough syrup is missing its duration.)

## 5. Phases and Swarm Dispatch

| Phase | Worker | Branch | Owns (only edits these) | Starts after |
|---|---|---|---|---|
| 0 | coordinator | `main` | root: `git init`, `.gitignore`, `README.md` stub, `AI_WORKFLOW.md` stub, initial commit | — |
| 0 | `backend-core` (P0b) | `feat/backend-core` | `backend/**` scaffold, `core/`, `consultations/{schemas,safety,spans,samples}.py`, fixtures, `providers/{__init__,base,mock}.py` | root commit |
| 0 | `frontend-core` (P0c) | `feat/frontend-core` | `frontend/**` scaffold, `types/api.ts`, `lib/`, `api/queries.ts`, shadcn ui, tokens, placeholder workspace | root commit |
| 0 | coordinator | `main` | merge P0b + P0c, add `.github/workflows/ci.yml` | P0b + P0c |
| 1 | `backend-ai` (W1) | `feat/backend-ai` | `consultations/{providers/prompts,providers/gemini,providers/whisper_llm,services,upload,views,urls}.py`, `consultations/tests/` | Phase 0 merged |
| 1 | `backend-records` (W2) | `feat/backend-records` | `patients/**` | Phase 0 merged |
| 1 | `frontend-shell` (W3) | `feat/frontend-shell` | `src/features/patients/**`, `src/App.tsx` | Phase 0 merged |
| 1 | `frontend-workspace` (W4) | `feat/frontend-workspace` | `src/features/consultation/**` | Phase 0 merged |
| 2 | `eval` (W5) | `feat/eval` | `eval/**` | W1 merged |
| 2 | `integration` (W6) | `feat/e2e-hardening` | `frontend/e2e/**`, `playwright.config.ts`, CI e2e job, `README.md` | W1–W4 merged |
| 2 | `reviewer` (W7) | `fix/review-*` | read-only review, then small fix branches | W6 merged |
| — | **user** | — | record 3 demo clips + 8–10 eval clips; run the notebook on Colab Pro; set `GEMINI_API_KEY`; choose a deploy host | any time; the notebook needs W5 |

Merge rule: the coordinator merges a branch only when `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .`, `pnpm exec tsc --noEmit`, `pnpm lint` and `pnpm test` all pass on the merged result. Workers never edit files outside their "Owns" column. If a contract in section 4 must change, the worker stops and asks the coordinator; the coordinator updates this plan and `SPEC.md` first.

Deployment (Render/Railway + Vercel) is a separate later plan (schedule Day 9).

## 6. Phase 0 Tasks

### Task P0a (coordinator): Repo root
- [ ] `git init -b main`. Write `.gitignore`: `.env`, `*.sqlite3`, `application_plan.md`, `.venv/`, `__pycache__/`, `node_modules/`, `dist/`, `playwright-report/`, `test-results/`, `*-workspace/`, `.taste-skill/`.
- [ ] `README.md` stub (one-line pitch + "Setup: see backend/ and frontend/"). `AI_WORKFLOW.md` stub with the 3-part entry template from `AGENTS.md` §6.
- [ ] Commit `chore: initialize repository with spec, agent rules, and skills` (includes `SPEC.md`, `AGENTS.md`, `.agents/`, `skills-lock.json`, `docs/`). Verify `git status --ignored` lists `application_plan.md` as ignored.

### Task P0b (`backend-core`): Backend scaffold + contracts + pure rules
Skills: `django-expert`, `pydantic`, `supabase-postgres-best-practices`.
**Files:** everything listed for `backend-core` in section 5, plus `backend/swarnote/*`, `backend/core/*`, `backend/conftest.py`, `backend/.env.example`. `consultations/urls.py` and `patients/urls.py` are created with `urlpatterns = []`. `patients/models.py` is empty.
- [ ] `uv python install 3.12` (network), `uv init --app --python 3.12`, then add deps. Prod: `django>=5.1,<5.2 djangorestframework pydantic>=2.7 psycopg[binary] dj-database-url django-cors-headers google-genai python-dotenv`. Dev group: `pytest pytest-django ruff`. Optional extra `whisper = ["faster-whisper>=1.0"]`. Ruff: `line-length = 100`, `select = ["E","F","I","B","UP","DJ"]`.
- [ ] `settings.py`: `DATABASES` from `DATABASE_URL` via dj-database-url, SQLite fallback. `REST_FRAMEWORK`: `EXCEPTION_HANDLER="core.exceptions.api_exception_handler"`, `DEFAULT_PERMISSION_CLASSES=["core.roles.ValidRole"]`, `DEFAULT_AUTHENTICATION_CLASSES=[]`, `UNAUTHENTICATED_USER=None`, `DEFAULT_THROTTLE_RATES={"consultation_burst": "10/min", "consultation_daily": "60/day"}`, `URL_FORMAT_OVERRIDE=None` (so `?format=json` reaches the export view). `CORS_ALLOWED_ORIGINS` from env (default `http://localhost:5173`); `CORS_ALLOW_HEADERS = (*default_headers, "x-swarnote-role")`. `SWARNOTE_AI_PROVIDER` (default `mock`), `GEMINI_API_KEY`, `GEMINI_MODEL`, `WHISPER_MODEL` (default `large-v3`). `.env.example` lists every variable.
- [ ] `swarnote/urls.py` includes `core.urls`, `consultations.urls`, `patients.urls` under `api/`. `core/views.py` `health` → `200 {"status": "ok", "database": "ok"}`. It runs `SELECT 1`; on DB failure it returns `503 {"code": "DATABASE_UNAVAILABLE", ...}`.
- [ ] Implement section 4 `core/exceptions.py`, `core/roles.py`, `schemas.py`, `safety.py`, `spans.py`, `samples.py`, `providers/base.py`, `providers/mock.py`, `providers/__init__.py`, and the 3 fixtures. Compute every fixture offset with `raw_text.index(quote)`; never type offsets by hand. The `incomplete-prescription` fixture has both meds with `needs_verification: false` (the server must flip them).
- [ ] Tests (`core/tests/test_errors.py`, `consultations/tests/test_contracts.py`):
  - `test_health_ok` → 200 body equals spec.
  - `test_unknown_role_400` → `X-SwarNote-Role: admin` on `/api/health/` → 400 `INVALID_ROLE`. `test_missing_role_defaults_doctor` → `get_role` returns `"doctor"`.
  - `test_unhandled_exception_is_structured_500` → body keys exactly `{"code","detail"}`, code `INTERNAL_ERROR`.
  - `test_safety_flags_missing_fields` → Paracetamol with no fields → `needs_verification is True`, message `"Paracetamol is missing dose, frequency, and duration. Verify before signing."`, `field_path == "medications[1]"`.
  - `test_safety_replaces_stale_missing_dosage` → running it twice yields one warning per med.
  - `test_safety_never_clears_flag` → complete med with `needs_verification=True` stays `True`.
  - `test_repair_fixes_spec_example_offsets` → `(48, 66, "Temperature 101.4 F")` on the SPEC raw_text → `(48, 67)`.
  - `test_repair_prefers_nearest_duplicate` → quote twice, old start near the second → returns the second.
  - `test_repair_nulls_missing_quote` → `None`. `test_repair_case_insensitive` → matches `"bp 130/85 mmhg"`.
  - `test_fixtures_validate_and_slice` → every fixture parses as `AIExtraction`, and every span slices exactly to its quote.
  - `test_mock_returns_responses_in_order`.
- [ ] Verify all 6 checks from the merge rule (backend subset). Commit in 3 slices: `chore: scaffold django backend`, `feat: add error contract and role header`, `feat: add extraction schemas, safety rules, and span repair`.

### Task P0c (`frontend-core`): Frontend scaffold + typed client
Skills: `shadcn`, `vercel-react-best-practices`, `frontend-design`.
- [ ] `pnpm create vite frontend --template react-ts`. Add Tailwind v4 (`@tailwindcss/vite`), `@tanstack/react-query`, `sonner`, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`, dev `vitest @testing-library/react @testing-library/user-event jsdom @playwright/test`. Keep `"strict": true`. Vite proxy: `/api` → `http://localhost:8000`.
- [ ] `pnpm dlx shadcn@latest init` (base colour `neutral`), then add `button card badge input textarea label dialog alert skeleton separator scroll-area toggle-group tooltip checkbox sonner`. In `index.css` set the semantic tokens `--warning` (amber), `--signed` (emerald), `--draft` (slate), Plex fonts, and a `prefers-reduced-motion` reset.
- [ ] Implement section 4 `types/api.ts`, `lib/role.tsx`, `lib/api.ts`, `api/queries.ts`, and a placeholder `features/consultation/ConsultationWorkspace.tsx` (renders "Consultation workspace" + a Close button). `main.tsx` wraps the app in `QueryClientProvider` + `RoleProvider` + `<Toaster />`.
- [ ] Tests (`src/lib/api.test.ts`): `sends role header from store` (nurse set → header `nurse`). `throws ApiError with code and detail` (mock fetch `409 {"code":"VISIT_ALREADY_SIGNED","detail":"x"}` → `err.code === "VISIT_ALREADY_SIGNED"`). `does not set JSON content-type for FormData`.
- [ ] Verify `pnpm exec tsc --noEmit && pnpm lint && pnpm test`. Commits: `chore: scaffold vite react frontend`, `feat: add typed api client, role store, and query hooks`.

### Task P0d (coordinator): CI
- [ ] Merge P0b, P0c. Write `.github/workflows/ci.yml` with two jobs. `backend`: `astral-sh/setup-uv`, `uv sync`, ruff check + format check, pytest, with env `SWARNOTE_AI_PROVIDER=mock`. `frontend`: pnpm, `pnpm install --frozen-lockfile`, tsc, lint, test. Commit `ci: run backend and frontend checks`.

## 7. Phase 1 Tasks (4 workers in parallel)

### Task W1 (`backend-ai`): Providers, process endpoint, samples
Skills: `gemini-api-dev` (read it first; use its current Flash model id as the `GEMINI_MODEL` default), `pydantic`, `django-expert`.
**Interfaces:** consumes all of section 4. Produces `services.process_consultation`, `process_sample`, `summarize_patient_history`, and the endpoints `POST /api/consultations/process/`, `GET /api/demo/samples/`, `GET /api/demo/samples/{id}/audio/`.
- [ ] `providers/prompts.py`: `EXTRACTION_PROMPT`. Transcribe verbatim. Nepali words in Romanized form ("lai", "dekhi", "cha") so quotes match. Return `AIExtraction` JSON. Evidence quotes are exact substrings of `raw_text`. Never invent dose/frequency/duration (use null). `REPAIR_SUFFIX` embeds `{errors}`. `SUMMARY_PROMPT` asks for exactly 3 bullets, clinically plain.
- [ ] `providers/gemini.py`: `GeminiConsultationProvider(api_key: str, model: str, timeout_s: float = 25, client=None)`, `name = "gemini-flash"`. Inline audio part + prompt, `response_mime_type="application/json"`, `response_schema=AIExtraction`, `HttpOptions(timeout=int(timeout_s*1000))`. Timeout/`httpx.TimeoutException` → `ProviderTimeoutError`; other SDK errors → `ProviderError`. Returns the parsed dict (no validation here).
- [ ] `providers/whisper_llm.py`: `WhisperLLMProvider(extractor: GeminiConsultationProvider, model_size: str = "large-v3", transcriber=None)`, `name = "whisper-llm"`. Lazy-import `faster_whisper` (an `ImportError` → `ProviderError("Install the whisper extra: uv sync --extra whisper")`). Transcribe with an `initial_prompt` of common Nepali–English clinical terms, build `raw_text` + segments, then call `extractor.extract_from_text(raw_text, repair_errors)`. That method is added to the Gemini provider: a text-only structured call. Force `transcript` in the result to the whisper transcript.
- [ ] `get_provider` wiring in `providers/__init__.py` for `gemini`/`whisper-llm` (W1 may edit only those two branches of the factory).
- [ ] `upload.py`: `validate_upload(file: UploadedFile, content_length: int | None) -> tuple[bytes, str]`. Content-Length or `file.size` > 10 MB → `AudioTooLarge` (before `read()`). Size 0 → `InvalidAudioFile`. MIME (params stripped) not allowed → `InvalidAudioFile`. Magic-byte sniff fails → `InvalidAudioFile`: webm `1A45DFA3`, wav `RIFF....WAVE`, mp3 `ID3`/`FFFB`/`FFF3`/`FFF2`, mp4 `....ftyp`, ogg `OggS`.
- [ ] `services.process_consultation`: time with `time.monotonic()`; call the provider; `AIExtraction.model_validate`. On `ValidationError`, call again once with `repair_errors=str(e)`; a second failure → `AIExtractionFailed`. `ProviderTimeoutError` → `AIProviderTimeout`; `ProviderError` → `AIExtractionFailed`. Then `repair_extraction_spans` → `enforce_medication_safety` → set `meta`. `process_sample`: if the audio is recorded and the provider is not mock, process the file; otherwise validate `load_fixture` through the same pipeline with `meta.provider = "fixture"` (mock keeps `"mock"`).
- [ ] Views (thin): `ProcessConsultationView` (`ScopedRateThrottle` ×2 via two throttle classes with scopes `consultation_burst`, `consultation_daily`; multipart `audio` or JSON/form `sample_id`; neither → `MissingAudioInput`). `DemoSampleListView` (`audio_url` = absolute URL of the audio view, or `null`). `DemoSampleAudioView` (`FileResponse`; missing → `404 NOT_FOUND`).
- [ ] Tests (`consultations/tests/test_process.py`, `test_providers.py`), all with mock/fake clients:
  - `test_process_sample_returns_section5_shape` → keys `transcript, soap, vitals, medications, warnings, meta`, `meta.schema_retries == 0`.
  - `test_incomplete_prescription_flags_two_meds` → 2 `MISSING_DOSAGE` warnings, both meds `needs_verification`.
  - `test_malformed_then_valid_sets_retry_1` and `test_malformed_twice_returns_502` (`AI_EXTRACTION_FAILED`).
  - `test_provider_timeout_returns_504`.
  - `test_upload_too_large_413` (11 MB) · `test_upload_empty_400` · `test_upload_bad_mime_400` · `test_upload_corrupt_header_400` (webm MIME + random bytes) · `test_upload_accepts_codec_params` (`audio/webm;codecs=opus` + webm magic → 200).
  - `test_missing_input_400` · `test_unknown_sample_400`.
  - `test_throttle_burst_429` (override rates to `2/min`, clear cache, 3rd call → `RATE_LIMIT_EXCEEDED`).
  - `test_samples_list_audio_url_null_when_unrecorded`.
  - `test_gemini_maps_timeout` (fake client raises timeout → `ProviderTimeoutError`) · `test_whisper_missing_extra_raises_provider_error` · `test_whisper_uses_whisper_transcript` (fake transcriber + fake extractor).
  - The conftest autouse fixture clears the cache between tests.
- [ ] Commits: `feat: add gemini and whisper-llm providers`, `feat: add consultation processing service with retry and fallback`, `feat: add process and demo sample endpoints`.

### Task W2 (`backend-records`): Records, visits, sign, export, summary, seed
Skills: `django-expert`, `supabase-postgres-best-practices`.
**Interfaces:** consumes `core.*`, `schemas`, `safety.enforce_medication_safety`, `spans.repair_span`, and `consultations.services.summarize_patient_history`. Until W1 merges, tests patch `summarize_patient_history`. Produces the REST shapes in section 4.
- [ ] `models.py`: exactly SPEC §6. Indexes: `Visit(patient, created_at)`, `Patient(-updated_at)`. Also `age` validators 0–120 and `sex` choices. Run `makemigrations patients`.
- [ ] `serializers.py`: read serializers produce the section 4 shapes. Write payloads are validated with the Pydantic `ConsultationExtraction` (create) and a DRF serializer for `VisitUpdate`.
- [ ] `services.py` (all writes in `transaction.atomic()`, each bumps `patient.updated_at`):
  - `create_visit(patient, payload: ConsultationExtraction, role)`. Nurse + any `verified_by_clinician` → `RolePermissionDenied`. Runs `enforce_medication_safety` and repairs spans against `transcript.raw_text`.
  - `update_visit(visit, data: dict, role)`. Order: signed → `VisitAlreadySigned`. Then nurse + `"medications" in data` → `RolePermissionDenied`. Lists are replaced wholesale. If `transcript_text` changed, re-run `repair_span` on every stored span. Always recompute medication safety + warnings.
  - `sign_visit(visit, role, acknowledge_warnings: bool)`. Order: nurse → 403; signed → 409; an unverified flagged med without acknowledge → `UnverifiedMedications("Verify or acknowledge flagged medications before signing.")`.
  - `get_summary(patient) -> dict`. Visit count 0 → empty bullets, no provider call. Cache valid when `summary_generated_at >= latest visit.updated_at`.
- [ ] Views/urls exactly per SPEC §7 (patients list ordered `-updated_at` with `visit_count` annotated; detail with prefetch to avoid N+1). Export: `?format=json` only, anything else → `400 VALIDATION_ERROR`. `Content-Disposition: attachment; filename="swarnote-visit-<id>.json"`. Body includes patient metadata, transcript, SOAP, vitals, medications, `status`, `signed_at`, `signed_by_role`.
- [ ] `seed_demo` command: 3 synthetic patients (`Sita Gurung` 34 F, `Ram Bahadur Thapa` 58 M, `Kamala Adhikari` 46 F, `is_demo=True`), each with 2–3 prior visits built from the fixtures (mix of signed and draft). Idempotent: skips patients that already exist by `full_name` + `is_demo`. Flag `--reset` deletes demo patients first.
- [ ] Tests (`patients/tests/`):
  - `test_list_ordered_by_updated_at` · `test_create_patient_201` · `test_patient_detail_404_structured`.
  - `test_create_visit_flags_missing_dosage` · `test_nurse_create_with_extracted_meds_201` · `test_nurse_create_with_verified_med_403`.
  - `test_nurse_patch_medications_403` · `test_nurse_patch_soap_200` · `test_patch_signed_409` (nurse too → 409) · `test_patch_recomputes_warnings` (fill the missing dose → warning gone) · `test_patch_transcript_rerepairs_spans`.
  - `test_sign_nurse_403` · `test_sign_twice_409` · `test_sign_unverified_400` · `test_sign_acknowledged_200` (`signed_by_role == "doctor"`, `signed_at` set).
  - `test_export_json_attachment` · `test_export_other_format_400`.
  - `test_summary_empty_no_provider_call` · `test_summary_cached_until_visit_updated` (second call `cached: true`; after PATCH `cached: false`).
  - `test_detail_query_count` (`django_assert_max_num_queries(6)`) · `test_seed_demo_idempotent`.
- [ ] Commits: `feat: add patient and visit models`, `feat: add visit services with role and immutability rules`, `feat: add patient, visit, sign, export, and summary endpoints`, `feat: add demo seed command`.

### Task W3 (`frontend-shell`): App shell, patients, timeline, summary, export
Skills: `shadcn`, `frontend-design`, `anti-slop`, `vercel-react-best-practices`.
**Interfaces:** consumes the `queries.ts` hooks, `useRole`, `ConsultationWorkspace` props. Produces `App.tsx` layout.
- [ ] `App.tsx`: top bar (wordmark, `RoleSwitcher` toggle-group Doctor/Nurse, a "Synthetic demo data — no real patients" note). Left `PatientSidebar` (list, selection, `NewPatientDialog` with labelled fields + inline errors from `ApiError.detail`). Main `PatientView`. The selected patient id lives in `?patient=` (URLSearchParams + `history.replaceState`); with no selection, the first patient is chosen.
- [ ] `PatientView`: header (name, age, sex). `SummaryCard` (3 bullets, skeleton, empty state "No visits yet. Record a consultation to build history.", **Copy summary** via `navigator.clipboard` + toast). `VisitTimeline` (chronological; badge `Draft`/`Signed`; vitals/med chips; amber count of flagged meds; actions **Open draft** → workspace with `visit`, **Export JSON** (fetch → blob download), **Print visit** → `window.print()` with `PrintableVisit` shown only under `@media print`). A **Record consultation** button opens `ConsultationWorkspace` without `visit`.
- [ ] Loading skeletons, error banner (`Alert` with `detail`, **Try again** → refetch), empty patient list state. 390 px: the sidebar becomes a top select. No horizontal scroll.
- [ ] Tests (Vitest): `summary empty state when visit_count is 0` · `role switch persists and changes header` · `timeline shows Draft and Signed badges` · `export downloads with visit filename`.
- [ ] Commits: `feat: add app shell, role switcher, and patient sidebar`, `feat: add patient timeline, summary card, and export`.

### Task W4 (`frontend-workspace`): Recorder, samples, split-screen verification
Skills: `shadcn`, `frontend-design`, `anti-slop`, `emil-design-eng` (press/hover only).
**Interfaces:** owns `ConsultationWorkspace` (section 4 signature). Consumes `useDemoSamples`, `useProcessConsultation`, `useCreateVisit`, `useUpdateVisit`, `useSignVisit`, `useRole`.
- [ ] Input stage (no `visit` prop): `Recorder` (`MediaRecorder`, prefers `audio/webm;codecs=opus`; live mm:ss timer; level meter from `AnalyserNode`; **Start recording** / **Stop and process**; stops at 10 MB or 5 min). `SampleClipPicker` (3 cards: title, description, duration, **Use this sample**). `MicDeniedCard` on `NotAllowedError`/`NotFoundError`: a plain reason + the sample picker inline. Processing state with a skeleton.
- [ ] Review stage: two columns ≥ 1024 px, stacked below. Left `TranscriptPane`: segments with mono timestamps; renders `raw_text` with a `<mark>` over the active span and `scrollIntoView({block: "center"})`; spans that are `null` disable the link. Right: `SoapEditor` (4 labelled textareas), `VitalsList`, `MedicationList` (amber **Verify dosage** badge when `needs_verification && !verified_by_clinician`; doctor edits fields + a **Mark verified** checkbox; nurse sees read-only fields with "Doctor reviews medications"). Clicking a vital/med card activates its span. Warnings list on top.
- [ ] Actions: **Save draft** (no visit yet → `useCreateVisit` with the edited extraction; nurse sends meds unchanged with `verified_by_clinician:false`; after create, keep the returned visit). Existing visit → `useUpdateVisit`; a nurse body never includes `medications`. **Verify & sign note** (doctor only, hidden for nurse): PATCH pending edits first, then sign. On `400 UNVERIFIED_MEDICATIONS`, a dialog lists the flagged meds and offers **Sign with acknowledged warnings** → resend with `acknowledge_warnings: true`. Signed visit → everything read-only with a "Signed by doctor at …" line. Errors show in toasts with `detail`.
- [ ] Tests (Vitest, fetch mocked): `shows Verify dosage badge for flagged med` · `nurse sees read-only medications and no sign button` · `nurse save omits medications on update` · `mic denied shows sample clips` (`getUserMedia` rejects `NotAllowedError`) · `clicking a medication highlights its quote` · `signs after saving pending edits` (asserts PATCH precedes sign) · `unverified 400 opens acknowledge dialog`.
- [ ] Commits: `feat: add recorder, sample picker, and mic fallback`, `feat: add split-screen transcript and SOAP verification editor`, `feat: add save draft and sign flows`.

## 8. Phase 2 Tasks

### Task W5 (`eval`): Benchmark notebook (runs on Colab Pro, by the user)
- [ ] `eval/benchmark.ipynb`. It clones the repo, runs `uv sync --extra whisper` in `backend/`, and imports `consultations.providers.gemini` / `whisper_llm` + `schemas`, `safety`, `spans` (no Django setup). It reads `eval/clips/*.webm` + `eval/clips/labels.json` (`{clip, raw_text, medications: [{name, dose, frequency, duration}], vitals: [{type, value}]}`).
- [ ] Metrics per pipeline: schema pass rate (first try / after repair), medication-field exact match, vital value match, Nepali–English medical term recall (term list in the notebook), p50/p95 latency. Output a markdown table to paste into `README.md`.
- [ ] `eval/README.md`: how to record clips (10–25 s, quiet room, read the scripts), label format, how to run on a T4/L4. Commit `feat: add pipeline benchmark notebook`.

### Task W6 (`integration`): E2E, hardening, docs
Skills: `playwright-best-practices`.
- [ ] `playwright.config.ts`: `webServer` starts the backend (`uv run python manage.py migrate && uv run python manage.py seed_demo && uv run python manage.py runserver 8000`, env `SWARNOTE_AI_PROVIDER=mock`) and the frontend (`pnpm dev`).
- [ ] `e2e/consultation.spec.ts`: **sample → edit → sign**. Pick Sita Gurung → **Record consultation** → **Use this sample** (incomplete-prescription) → see 2 **Verify dosage** badges → fill the Amoxicillin dose/frequency/duration → mark verified → **Verify & sign note** → acknowledge dialog for the cough syrup → timeline shows `Signed`.
- [ ] `e2e/roles.spec.ts`: as Nurse, meds are read-only, there is no sign button, and saving a draft works.
- [ ] `e2e/upload-errors.spec.ts`: deny the mic permission → the recovery card offers samples; a route-mocked `413` shows its `detail` toast.
- [ ] CI e2e job (`pnpm exec playwright install --with-deps chromium`). Check that a real-browser run logs no console errors (fail the test on `pageerror`/`console.error`).
- [ ] `README.md`: pitch, live-demo placeholder, architecture diagram (section 3), local setup (`uv sync`, `migrate`, `seed_demo`, `runserver`; `pnpm install`, `pnpm dev`), env vars, test commands, benchmark table placeholder, AI-workflow link. Commits: `test: add playwright e2e flows`, `docs: write readme`.

### Task W7 (`reviewer`): Anti-slop + review pass
- [ ] Run `/ponytail-review` over `main` and the `anti-slop` checklist over the UI (screenshots at 1440 and 390 via the Playwright run). Must-fix findings become small `fix/review-<n>` branches, each with a regression test.
- [ ] For each real bug caught (target ≥ 3 across the project), add an `AI_WORKFLOW.md` entry: what failed, root cause + fix, test name. Commit `docs: log ai review catches`.

## 9. Swarm Briefs (paste one per worker; every brief implies section 1 + section 4)
- **backend-core:** "Own Task P0b in `docs/superpowers/plans/2026-12-08-swarnote-implementation.md`. Edit only `backend/`. Implement section 4 contracts exactly. Done = all P0b tests pass, ruff clean, 3 commits on `feat/backend-core`. Report to coordinator."
- **frontend-core:** "Own Task P0c … Edit only `frontend/`. Done = tsc/lint/test pass, 2 commits on `feat/frontend-core`."
- **backend-ai:** "Own Task W1 … Edit only the W1 files in section 5. Read `.agents/skills/gemini-api-dev` first. No network in tests. Done = W1 tests pass + all existing tests, 3 commits on `feat/backend-ai`."
- **backend-records:** "Own Task W2 … Edit only `backend/patients/`. Patch `summarize_patient_history` in tests until W1 merges. Done = W2 tests pass, 4 commits on `feat/backend-records`."
- **frontend-shell:** "Own Task W3 … Edit only `src/features/patients/` and `src/App.tsx`. Mount `ConsultationWorkspace` by its pinned props. Done = W3 tests pass, 2 commits on `feat/frontend-shell`."
- **frontend-workspace:** "Own Task W4 … Edit only `src/features/consultation/`. Done = W4 tests pass, 3 commits on `feat/frontend-workspace`."
- **eval / integration / reviewer:** "Own Task W5 / W6 / W7 … start only after the coordinator says their dependencies are merged."
- All workers: use workspace `share`; every bug you catch in your own generated code → a line for `AI_WORKFLOW.md` in your report; contract change needed → stop and ask the coordinator.

## 10. Re-plan if
- `uv python install 3.12` or Django 5.1 is unavailable → pick the nearest supported version and update the `SPEC.md` stack line.
- The current Gemini SDK cannot take a Pydantic `response_schema` for nested optional fields → switch to JSON-mode + the same Pydantic validation, keep the retry.
- faster-whisper cannot install on the CI runner → keep it as an optional extra only, never in CI.
- A Phase 1 worker needs to change a section 4 contract.
