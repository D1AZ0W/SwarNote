import builtins
import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from google.genai import errors as genai_errors

from consultations.providers import (
    ProviderError,
    ProviderMalformedOutputError,
    ProviderTimeoutError,
    get_provider,
)
from consultations.providers.gemini import DEFAULT_GEMINI_MODEL, GeminiConsultationProvider
from consultations.providers.whisper_llm import WhisperLLMProvider
from consultations.samples import load_fixture

try:
    import httpx
except ImportError:
    import httpx2 as httpx


class _FakeInteractions:
    def __init__(self, responses=None, error=None):
        self._responses = list(responses or [])
        self._error = error
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if self._error is not None:
            raise self._error
        payload = self._responses.pop(0)
        text = payload if isinstance(payload, str) else json.dumps(payload)
        return SimpleNamespace(output_text=text)


class _FakeClient:
    def __init__(self, responses=None, error=None):
        self.interactions = _FakeInteractions(responses=responses, error=error)


def test_gemini_maps_timeout():
    client = _FakeClient(error=httpx.ReadTimeout("timed out"))
    provider = GeminiConsultationProvider(api_key="test", client=client)

    with pytest.raises(ProviderTimeoutError):
        provider.process_audio(b"audio", "audio/webm")


def test_gemini_maps_sdk_error_and_bad_json():
    api_err = genai_errors.APIError(500, {"error": {"message": "server down"}})
    provider = GeminiConsultationProvider(api_key="test", client=_FakeClient(error=api_err))
    with pytest.raises(ProviderError):
        provider.process_audio(b"audio", "audio/webm")

    bad_json_provider = GeminiConsultationProvider(
        api_key="test",
        client=_FakeClient(responses=["{not json"]),
    )
    with pytest.raises(ProviderMalformedOutputError):
        bad_json_provider.process_audio(b"audio", "audio/webm")


def test_gemini_process_audio_normalizes_mime_and_passes_repair_errors():
    fixture = load_fixture("acute-febrile")
    client = _FakeClient(responses=[fixture])
    provider = GeminiConsultationProvider(api_key="test", model="gemini-4-hydrogen", client=client)

    result = provider.process_audio(
        b"RIFF\x00\x00\x00\x00WAVE",
        "audio/x-wav",
        repair_errors="soap missing",
    )

    assert result["soap"] == fixture["soap"]
    call = client.interactions.calls[0]
    assert call["store"] is False
    assert call["generation_config"] == {"thinking_level": "low"}
    assert call["response_format"]["mime_type"] == "application/json"
    assert call["input"][1]["mime_type"] == "audio/wav"
    assert "soap missing" in call["input"][0]["text"]


def test_gemini_summarize_history_caps_at_three_and_skips_empty():
    client = _FakeClient(
        responses=[{"bullets": ["  Bullet one  ", "", "Bullet two", "Bullet three", "Bullet four"]}]
    )
    provider = GeminiConsultationProvider(api_key="test", client=client)

    assert provider.summarize_history([]) == []
    assert client.interactions.calls == []

    bullets = provider.summarize_history([{"date": "2026-12-01", "status": "signed"}])
    assert bullets == ["Bullet one", "Bullet two", "Bullet three"]


def test_whisper_missing_extra_raises_provider_error(monkeypatch):
    extractor = GeminiConsultationProvider(api_key="test", client=_FakeClient())
    provider = WhisperLLMProvider(extractor=extractor)

    real_import = builtins.__import__

    def fake_import(name, *args, **kwargs):
        if name == "faster_whisper":
            raise ImportError("No module named 'faster_whisper'")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", fake_import)

    with pytest.raises(ProviderError, match="uv sync --extra whisper"):
        provider.process_audio(b"audio", "audio/webm")


def test_whisper_uses_whisper_transcript():
    fixture = load_fixture("gastritis-followup")
    llm_payload = dict(fixture)
    llm_payload["transcript"] = {
        "raw_text": "LLM altered transcript that must be overwritten.",
        "detected_languages": ["en"],
        "segments": [],
    }
    client = _FakeClient(responses=[llm_payload])
    extractor = GeminiConsultationProvider(api_key="test", client=client)

    class _FakeTranscriber:
        def __init__(self):
            self.calls = []

        def transcribe(self, audio_file, initial_prompt=None):
            self.calls.append((audio_file.read(), initial_prompt))
            segs = [
                SimpleNamespace(start=0.0, end=2.5, text="Patient lai pet dukhne cha."),
                SimpleNamespace(start=2.5, end=5.0, text="BP 118/76 mmHg."),
            ]
            return segs, SimpleNamespace(language="ne")

    transcriber = _FakeTranscriber()
    provider = WhisperLLMProvider(extractor=extractor, transcriber=transcriber)

    result = provider.process_audio(b"raw-audio-bytes", "audio/webm", repair_errors="bad field")

    assert provider.name == "whisper-llm"
    assert transcriber.calls[0][0] == b"raw-audio-bytes"
    assert "Paracetamol" in transcriber.calls[0][1]
    assert result["transcript"]["raw_text"] == "Patient lai pet dukhne cha. BP 118/76 mmHg."
    assert result["transcript"]["detected_languages"] == ["ne"]
    assert len(result["transcript"]["segments"]) == 2
    assert "bad field" in client.interactions.calls[0]["input"]


def test_whisper_generator_error_maps_to_provider_error():
    extractor = GeminiConsultationProvider(api_key="test", client=_FakeClient())

    class _ExplodingGeneratorTranscriber:
        def transcribe(self, audio_file, initial_prompt=None):
            def _gen():
                yield SimpleNamespace(start=0.0, end=1.0, text="Patient lai fever cha.")
                raise RuntimeError("corrupt opus packet")

            return _gen(), SimpleNamespace(language="ne")

    provider = WhisperLLMProvider(
        extractor=extractor,
        transcriber=_ExplodingGeneratorTranscriber(),
    )

    with pytest.raises(ProviderError, match="corrupt opus packet"):
        provider.process_audio(b"raw-audio-bytes", "audio/webm")


def test_factory_builds_gemini_and_whisper_providers(settings):
    assert settings.GEMINI_MODEL == DEFAULT_GEMINI_MODEL

    settings.SWARNOTE_AI_PROVIDER = "gemini"
    settings.GEMINI_API_KEY = "fake-key"
    settings.GEMINI_MODEL = "gemini-2.5-flash"

    with patch("consultations.providers.gemini.genai.Client") as mock_client:
        gemini_provider = get_provider()
        assert isinstance(gemini_provider, GeminiConsultationProvider)
        assert gemini_provider.model == DEFAULT_GEMINI_MODEL
        mock_client.assert_called_once()
        http_options = mock_client.call_args.kwargs["http_options"]
        assert http_options.timeout == 25000
        assert http_options.retry_options.attempts == 1

    settings.SWARNOTE_AI_PROVIDER = "whisper-llm"
    settings.GEMINI_MODEL = "gemini-3.5-flash-lite"
    with patch("consultations.providers.gemini.genai.Client"):
        whisper_provider = get_provider()
        assert isinstance(whisper_provider, WhisperLLMProvider)
        assert whisper_provider.extractor.model == "gemini-3.5-flash-lite"
