from consultations.providers.base import (
    ProviderError,
    ProviderMalformedOutputError,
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
        from consultations.providers.gemini import (
            GeminiConsultationProvider,
            resolve_gemini_model,
        )

        return GeminiConsultationProvider(
            api_key=getattr(settings, "GEMINI_API_KEY", ""),
            model=resolve_gemini_model(getattr(settings, "GEMINI_MODEL", "")),
        )
    if provider_name == "whisper-llm":
        from consultations.providers.gemini import (
            GeminiConsultationProvider,
            resolve_gemini_model,
        )
        from consultations.providers.whisper_llm import WhisperLLMProvider

        extractor = GeminiConsultationProvider(
            api_key=getattr(settings, "GEMINI_API_KEY", ""),
            model=resolve_gemini_model(getattr(settings, "GEMINI_MODEL", "")),
        )
        return WhisperLLMProvider(
            extractor=extractor,
            model_size=getattr(settings, "WHISPER_MODEL", "large-v3"),
        )
    raise ProviderError(f"Unknown SWARNOTE_AI_PROVIDER: {provider_name!r}")


__all__ = [
    "MockConsultationProvider",
    "ProviderError",
    "ProviderMalformedOutputError",
    "ProviderTimeoutError",
    "TranscriptionExtractionProvider",
    "get_provider",
]
