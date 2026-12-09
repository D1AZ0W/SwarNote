import base64
import json
from typing import Any

from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from pydantic import BaseModel, Field

from consultations.providers.base import (
    ProviderError,
    ProviderMalformedOutputError,
    ProviderTimeoutError,
)
from consultations.providers.prompts import (
    SUMMARY_PROMPT,
    build_extraction_prompt,
    build_text_extraction_prompt,
)
from consultations.schemas import AIExtraction

try:
    import httpx
except ImportError:
    import httpx2 as httpx  # type: ignore[no-redef]

try:
    from google.genai._interactions import APITimeoutError as InteractionsTimeoutError
    from google.genai._interactions import GeminiNextGenAPIClientError
except ImportError:  # pragma: no cover
    InteractionsTimeoutError = ()  # type: ignore[assignment,misc]
    GeminiNextGenAPIClientError = ()  # type: ignore[assignment,misc]

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
_DEPRECATED_MODEL_PREFIXES = ("gemini-2.5", "gemini-2.0", "gemini-1.5")

_MIME_ALIASES = {
    "audio/x-wav": "audio/wav",
}


def resolve_gemini_model(configured_model: str | None) -> str:
    cleaned = (configured_model or "").strip()
    if not cleaned or cleaned.startswith(_DEPRECATED_MODEL_PREFIXES):
        return DEFAULT_GEMINI_MODEL
    return cleaned


class _SummaryResponse(BaseModel):
    bullets: list[str] = Field(default_factory=list)


def _is_timeout_exception(exc: BaseException) -> bool:
    if isinstance(exc, (TimeoutError, httpx.TimeoutException)):
        return True
    if InteractionsTimeoutError and isinstance(exc, InteractionsTimeoutError):
        return True
    cause = getattr(exc, "__cause__", None)
    if cause is not None and _is_timeout_exception(cause):
        return True
    return False


class GeminiConsultationProvider:
    name = "gemini-flash"

    def __init__(
        self,
        api_key: str,
        model: str = DEFAULT_GEMINI_MODEL,
        timeout_s: float = 25.0,
        client: Any = None,
    ) -> None:
        if client is None and not api_key:
            raise ProviderError("GEMINI_API_KEY is required for the Gemini provider.")
        self.model = model or DEFAULT_GEMINI_MODEL
        self.timeout_s = timeout_s
        self._client = client or genai.Client(
            api_key=api_key,
            http_options=genai_types.HttpOptions(
                timeout=int(timeout_s * 1000),
                retry_options=genai_types.HttpRetryOptions(attempts=1),
            ),
        )

    def _call_interactions(
        self,
        *,
        input_payload: Any,
        schema_cls: type[BaseModel],
    ) -> dict[str, Any]:
        try:
            interaction = self._client.interactions.create(
                model=self.model,
                input=input_payload,
                generation_config={"thinking_level": "low"},
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": schema_cls.model_json_schema(),
                },
                store=False,
                timeout=self.timeout_s,
            )
        except Exception as exc:
            if _is_timeout_exception(exc):
                raise ProviderTimeoutError("Gemini request timed out.") from exc
            if isinstance(
                exc,
                (genai_errors.APIError, genai_errors.ContinuationInterruptedError),
            ) or (GeminiNextGenAPIClientError and isinstance(exc, GeminiNextGenAPIClientError)):
                raise ProviderError(f"Gemini API error: {exc}") from exc
            raise ProviderError(f"Unexpected Gemini provider failure: {exc}") from exc

        raw_output = getattr(interaction, "output_text", None)
        if not raw_output or not isinstance(raw_output, str):
            raise ProviderMalformedOutputError("Gemini returned an empty response.")

        try:
            parsed = json.loads(raw_output)
        except json.JSONDecodeError as exc:
            raise ProviderMalformedOutputError("Gemini returned non-JSON output.") from exc

        if not isinstance(parsed, dict):
            raise ProviderMalformedOutputError("Gemini JSON output must be an object.")
        return parsed

    def process_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        repair_errors: str | None = None,
    ) -> dict[str, Any]:
        normalized_mime = _MIME_ALIASES.get(mime_type, mime_type)
        encoded_audio = base64.b64encode(audio_bytes).decode("ascii")
        prompt = build_extraction_prompt(repair_errors=repair_errors)
        return self._call_interactions(
            input_payload=[
                {"type": "text", "text": prompt},
                {"type": "audio", "data": encoded_audio, "mime_type": normalized_mime},
            ],
            schema_cls=AIExtraction,
        )

    def extract_from_text(
        self,
        raw_text: str,
        repair_errors: str | None = None,
    ) -> dict[str, Any]:
        prompt = build_text_extraction_prompt(raw_text=raw_text, repair_errors=repair_errors)
        return self._call_interactions(
            input_payload=prompt,
            schema_cls=AIExtraction,
        )

    def summarize_history(self, visits: list[dict[str, Any]]) -> list[str]:
        if not visits:
            return []
        prompt = SUMMARY_PROMPT.format(visits_json=json.dumps(visits, ensure_ascii=False))
        parsed = self._call_interactions(
            input_payload=prompt,
            schema_cls=_SummaryResponse,
        )
        bullets = parsed.get("bullets")
        if not isinstance(bullets, list):
            raise ProviderError("Gemini summary output did not include a bullets list.")
        return [str(item).strip() for item in bullets if str(item).strip()][:3]
