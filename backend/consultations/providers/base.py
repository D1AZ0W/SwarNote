from typing import Any, Protocol


class ProviderError(Exception):
    pass


class ProviderMalformedOutputError(ProviderError):
    pass


class ProviderTimeoutError(ProviderError):
    pass


class TranscriptionExtractionProvider(Protocol):
    name: str

    def process_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        repair_errors: str | None = None,
    ) -> dict[str, Any]: ...

    def summarize_history(self, visits: list[dict[str, Any]]) -> list[str]: ...
