import pytest

from consultations.providers import (
    MockConsultationProvider,
    ProviderTimeoutError,
    get_provider,
)
from consultations.safety import enforce_medication_safety
from consultations.samples import SAMPLES, load_fixture, sample_audio_path
from consultations.schemas import AIExtraction, EvidenceSpan, Medication, Warning
from consultations.spans import repair_extraction_spans, repair_span

SPEC_RAW_TEXT = (
    "Patient lai 3 din dekhi fever ra dry cough cha. "
    "Temperature 101.4 F, BP 130/85 mmHg cha. "
    "Azithromycin 500mg OD for 3 days ra Paracetamol dine."
)


def test_safety_flags_missing_fields():
    meds = [
        Medication(
            name="Azithromycin",
            dose="500mg",
            frequency="OD",
            duration="3 days",
            needs_verification=False,
        ),
        Medication(
            name="Paracetamol",
            dose=None,
            frequency="   ",
            duration=None,
            needs_verification=False,
        ),
        Medication(
            name="Cetirizine",
            dose=None,
            frequency="HS",
            duration=None,
            needs_verification=False,
        ),
        Medication(
            name="Cough syrup",
            dose="5ml",
            frequency="TDS",
            duration="",
            needs_verification=False,
        ),
    ]

    updated_meds, warnings = enforce_medication_safety(meds, [])

    assert updated_meds[0].needs_verification is False
    assert updated_meds[1].needs_verification is True
    assert updated_meds[2].needs_verification is True
    assert updated_meds[3].needs_verification is True

    assert len(warnings) == 3
    assert warnings[0] == Warning(
        code="MISSING_DOSAGE",
        severity="warning",
        field_path="medications[1]",
        message="Paracetamol is missing dose, frequency, and duration. Verify before signing.",
    )
    assert warnings[1] == Warning(
        code="MISSING_DOSAGE",
        severity="warning",
        field_path="medications[2]",
        message="Cetirizine is missing dose and duration. Verify before signing.",
    )
    assert warnings[2] == Warning(
        code="MISSING_DOSAGE",
        severity="warning",
        field_path="medications[3]",
        message="Cough syrup is missing duration. Verify before signing.",
    )


def test_safety_replaces_stale_missing_dosage():
    meds = [Medication(name="Paracetamol", dose=None, frequency=None, duration=None)]
    other_warning = Warning(
        code="LOW_CONFIDENCE",
        severity="info",
        field_path="medications[0]",
        message="Low ASR confidence on drug name.",
    )
    stale_warning = Warning(
        code="MISSING_DOSAGE",
        severity="warning",
        field_path="medications[0]",
        message="Stale warning.",
    )

    meds_once, warnings_once = enforce_medication_safety(meds, [other_warning, stale_warning])
    meds_twice, warnings_twice = enforce_medication_safety(meds_once, warnings_once)

    assert len(meds_twice) == 1
    assert meds_twice[0].needs_verification is True
    missing_warnings = [w for w in warnings_twice if w.code == "MISSING_DOSAGE"]
    assert len(missing_warnings) == 1
    assert other_warning in warnings_twice


def test_safety_never_clears_flag():
    meds = [
        Medication(
            name="Azithromycin",
            dose="500mg",
            frequency="OD",
            duration="3 days",
            needs_verification=True,
        )
    ]

    updated_meds, warnings = enforce_medication_safety(meds, [])
    assert updated_meds[0].needs_verification is True
    assert warnings == []


def test_repair_fixes_spec_example_offsets():
    broken = EvidenceSpan(start_char=48, end_char=66, quote="Temperature 101.4 F")
    repaired = repair_span(SPEC_RAW_TEXT, broken)

    assert repaired is not None
    assert (repaired.start_char, repaired.end_char) == (48, 67)
    assert SPEC_RAW_TEXT[repaired.start_char : repaired.end_char] == "Temperature 101.4 F"
    assert repaired.quote == "Temperature 101.4 F"


def test_repair_prefers_nearest_duplicate():
    raw_text = "Paracetamol 500mg given earlier. Continue Paracetamol for fever."
    second_idx = raw_text.rindex("Paracetamol")
    span = EvidenceSpan(start_char=second_idx + 2, end_char=second_idx + 5, quote="Paracetamol")

    repaired = repair_span(raw_text, span)
    assert repaired is not None
    assert repaired.start_char == second_idx
    assert repaired.end_char == second_idx + len("Paracetamol")
    assert raw_text[repaired.start_char : repaired.end_char] == "Paracetamol"


def test_repair_nulls_missing_quote():
    span = EvidenceSpan(start_char=0, end_char=10, quote="Ibuprofen 400mg")
    assert repair_span(SPEC_RAW_TEXT, span) is None
    assert repair_span(SPEC_RAW_TEXT, None) is None


def test_repair_case_insensitive():
    span = EvidenceSpan(start_char=0, end_char=5, quote="bp 130/85 mmhg")
    repaired = repair_span(SPEC_RAW_TEXT, span)

    assert repaired is not None
    assert repaired.quote == "BP 130/85 mmHg"
    assert SPEC_RAW_TEXT[repaired.start_char : repaired.end_char] == "BP 130/85 mmHg"


def test_repair_extraction_spans_updates_vitals_and_meds():
    raw = load_fixture("acute-febrile")
    raw["vitals"][0]["evidence_span"] = {
        "start_char": 48,
        "end_char": 66,
        "quote": "Temperature 101.4 F",
    }
    raw["medications"][1]["evidence_span"] = {
        "start_char": 0,
        "end_char": 5,
        "quote": "not present in transcript",
    }
    extraction = AIExtraction.model_validate(raw)

    repaired = repair_extraction_spans(extraction)
    assert repaired.vitals[0].evidence_span is not None
    assert (
        repaired.vitals[0].evidence_span.start_char,
        repaired.vitals[0].evidence_span.end_char,
    ) == (48, 67)
    assert repaired.medications[1].evidence_span is None


def test_fixtures_validate_and_slice():
    assert set(SAMPLES.keys()) == {
        "acute-febrile",
        "gastritis-followup",
        "incomplete-prescription",
    }

    for sample_id in SAMPLES:
        extraction = AIExtraction.model_validate(load_fixture(sample_id))
        raw_text = extraction.transcript.raw_text

        for vital in extraction.vitals:
            assert vital.evidence_span is not None
            span = vital.evidence_span
            assert raw_text[span.start_char : span.end_char] == span.quote

        for med in extraction.medications:
            assert med.evidence_span is not None
            span = med.evidence_span
            assert raw_text[span.start_char : span.end_char] == span.quote

        audio_path = sample_audio_path(sample_id)
        assert audio_path is not None
        assert audio_path.read_bytes()[:4] == b"\x1a\x45\xdf\xa3"

    incomplete = AIExtraction.model_validate(load_fixture("incomplete-prescription"))
    assert len(incomplete.medications) == 2
    assert all(med.needs_verification is False for med in incomplete.medications)


def test_sample_audio_path_none_when_unrecorded(monkeypatch, tmp_path):
    monkeypatch.setattr("consultations.samples.SAMPLE_AUDIO_DIR", tmp_path)
    for sample_id in SAMPLES:
        assert sample_audio_path(sample_id) is None


def test_mock_returns_responses_in_order():
    first = {"transcript": {"raw_text": "bad"}}
    second = load_fixture("gastritis-followup")
    provider = MockConsultationProvider(responses=[first, second])

    assert provider.name == "mock"
    assert provider.process_audio(b"audio", "audio/webm") == first
    assert provider.process_audio(b"audio", "audio/webm", repair_errors="missing soap") == second


def test_mock_timeout_and_factory(settings):
    settings.SWARNOTE_AI_PROVIDER = "mock"
    provider = get_provider("gastritis-followup")
    assert isinstance(provider, MockConsultationProvider)
    assert provider.fixture_id == "gastritis-followup"

    timeout_provider = MockConsultationProvider(raise_timeout=True)
    with pytest.raises(ProviderTimeoutError):
        timeout_provider.process_audio(b"audio", "audio/webm")


def test_schema_generates_json_schema():
    schema = AIExtraction.model_json_schema()
    assert "transcript" in schema["properties"]
    assert "soap" in schema["properties"]
