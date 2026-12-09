import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

_CONSULTATIONS_DIR = Path(__file__).resolve().parent
FIXTURES_DIR = _CONSULTATIONS_DIR / "fixtures"
SAMPLE_AUDIO_DIR = _CONSULTATIONS_DIR / "sample_audio"


@dataclass(frozen=True)
class DemoSample:
    id: str
    title: str
    description: str
    duration_sec: float
    audio_filename: str


SAMPLES: dict[str, DemoSample] = {
    "acute-febrile": DemoSample(
        id="acute-febrile",
        title="Acute Febrile Illness",
        description=(
            "3-day fever and dry cough with temperature, BP, Azithromycin, "
            "and an incomplete Paracetamol order."
        ),
        duration_sec=15.1,
        audio_filename="acute-febrile.webm",
    ),
    "gastritis-followup": DemoSample(
        id="gastritis-followup",
        title="Gastritis Follow-up",
        description=(
            "Two-week epigastric pain and acidity with BP, pulse, and a complete "
            "Pantoprazole regimen."
        ),
        duration_sec=18.7,
        audio_filename="gastritis-followup.webm",
    ),
    "incomplete-prescription": DemoSample(
        id="incomplete-prescription",
        title="Incomplete Prescription (Pediatric)",
        description=(
            "Pediatric cough and mild fever with two medications missing dosage "
            "details for safety verification."
        ),
        duration_sec=11.3,
        audio_filename="incomplete-prescription.webm",
    ),
}


def load_fixture(sample_id: str) -> dict[str, Any]:
    if sample_id not in SAMPLES:
        raise KeyError(f"Unknown sample_id: {sample_id}")
    fixture_path = FIXTURES_DIR / f"{sample_id}.json"
    return json.loads(fixture_path.read_text(encoding="utf-8"))


def sample_audio_path(sample_id: str) -> Path | None:
    sample = SAMPLES.get(sample_id)
    if sample is None:
        return None
    audio_path = SAMPLE_AUDIO_DIR / sample.audio_filename
    return audio_path if audio_path.is_file() else None
