# SwarNote Pipeline Benchmark (`eval/`)

Benchmarks SwarNote's two production extraction pipelines on synthetic Nepali–English clinic audio clips:

1. **`gemini-flash`** — Gemini native multimodal audio to structured JSON (`consultations.providers.gemini.GeminiConsultationProvider`).
2. **`whisper-llm`** — `faster-whisper` (`large-v3`) transcription followed by Gemini text extraction (`consultations.providers.whisper_llm.WhisperLLMProvider`).

Both pipelines run through the exact production Pydantic v2 schema (`AIExtraction`), single-retry repair loop, deterministic `evidence_span` repair (`consultations.spans`), and `MISSING_DOSAGE` safety enforcement (`consultations.safety`) without Django setup.

> **Synthetic data only:** Never record or upload real patient consultations or Protected Health Information (PHI).

---

## Directory Layout

```text
eval/
├── benchmark.ipynb       # Colab Pro benchmark notebook (T4 / L4)
├── README.md             # Recording, labeling, and run instructions
└── clips/                # Local audio clips and ground-truth labels (not committed by default)
    ├── acute-febrile.webm
    ├── gastritis-followup.webm
    ├── incomplete-prescription.webm
    └── labels.json
```

---

## 1. Recording Clips (10–25 Seconds)

Record **8–10 synthetic Nepali–English clips** (start with the 3 baseline scripts below, then add 5–7 variations covering different vitals, medications, and partial prescriptions):

- **Duration:** 10–25 seconds per clip.
- **Environment:** Quiet room, consistent microphone distance, natural Nepali–English clinic pacing.
- **Format:** `.webm` (Opus) preferred to match browser `MediaRecorder` output (`<= 10 MB` per clip). `.wav`, `.mp3`, `.mp4`, and `.ogg` are also accepted by the notebook.
- **Converting local recordings to `.webm`:**

```bash
ffmpeg -i input.wav -c:a libopus -b:a 64k eval/clips/acute-febrile.webm
```

### Baseline Scripts (from Implementation Plan §4)

1. **`acute-febrile.webm`** (~14 s — complete medication + incomplete medication):
   > `Patient lai 3 din dekhi fever ra dry cough cha. Temperature 101.4 F, BP 130/85 mmHg cha. Azithromycin 500mg OD for 3 days ra Paracetamol dine.`

2. **`gastritis-followup.webm`** (~16 s — complete regimen, multiple vitals):
   > `Patient lai 2 hapta dekhi pet dukhne ra acidity cha, khana khaye pachi badhi huncha. BP 118/76 mmHg, pulse 82. Pantoprazole 40mg OD before breakfast for 14 days, ani spicy khana nakhane.`

3. **`incomplete-prescription.webm`** (~12 s — two incomplete medications triggering safety flags):
   > `Bachha lai hijo dekhi khoki ra halka jwaro cha. Temperature 100.2 F, SpO2 97 percent. Amoxicillin dine, ra cough syrup 5ml TDS.`

### Suggested Additional Clips (Clips 4–10)

Add 5–7 short synthetic clinic scenarios to test generalization beyond the 3 demo scripts:
- Hypertension follow-up (`Amlodipine 5mg OD for 30 days`, BP `146/92 mmHg`, pulse `78`).
- Type 2 diabetes review (`Metformin 500mg BD after meal for 30 days`, BP `126/80 mmHg`).
- Acute gastroenteritis (`ORS` with omitted dose/duration + `Cetirizine` or `Ondansetron` with partial dosage).
- Allergic rhinitis (`Cetirizine 10mg OD for 5 days`, Temperature `98.6 F`, `khoki` / `ghati dukhne`).
- Pediatric fever follow-up (`Paracetamol 250mg TDS for 3 days`, Temperature `100.8 F`, SpO2 `98`).
- Migraine / tension headache (`Ibuprofen 400mg SOS`, BP `120/78 mmHg`, `tauko dukhne`).
- Noisy / fast code-switching follow-up mixing Nepali symptoms (`ringata`, `banta`, `chati dukhne`) with English vitals and dosages.

---

## 2. Ground-Truth `labels.json` Schema

Place `labels.json` inside `eval/clips/labels.json`. It is a JSON array with one object per clip:

| Field | Type | Rules |
| :--- | :--- | :--- |
| `clip` | `string` | Filename inside `eval/clips/` (for example `"acute-febrile.webm"`). |
| `raw_text` | `string` | Ground-truth Romanized Nepali–English transcript read aloud. |
| `medications` | `array` | List of `{name, dose, frequency, duration}`. Use `null` whenever a field was intentionally omitted in speech. |
| `vitals` | `array` | List of `{type, value}` where `type` matches `SPEC.md` (`temperature`, `blood_pressure`, `pulse`, `spo2`) and `value` is the numeric/ratio string without unit (`"101.4"`, `"130/85"`, `"82"`, `"97"`). |

### Example `eval/clips/labels.json`

```json
[
  {
    "clip": "acute-febrile.webm",
    "raw_text": "Patient lai 3 din dekhi fever ra dry cough cha. Temperature 101.4 F, BP 130/85 mmHg cha. Azithromycin 500mg OD for 3 days ra Paracetamol dine.",
    "medications": [
      {
        "name": "Azithromycin",
        "dose": "500mg",
        "frequency": "OD",
        "duration": "3 days"
      },
      {
        "name": "Paracetamol",
        "dose": null,
        "frequency": null,
        "duration": null
      }
    ],
    "vitals": [
      { "type": "temperature", "value": "101.4" },
      { "type": "blood_pressure", "value": "130/85" }
    ]
  },
  {
    "clip": "gastritis-followup.webm",
    "raw_text": "Patient lai 2 hapta dekhi pet dukhne ra acidity cha, khana khaye pachi badhi huncha. BP 118/76 mmHg, pulse 82. Pantoprazole 40mg OD before breakfast for 14 days, ani spicy khana nakhane.",
    "medications": [
      {
        "name": "Pantoprazole",
        "dose": "40mg",
        "frequency": "OD before breakfast",
        "duration": "14 days"
      }
    ],
    "vitals": [
      { "type": "blood_pressure", "value": "118/76" },
      { "type": "pulse", "value": "82" }
    ]
  },
  {
    "clip": "incomplete-prescription.webm",
    "raw_text": "Bachha lai hijo dekhi khoki ra halka jwaro cha. Temperature 100.2 F, SpO2 97 percent. Amoxicillin dine, ra cough syrup 5ml TDS.",
    "medications": [
      {
        "name": "Amoxicillin",
        "dose": null,
        "frequency": null,
        "duration": null
      },
      {
        "name": "Cough syrup",
        "dose": "5ml",
        "frequency": "TDS",
        "duration": null
      }
    ],
    "vitals": [
      { "type": "temperature", "value": "100.2" },
      { "type": "spo2", "value": "97" }
    ]
  }
]
```

---

## 3. Running on Google Colab Pro (T4 / L4)

1. Open `eval/benchmark.ipynb` in Google Colab.
2. Select a GPU runtime: **Runtime → Change runtime type → T4 GPU** (or **L4 GPU**).
3. Add your Gemini API key in Colab **Secrets** (key icon in the left sidebar) as `GEMINI_API_KEY` and toggle notebook access on.
4. In Cell 1, set `REPO_URL` to your SwarNote repository URL (or leave default if already cloned in `/content/SwarNote`).
5. Upload your recorded `*.webm` clips and `labels.json` into `/content/SwarNote/eval/clips/` (using Colab's Files sidebar or Google Drive).
6. Run all cells (**Runtime → Run all**):
   - Installs `uv` (if absent) and runs `uv sync --extra whisper` in `backend/`.
   - Imports `consultations.providers.{gemini,whisper_llm}` and `consultations.{schemas,safety,spans}` directly with no Django setup.
   - Pre-loads `faster-whisper` (`large-v3`, `device="auto"`, `compute_type="int8"`) before timing clips so weight download does not skew clip latency.
   - Evaluates both pipelines with the production 25 s timeout and single schema-repair retry.
   - Prints a Markdown comparison table ready to paste into the root `README.md` and saves per-clip details to `eval/benchmark_results.json`.

---

## 4. Metrics Reported

| Metric | Definition |
| :--- | :--- |
| **Schema Pass (1st Try)** | Share of clips passing `AIExtraction.model_validate` on the first provider response. |
| **Schema Pass (After Repair)** | Share of clips passing `AIExtraction.model_validate` after at most one repair retry. |
| **Medication Field Exact Match** | Share of labeled medication fields (`name`, `dose`, `frequency`, `duration`, including `null` for omitted fields) matched exactly after whitespace/unit-spacing normalization. |
| **Vital Value Match** | Share of labeled vitals whose normalized `type` was extracted with an exact trimmed `value` match. |
| **Nepali–English Term Recall** | Micro-averaged recall of Nepali–English clinical terms from the notebook lexicon that appear in each clip's ground-truth `raw_text`. |
| **Latency p50 / p95 (ms)** | Median and 95th-percentile end-to-end latency per clip (including any schema repair retry). |
