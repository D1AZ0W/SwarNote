from consultations.providers.base import (
    ProviderError,
    ProviderTimeoutError,
    TranscriptionExtractionProvider,
)
from consultations.providers.mock import MockConsultationProvider


def get_provider(sample_id: str | None = None) -> TranscriptionExtractionProvider:
    from django.conf import settings

    provider_name = getattr(settings, "SWARNOTE_AI_PROVIDER", "mock").strip().lower()
    if provider_name == "mock":
        return MockConsultationProvider(fixture_id=sample_id or "acute-febrile")
    if provider_name == "gemini":
        raise ProviderError("Gemini provider is not yet configured.")
    if provider_name == "whisper-llm":
        raise ProviderError("Whisper-LLM provider is not yet configured.")
    raise ProviderError(f"Unknown SWARNOTE_AI_PROVIDER: {provider_name!r}")


__all__ = [
    "MockConsultationProvider",
    "ProviderError",
    "ProviderTimeoutError",
    "TranscriptionExtractionProvider",
    "get_provider",
]
