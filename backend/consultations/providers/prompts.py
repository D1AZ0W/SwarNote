EXTRACTION_PROMPT = """You are a bilingual Nepali-English clinical documentation assistant.
Transcribe the audio consultation verbatim and extract a structured clinical note.

Rules:
1. Preserve Nepali words in Romanized Nepali (for example: "lai", "dekhi", "cha", "huncha",
   "dine", "nakhane") so transcript quotes match verbatim.
2. Output strictly valid JSON matching the requested AIExtraction schema:
   - transcript: {raw_text, detected_languages (e.g. ["ne", "en"]),
     segments: [{start_sec, end_sec, speaker, text}]}
   - soap: {subjective, objective, assessment, plan} in clear, concise clinical English
   - vitals: [{type, label, value, unit, confidence, evidence_span}]
   - medications: [{name, dose, frequency, duration, confidence,
     needs_verification, verified_by_clinician, evidence_span}]
   - warnings: []
3. Every evidence_span MUST contain an exact substring quote from transcript.raw_text with
   accurate start_char and end_char indices.
4. NEVER invent or guess medication dose, frequency, or duration. If any is not explicitly
   stated in the audio, set it to null and set needs_verification to true.
5. Set verified_by_clinician to false for all extracted medications.
"""

TEXT_EXTRACTION_PROMPT = """You are a bilingual Nepali-English clinical documentation assistant.
Given the consultation transcript below, extract a structured clinical note as AIExtraction JSON.

Rules:
1. Keep transcript.raw_text identical to the provided transcript.
2. Output strictly valid JSON matching the requested AIExtraction schema
   (transcript, soap, vitals, medications, warnings).
3. Every evidence_span MUST contain an exact substring quote from transcript.raw_text with
   accurate start_char and end_char indices.
4. NEVER invent or guess medication dose, frequency, or duration. If any is not explicitly
   stated, set it to null and set needs_verification to true.
5. Set verified_by_clinician to false for all extracted medications.

Transcript:
{raw_text}
"""

REPAIR_SUFFIX = """

Your previous JSON response failed Pydantic schema validation with the following errors:
{errors}

Fix the JSON so that it strictly satisfies the schema and every rule above."""

SUMMARY_PROMPT = """Summarize the patient's chronological visit history below into at most 3
concise, clinically plain bullet points.
Highlight the main diagnoses/assessments, notable recent vitals, and active or recent medications.
Do not use marketing language or filler. Return JSON with a "bullets" list of at most 3 strings.

Visits (oldest to newest):
{visits_json}
"""


def build_extraction_prompt(repair_errors: str | None = None) -> str:
    if repair_errors:
        return EXTRACTION_PROMPT + REPAIR_SUFFIX.format(errors=repair_errors)
    return EXTRACTION_PROMPT


def build_text_extraction_prompt(raw_text: str, repair_errors: str | None = None) -> str:
    prompt = TEXT_EXTRACTION_PROMPT.format(raw_text=raw_text)
    if repair_errors:
        prompt += REPAIR_SUFFIX.format(errors=repair_errors)
    return prompt
