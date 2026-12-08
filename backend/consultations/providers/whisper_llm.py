import io
from typing import Any

from consultations.providers.base import ProviderError
from consultations.providers.gemini import GeminiConsultationProvider

WHISPER_INITIAL_PROMPT = (
    "Nepali-English clinical consultation: Patient lai din dekhi fever, cough, "
    "BP mmHg, SpO2, pulse, Temperature, Paracetamol, Azithromycin, Pantoprazole, "
    "Amoxicillin, OD, BD, TDS, cha, huncha, dine."
)


class WhisperLLMProvider:
    name = "whisper-llm"

    def __init__(
        self,
        extractor: GeminiConsultationProvider,
        model_size: str = "large-v3",
        transcriber: Any = None,
    ) -> None:
        self.extractor = extractor
        self.model_size = model_size
        self._transcriber = transcriber

    def _get_transcriber(self) -> Any:
        if self._transcriber is not None:
            return self._transcriber
        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:
            raise ProviderError("Install the whisper extra: uv sync --extra whisper") from exc
        self._transcriber = WhisperModel(self.model_size, device="auto", compute_type="int8")
        return self._transcriber

    def _transcribe(self, audio_bytes: bytes) -> tuple[str, list[str], list[dict[str, Any]]]:
        transcriber = self._get_transcriber()
        segments: list[dict[str, Any]] = []
        try:
            raw_segments, info = transcriber.transcribe(
                io.BytesIO(audio_bytes),
                initial_prompt=WHISPER_INITIAL_PROMPT,
            )
            # faster-whisper decodes lazily during iteration; keep the loop inside try/except.
            for seg in raw_segments:
                text = (getattr(seg, "text", "") or "").strip()
                if not text:
                    continue
                segments.append(
                    {
                        "start_sec": max(0.0, float(getattr(seg, "start", 0.0))),
                        "end_sec": max(0.0, float(getattr(seg, "end", 0.0))),
                        "speaker": "clinician",
                        "text": text,
                    }
                )
        except Exception as exc:
            raise ProviderError(f"Whisper transcription failed: {exc}") from exc

        raw_text = " ".join(segment["text"] for segment in segments).strip()
        if not raw_text:
            raise ProviderError("Whisper produced an empty transcript.")

        language = getattr(info, "language", None)
        detected_languages = [language] if isinstance(language, str) and language else ["ne", "en"]
        return raw_text, detected_languages, segments

    def process_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        repair_errors: str | None = None,
    ) -> dict[str, Any]:
        raw_text, detected_languages, segments = self._transcribe(audio_bytes)
        extracted = self.extractor.extract_from_text(raw_text, repair_errors=repair_errors)
        if not isinstance(extracted, dict):
            return extracted
        result = dict(extracted)
        result["transcript"] = {
            "raw_text": raw_text,
            "detected_languages": detected_languages,
            "segments": segments,
        }
        return result

    def summarize_history(self, visits: list[dict[str, Any]]) -> list[str]:
        return self.extractor.summarize_history(visits)
