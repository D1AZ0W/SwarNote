# SwarNote — System Specification (`SPEC.md`)

> **Version:** 1.0 (Day 1 Baseline)  
> **Stack:** Django 5.x + Django REST Framework + Pydantic v2 + PostgreSQL (`uv`) · React + TypeScript + Vite + Tailwind + shadcn/ui + TanStack Query (`pnpm`)  
> **Disclaimer:** SwarNote is a synthetic demo clinical co-pilot built for demonstration purposes. Do not enter real Protected Health Information (PHI).

---

## 1. Product Overview & Goals

**SwarNote** is a bilingual **Nepali–English Voice-to-Structured-SOAP Clinical Note Co-pilot** built around human-in-the-loop reliability:

1. **Bilingual Code-Switching Pipeline:** Accepts mixed Nepali–English consultations (e.g., *"Patient lai 3 din dekhi fever ra dry cough cha, BP 130/85, Paracetamol 500mg TDS for 5 days"*) via live browser mic or pre-loaded demo clips.
2. **Strict Schema Extraction:** Produces a Pydantic-validated **SOAP Note** (`subjective`, `objective`, `assessment`, `plan`) plus structured **Vitals** and **Medications**, each linked to transcript `evidence_spans` and safety `warnings`.
3. **Human-in-the-Loop Verification:** Clicking any extracted vital or medication highlights the supporting transcript span; missing or ambiguous medication details trigger an amber verification badge (`Verify dosage`) before final sign-off.
4. **Zero-Login Demo Mode:** Immediate access with 3 pre-loaded Nepali–English consultations and a Doctor/Nurse role switcher so reviewers can evaluate the full workflow in under 15 seconds.

---

## 2. Roles & Permission Matrix

SwarNote uses a lightweight demo role header (`X-SwarNote-Role`) so reviewers can test clinic workflows without an auth wall:

- **Header:** `X-SwarNote-Role: doctor | nurse`
- **Default when omitted:** `doctor` (or rejected with `400` if an unknown value is passed).

| Action / Endpoint | `doctor` | `nurse` | Error on Violation |
| :--- | :---: | :---: | :--- |
| View patients, visits, timeline, AI summary | ✅ | ✅ | — |
| Create patient (`POST /api/patients/`) | ✅ | ✅ | — |
| Edit patient (`PATCH /api/patients/{id}/`) | ✅ | ✅ | — |
| Delete patient (`DELETE /api/patients/{id}/`) | ✅ | ❌ | `403 Forbidden` (`ROLE_PERMISSION_DENIED`) |
| Run AI extraction (`POST /api/consultations/process/`) | ✅ | ✅ | — |
| Create `draft` visit (`POST /api/patients/{id}/visits/`) | ✅ | ✅ | — |
| Edit `draft` visit transcript, SOAP fields, vitals | ✅ | ✅ | — |
| Delete `draft` visit (`DELETE /api/visits/{id}/`) | ✅ | ✅ | — |
| Edit `medications` on a visit (create or `PATCH`) | ✅ | ❌ ¹ | `403 Forbidden` (`ROLE_PERMISSION_DENIED`) |
| Sign / finalize visit (`POST /api/visits/{id}/sign/`) | ✅ | ❌ | `403 Forbidden` (`ROLE_PERMISSION_DENIED`) |
| Reopen `signed` visit (`POST /api/visits/{id}/reopen/`) | ✅ | ❌ | `403 Forbidden` (`ROLE_PERMISSION_DENIED`) |
| Delete `signed` visit (`DELETE /api/visits/{id}/`) | ✅ | ❌ | `403 Forbidden` (`ROLE_PERMISSION_DENIED`) |
| Mutate or re-sign an already `signed` visit | ❌ | ❌ | `409 Conflict` (`VISIT_ALREADY_SIGNED`) |

> **Immutability Rule:** Once a visit transitions from `draft` to `signed`, it is locked. Any direct `PATCH` or `POST .../sign/` on a `signed` visit returns `409 Conflict` (`VISIT_ALREADY_SIGNED`). A `doctor` may explicitly reopen a `signed` visit via `POST /api/visits/{id}/reopen/`, returning it to `draft` and clearing `signed_by_role` and `signed_at`.

> ¹ **Nurse drafts:** a nurse may save AI-extracted medications unchanged when creating a draft (`POST /api/patients/{id}/visits/`); any medication with `verified_by_clinician: true` in a nurse's create returns `403`. Any nurse `PATCH` that includes a `medications` key returns `403`. (Demo header auth cannot prove the list is unedited; this is a UI-level guard backed by the server check above.)

---

## 3. Core User Flows

### Flow A — Zero-Login Sample Consultation
1. User opens SwarNote in Demo Mode (defaults to seeded demo patients and `Doctor` role, switchable via topbar role toggle).
2. User selects a patient and clicks one of **3 pre-loaded Nepali–English sample clips** (e.g., Acute Febrile Illness, Gastritis Follow-up, Incomplete Prescription Edge Case).
3. Frontend sends `sample_id` to `POST /api/consultations/process/` and renders the split-screen workspace:
   - **Left pane:** Timestamped/segmented Nepali–English **Transcript**.
   - **Right pane:** Editable **SOAP Note** (`Subjective`, `Objective`, `Assessment`, `Plan`), **Vitals**, and **Medications**.
4. Clicking any vital or medication card scrolls/highlights the matching `evidence_span` in the transcript.
5. Any medication missing `dose`, `frequency`, or `duration` shows an amber `Verify dosage` badge.
6. **Nurse** can edit SOAP/vitals and save as `draft`; **Doctor** can edit medications, resolve/acknowledge warnings, and click **Verify & Sign Note** (`signed`).

### Flow B — Live Browser Mic Recording
1. User clicks **Record Consultation** (`MediaRecorder` captures `.webm`/`.wav` audio with a live timer and waveform/status indicator).
2. If microphone permission is denied or unavailable, the UI renders an inline recovery card explaining why and offering the 3 sample audio clips as a one-click fallback.
3. On stop, audio (≤ 10 MB) uploads as `multipart/form-data` to `POST /api/consultations/process/`, populating the same split-screen verification editor.

### Flow C — Patient History Timeline, AI Summary & Export
1. Selecting a patient displays their **Patient History Timeline** (chronological visits with `draft` / `signed` badges, vitals, and medications).
2. Top card displays a **3-bullet AI History Summary** fetched from `GET /api/patients/{id}/summary/` (or a clean empty state if the patient has 0 visits).
3. Clinicians can **Copy Summary**, **Export JSON** (`GET /api/visits/{id}/export/?format=json`), or **Print / Export PDF** via browser print view.

---

## 4. Tech Stack & Architecture

### Backend (`backend/`)
- **Runtime & Packaging:** Python 3.12 managed with `uv`
- **Framework:** Django 5.x + Django REST Framework (DRF)
- **AI Output Validation:** Pydantic v2 (`consultations/schemas.py`)
- **Database:** PostgreSQL (`psycopg[binary]`); SQLite permitted only as an explicit local test fallback when `DATABASE_URL` is unset
- **Security & Ops:** `django-cors-headers` (strict allowlist), DRF IP throttling (`AnonRateThrottle` / custom scoped throttles), structured error responses

### Frontend (`frontend/`)
- **Core:** React + TypeScript (`strict: true`) + Vite (`pnpm`)
- **UI & Styling:** Tailwind CSS + shadcn/ui
- **Server State:** TanStack Query

### Swappable AI Provider Adapter (`TranscriptionExtractionProvider`)
All AI inference sits behind a narrow interface (`process_audio(audio_bytes, mime_type)` and `summarize_history(visits)`):
- **Selection:** `SWARNOTE_AI_PROVIDER` env = `mock` (default, offline) | `gemini` | `whisper-llm`. `whisper-llm` needs the optional `whisper` extra (`uv sync --extra whisper`).
- **Production Provider:** Selected via the Day 2 Colab Pro benchmark (`eval/benchmark.ipynb`) comparing:
  1. `faster-whisper (large-v3)` → Gemini text model structured extraction (`whisper-llm`)
  2. `Gemini Flash` native multimodal audio → structured JSON
- **CI / Offline Test Provider:** `MockConsultationProvider` returning deterministic fixtures so `pytest` runs 100% offline.

---

## 5. Strict AI Extraction JSON Schema (Pydantic v2 Contract)

Every response from `POST /api/consultations/process/` MUST conform to the Pydantic v2 schema below before reaching the client or database.

### Example Payload (Nepali–English Consultation)

```json
{
  "transcript": {
    "raw_text": "Patient lai 3 din dekhi fever ra dry cough cha. Temperature 101.4 F, BP 130/85 mmHg cha. Azithromycin 500mg OD for 3 days ra Paracetamol dine.",
    "detected_languages": ["ne", "en"],
    "segments": [
      {
        "start_sec": 0.0,
        "end_sec": 4.2,
        "speaker": "clinician",
        "text": "Patient lai 3 din dekhi fever ra dry cough cha."
      },
      {
        "start_sec": 4.2,
        "end_sec": 8.6,
        "speaker": "clinician",
        "text": "Temperature 101.4 F, BP 130/85 mmHg cha."
      },
      {
        "start_sec": 8.6,
        "end_sec": 13.5,
        "speaker": "clinician",
        "text": "Azithromycin 500mg OD for 3 days ra Paracetamol dine."
      }
    ]
  },
  "soap": {
    "subjective": "Patient reports fever and dry cough for 3 days.",
    "objective": "Temperature 101.4 F, Blood Pressure 130/85 mmHg.",
    "assessment": "Acute febrile respiratory illness (likely upper/lower respiratory tract infection).",
    "plan": "Start Azithromycin 500mg once daily for 3 days; supportive antipyretic (Paracetamol — verify exact dose and frequency)."
  },
  "vitals": [
    {
      "type": "temperature",
      "label": "Temperature",
      "value": "101.4",
      "unit": "F",
      "confidence": 0.96,
      "evidence_span": {
        "start_char": 48,
        "end_char": 66,
        "quote": "Temperature 101.4 F"
      }
    },
    {
      "type": "blood_pressure",
      "label": "BP",
      "value": "130/85",
      "unit": "mmHg",
      "confidence": 0.95,
      "evidence_span": {
        "start_char": 68,
        "end_char": 82,
        "quote": "BP 130/85 mmHg"
      }
    }
  ],
  "medications": [
    {
      "name": "Azithromycin",
      "dose": "500mg",
      "frequency": "OD",
      "duration": "3 days",
      "confidence": 0.94,
      "needs_verification": false,
      "evidence_span": {
        "start_char": 88,
        "end_char": 117,
        "quote": "Azithromycin 500mg OD for 3 days"
      }
    },
    {
      "name": "Paracetamol",
      "dose": null,
      "frequency": null,
      "duration": null,
      "confidence": 0.72,
      "needs_verification": true,
      "evidence_span": {
        "start_char": 121,
        "end_char": 137,
        "quote": "Paracetamol dine"
      }
    }
  ],
  "warnings": [
    {
      "code": "MISSING_DOSAGE",
      "severity": "warning",
      "field_path": "medications[1]",
      "message": "Paracetamol is missing dose, frequency, and duration. Verify before signing."
    }
  ],
  "meta": {
    "provider": "gemini-flash",
    "latency_ms": 1420,
    "schema_retries": 0
  }
}
```

### Deterministic Post-Validation Rules (Server-Side)
1. **Medication Safety Enforcement:** Regardless of what the LLM returned for `needs_verification`, the server MUST set `needs_verification = true` and append a `MISSING_DOSAGE` warning (`severity: "warning"`) whenever `dose`, `frequency`, or `duration` is `null` or blank.
2. **Evidence Span Validation & Repair:** For every `evidence_span` (`start_char`, `end_char`, `quote`):
   - Verify `0 <= start_char < end_char <= len(transcript.raw_text)` and that `raw_text[start_char:end_char]` matches `quote` (case-insensitive trimmed check).
   - If offsets drifted, perform an exact/case-insensitive substring lookup of `quote` inside `transcript.raw_text` and recompute `start_char` / `end_char`.
   - If `quote` is still not found, set `evidence_span = null` (never return broken slice indices to the frontend).
3. **Retry & Fallback on Malformed Output:** If Pydantic validation fails on the AI response, retry **once** with the Pydantic validation errors included in the repair prompt (`meta.schema_retries = 1`). If the second attempt also fails validation, abort and return `502 Bad Gateway` (`{"code": "AI_EXTRACTION_FAILED", ...}`).

---

## 6. Database Schema (PostgreSQL / Django ORM)

All primary keys are **UUIDv4**. Timestamps are UTC `DateTimeField`.

### `patients`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUIDField` | PK, default `uuid4` |
| `full_name` | `CharField(120)` | Required |
| `age` | `PositiveSmallIntegerField` | Required (0–120) |
| `sex` | `CharField(16)` | `male` \| `female` \| `other` |
| `phone` | `CharField(32)` | Optional synthetic contact |
| `is_demo` | `BooleanField` | Default `false` (for seeded demo patients) |
| `cached_summary` | `JSONField` | Nullable; stores 3-bullet summary payload |
| `summary_generated_at` | `DateTimeField` | Nullable; invalidated when latest visit `updated_at` > `summary_generated_at` |
| `created_at` | `DateTimeField` | `auto_now_add=True` |
| `updated_at` | `DateTimeField` | `auto_now=True` |

### `visits`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUIDField` | PK, default `uuid4` |
| `patient` | `ForeignKey(Patient)` | `ON DELETE CASCADE`, `related_name="visits"` |
| `status` | `CharField(16)` | `draft` (default) \| `signed` |
| `transcript_text` | `TextField` | Raw Nepali–English transcript |
| `transcript_segments` | `JSONField` | List of `{start_sec, end_sec, speaker, text}` |
| `detected_languages` | `JSONField` | List of language codes, e.g. `["ne", "en"]` |
| `warnings` | `JSONField` | List of `{code, severity, field_path, message}` |
| `ai_provider` | `CharField(64)` | e.g., `gemini-flash`, `whisper-llm`, `manual` |
| `created_by_role` | `CharField(16)` | `doctor` \| `nurse` |
| `signed_by_role` | `CharField(16)` | Nullable (`doctor` when signed) |
| `signed_at` | `DateTimeField` | Nullable |
| `created_at` | `DateTimeField` | `auto_now_add=True` |
| `updated_at` | `DateTimeField` | `auto_now=True` |

### `soap_notes` (1:1 with `visits`)
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUIDField` | PK, default `uuid4` |
| `visit` | `OneToOneField(Visit)` | `ON DELETE CASCADE`, `related_name="soap_note"` |
| `subjective` | `TextField` | Blank allowed in early draft |
| `objective` | `TextField` | Blank allowed |
| `assessment` | `TextField` | Blank allowed |
| `plan` | `TextField` | Blank allowed |
| `updated_at` | `DateTimeField` | `auto_now=True` |

### `vitals`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUIDField` | PK, default `uuid4` |
| `visit` | `ForeignKey(Visit)` | `ON DELETE CASCADE`, `related_name="vitals"` |
| `type` | `CharField(48)` | e.g. `temperature`, `blood_pressure`, `pulse`, `spo2` |
| `label` | `CharField(64)` | Human-readable label |
| `value` | `CharField(64)` | Required |
| `unit` | `CharField(32)` | Blank allowed |
| `confidence` | `FloatField` | Nullable (0.0–1.0) |
| `evidence_span` | `JSONField` | Nullable (`{start_char, end_char, quote}`) |

### `medications`
| Column | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `id` | `UUIDField` | PK, default `uuid4` |
| `visit` | `ForeignKey(Visit)` | `ON DELETE CASCADE`, `related_name="medications"` |
| `name` | `CharField(120)` | Required |
| `dose` | `CharField(64)` | Nullable |
| `frequency` | `CharField(64)` | Nullable |
| `duration` | `CharField(64)` | Nullable |
| `confidence` | `FloatField` | Nullable (0.0–1.0) |
| `needs_verification` | `BooleanField` | Default `false` (enforced `true` if `dose`/`frequency`/`duration` missing) |
| `verified_by_clinician` | `BooleanField` | Default `false` |
| `evidence_span` | `JSONField` | Nullable (`{start_char, end_char, quote}`) |

---

## 7. REST API Contract (`/api/...`)

### Standard Error Payload
All `4xx` / `5xx` API responses use a consistent JSON shape:
```json
{
  "code": "ROLE_PERMISSION_DENIED",
  "detail": "Nurses cannot modify medications or sign clinical notes."
}
```

### Endpoints

| Method & Path | Purpose | Notes & Status Codes |
| :--- | :--- | :--- |
| `GET /api/health/` | Health check | `200 {"status": "ok", "database": "ok"}` |
| `GET /api/demo/samples/` | List 3 pre-loaded Nepali–English audio samples | `200` with `id`, `title`, `description`, `duration_sec`, `audio_url`. `audio_url` is `null` until the clip is recorded; `sample_id` processing then falls back to the fixture (`meta.provider = "fixture"`). |
| `GET /api/demo/samples/{id}/audio/` | Stream a sample clip | `200` audio file; `404` `NOT_FOUND` if the clip has not been recorded yet |
| `GET /api/patients/` | List patients (demo + newly created) | `200` ordered by `-updated_at` |
| `POST /api/patients/` | Create patient | `201` validated patient object |
| `GET /api/patients/{id}/` | Patient details + chronological visits | `200` with nested `soap_note`, `vitals`, `medications`; `404` if missing |
| `PATCH /api/patients/{id}/` | Update patient demographics | `doctor` & `nurse` allowed (`200` validated patient object; `404` if missing) |
| `DELETE /api/patients/{id}/` | Delete patient and cascade visits | `doctor` only (`403` `ROLE_PERMISSION_DENIED` for `nurse`); returns `204` |
| `GET /api/patients/{id}/summary/` | 3-bullet AI history summary | `200 {"patient_id": "...", "bullets": [...], "visit_count": N, "cached": true|false}`; returns empty `bullets: []` cleanly when `visit_count == 0` |
| `POST /api/consultations/process/` | Stateless audio → transcript + SOAP JSON | Accepts `multipart/form-data` (`audio` file ≤ 10 MB) **or** `sample_id`. Allowed MIME types: `audio/webm`, `audio/wav`, `audio/x-wav`, `audio/mpeg`, `audio/mp4`, `audio/ogg`. IP rate-limited (`10/min`, `60/day`). Returns `200` matching Section 5 schema. |
| `POST /api/patients/{id}/visits/` | Save processed or manual consultation as `draft` | Body is the Section 5 payload (`meta` optional). Nurse: medications accepted only as extracted (any `verified_by_clinician: true` → `403`). Returns `201`. |
| `GET /api/visits/{id}/` | Retrieve single visit | `200` full visit payload |
| `PATCH /api/visits/{id}/` | Update `draft` visit (SOAP, vitals, medications) | `409` if `signed`; `403` if a `nurse` body contains a `medications` key; re-computes `needs_verification` & `warnings`. Returns `200`. |
| `DELETE /api/visits/{id}/` | Delete a visit | `draft`: `doctor` or `nurse`; `signed`: `doctor` only (`403` `ROLE_PERMISSION_DENIED` for `nurse`); invalidates patient summary cache; returns `204`. |
| `POST /api/visits/{id}/sign/` | Finalize visit (`status = "signed"`) | `doctor` only (`403` for `nurse`); `409` if already `signed`. Body: `{"acknowledge_warnings": false}`. If any medication has `needs_verification == true` and `verified_by_clinician == false` without `acknowledge_warnings: true`, returns `400` (`UNVERIFIED_MEDICATIONS`). |
| `POST /api/visits/{id}/reopen/` | Reopen `signed` visit as `draft` | `doctor` only (`403` `ROLE_PERMISSION_DENIED` for `nurse`); `409` `VISIT_NOT_SIGNED` if already `draft`; transitions `signed` → `draft` and clears `signed_by_role`/`signed_at`. Returns `200`. |
| `GET /api/visits/{id}/export/?format=json` | Download structured visit export | `200` JSON attachment with patient metadata, transcript, SOAP, vitals, medications, and signature status. |

---

## 8. Edge Cases & Error Handling

| Scenario | Expected Behavior | HTTP Status & Code |
| :--- | :--- | :--- |
| Uploaded audio > 10 MB | Reject before buffering/calling AI provider | `413` `AUDIO_TOO_LARGE` |
| Empty file, corrupt header, or unsupported MIME type | Validate size > 0 and MIME/extension allowlist | `400` `INVALID_AUDIO_FILE` |
| Neither `audio` nor valid `sample_id` provided | Return clear validation error | `400` `MISSING_AUDIO_INPUT` |
| Malformed JSON or missing required keys from AI | Retry once with Pydantic errors; fail cleanly if retry fails | `502` `AI_EXTRACTION_FAILED` |
| Upstream AI provider timeout (> 25s) | Abort cleanly without hanging worker | `504` `AI_PROVIDER_TIMEOUT` |
| IP exceeds `10/min` or `60/day` on `/consultations/process/` | DRF throttle blocks abuse on public demo | `429` `RATE_LIMIT_EXCEEDED` |
| Medication missing `dose`, `frequency`, or `duration` | Server forces `needs_verification: true` + `MISSING_DOSAGE` warning | `200` (flagged in payload) |
| Nurse attempts medication edit, `/sign/`, `/reopen/`, or patient/signed-visit delete | DRF permission class or service denies request | `403` `ROLE_PERMISSION_DENIED` |
| Any `PATCH` or `/sign/` on a `signed` visit | Service check blocks mutation | `409` `VISIT_ALREADY_SIGNED` |
| `POST .../reopen/` on a `draft` visit | Service check requires `signed` status | `409` `VISIT_NOT_SIGNED` |
| Browser mic permission denied / missing device | Frontend catches `NotAllowedError` / `NotFoundError`, shows inline message + sample clip buttons | Client-side UI state |

---

## 9. Non-Goals / Scope Guardrails

- **No custom model training or fine-tuning:** Use frontier API / Whisper inference + strict Pydantic validation. (Colab Pro is reserved strictly for the Day 2 evaluation benchmark in `eval/benchmark.ipynb`.)
- **No OAuth, email verification, or login wall:** Demo Mode + `X-SwarNote-Role` switcher keeps evaluation instant.
- **No real patient data (PHI):** All seeded patients, audio samples, and exports use synthetic data only.
