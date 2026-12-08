from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field


class _SchemaBase(BaseModel):
    model_config = ConfigDict(extra="ignore")


class EvidenceSpan(_SchemaBase):
    start_char: Annotated[int, Field(ge=0)]
    end_char: Annotated[int, Field(ge=0)]
    quote: Annotated[str, Field(min_length=1)]


class TranscriptSegment(_SchemaBase):
    start_sec: Annotated[float, Field(ge=0)]
    end_sec: Annotated[float, Field(ge=0)]
    speaker: str = "clinician"
    text: str


class Transcript(_SchemaBase):
    raw_text: Annotated[str, Field(min_length=1)]
    detected_languages: list[str]
    segments: list[TranscriptSegment] = Field(default_factory=list)


class Soap(_SchemaBase):
    subjective: str = ""
    objective: str = ""
    assessment: str = ""
    plan: str = ""


class Vital(_SchemaBase):
    type: str
    label: str
    value: Annotated[str, Field(min_length=1)]
    unit: str = ""
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    evidence_span: EvidenceSpan | None = None


class Medication(_SchemaBase):
    name: Annotated[str, Field(min_length=1)]
    dose: str | None = None
    frequency: str | None = None
    duration: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    needs_verification: bool = False
    verified_by_clinician: bool = False
    evidence_span: EvidenceSpan | None = None


class Warning(_SchemaBase):
    code: str
    severity: Literal["info", "warning", "error"]
    field_path: str
    message: str


class ExtractionMeta(_SchemaBase):
    provider: str
    latency_ms: Annotated[int, Field(ge=0)]
    schema_retries: Annotated[int, Field(ge=0, le=1)]


class AIExtraction(_SchemaBase):
    transcript: Transcript
    soap: Soap
    vitals: list[Vital] = Field(default_factory=list)
    medications: list[Medication] = Field(default_factory=list)
    warnings: list[Warning] = Field(default_factory=list)


class ConsultationExtraction(AIExtraction):
    meta: ExtractionMeta | None = None
