import time
from collections.abc import Callable
from typing import Any

from django.conf import settings
from pydantic import ValidationError

from consultations.providers import (
    ProviderError,
    ProviderMalformedOutputError,
    ProviderTimeoutError,
    TranscriptionExtractionProvider,
    get_provider,
)
from consultations.safety import enforce_medication_safety
from consultations.samples import SAMPLES, load_fixture, sample_audio_path
from consultations.schemas import AIExtraction, ConsultationExtraction, ExtractionMeta
from consultations.spans import repair_extraction_spans
from core.exceptions import AIExtractionFailed, AIProviderTimeout, MissingAudioInput


def _call_provider[T](fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
    try:
        return fn(*args, **kwargs)
    except ProviderMalformedOutputError:
        raise
    except ProviderTimeoutError as exc:
        raise AIProviderTimeout(str(exc)) from exc
    except ProviderError as exc:
        raise AIExtractionFailed(str(exc)) from exc


def _finalize_extraction(
    extraction: AIExtraction,
    *,
    provider_name: str,
    latency_ms: int,
    schema_retries: int,
) -> ConsultationExtraction:
    repaired = repair_extraction_spans(extraction)
    medications, warnings = enforce_medication_safety(repaired.medications, repaired.warnings)
    return ConsultationExtraction(
        transcript=repaired.transcript,
        soap=repaired.soap,
        vitals=repaired.vitals,
        medications=medications,
        warnings=warnings,
        meta=ExtractionMeta(
            provider=provider_name,
            latency_ms=latency_ms,
            schema_retries=schema_retries,
        ),
    )


def process_consultation(
    audio_bytes: bytes,
    mime_type: str,
    provider: TranscriptionExtractionProvider,
) -> ConsultationExtraction:
    start = time.monotonic()
    schema_retries = 0

    try:
        raw_payload = _call_provider(provider.process_audio, audio_bytes, mime_type)
        extraction = AIExtraction.model_validate(raw_payload)
    except (ValidationError, ProviderMalformedOutputError) as exc:
        schema_retries = 1
        try:
            retry_payload = _call_provider(
                provider.process_audio,
                audio_bytes,
                mime_type,
                repair_errors=str(exc),
            )
            extraction = AIExtraction.model_validate(retry_payload)
        except (ValidationError, ProviderMalformedOutputError) as retry_exc:
            raise AIExtractionFailed(
                "AI provider returned invalid extraction data after retry."
            ) from retry_exc

    latency_ms = max(0, int((time.monotonic() - start) * 1000))
    return _finalize_extraction(
        extraction,
        provider_name=provider.name,
        latency_ms=latency_ms,
        schema_retries=schema_retries,
    )


def _process_fixture(sample_id: str) -> ConsultationExtraction:
    start = time.monotonic()
    try:
        extraction = AIExtraction.model_validate(load_fixture(sample_id))
    except ValidationError as exc:
        raise AIExtractionFailed("Sample fixture failed schema validation.") from exc

    latency_ms = max(0, int((time.monotonic() - start) * 1000))
    return _finalize_extraction(
        extraction,
        provider_name="fixture",
        latency_ms=latency_ms,
        schema_retries=0,
    )


def process_sample(sample_id: str) -> ConsultationExtraction:
    if sample_id not in SAMPLES:
        raise MissingAudioInput(f"Unknown sample_id '{sample_id}'.")

    audio_path = sample_audio_path(sample_id)
    configured_provider = getattr(settings, "SWARNOTE_AI_PROVIDER", "mock").strip().lower()
    if audio_path is None and configured_provider != "mock":
        return _process_fixture(sample_id)

    provider = _call_provider(get_provider, sample_id=sample_id)

    if audio_path is not None and provider.name != "mock":
        return process_consultation(audio_path.read_bytes(), "audio/webm", provider)

    if provider.name == "mock":
        return process_consultation(b"", "audio/webm", provider)

    return _process_fixture(sample_id)


def summarize_patient_history(visits: list[dict[str, Any]]) -> list[str]:
    if not visits:
        return []
    provider = _call_provider(get_provider)
    try:
        bullets = _call_provider(provider.summarize_history, visits)
    except ProviderMalformedOutputError as exc:
        raise AIExtractionFailed(str(exc)) from exc
    return [str(bullet).strip() for bullet in bullets if str(bullet).strip()][:3]
