import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from consultations.providers.gemini import GeminiConsultationProvider
from consultations.providers.mock import MockConsultationProvider
from consultations.samples import SAMPLES, load_fixture
from consultations.services import process_sample, summarize_patient_history
from consultations.upload import MAX_AUDIO_BYTES, validate_upload
from core.exceptions import AIProviderTimeout, AudioTooLarge

WEBM_BYTES = b"\x1a\x45\xdf\xa3" + b"\x00" * 64
WAV_BYTES = b"RIFF\x24\x00\x00\x00WAVEfmt " + b"\x00" * 32


def test_process_sample_returns_section5_shape():
    client = APIClient()
    response = client.post(
        "/api/consultations/process/",
        {"sample_id": "acute-febrile"},
        format="json",
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body.keys()) == {
        "transcript",
        "soap",
        "vitals",
        "medications",
        "warnings",
        "meta",
    }
    assert body["meta"]["provider"] == "mock"
    assert body["meta"]["schema_retries"] == 0


def test_incomplete_prescription_flags_two_meds():
    client = APIClient()
    response = client.post(
        "/api/consultations/process/",
        {"sample_id": "incomplete-prescription"},
        format="json",
    )

    assert response.status_code == 200
    body = response.json()
    assert len(body["medications"]) == 2
    assert all(med["needs_verification"] is True for med in body["medications"])
    missing_warnings = [w for w in body["warnings"] if w["code"] == "MISSING_DOSAGE"]
    assert len(missing_warnings) == 2


def test_malformed_then_valid_sets_retry_1():
    bad_payload = {"transcript": {"raw_text": ""}}
    good_payload = load_fixture("gastritis-followup")
    provider = MockConsultationProvider(responses=[bad_payload, good_payload])

    audio = SimpleUploadedFile("clip.webm", WEBM_BYTES, content_type="audio/webm")
    with patch("consultations.views.get_provider", return_value=provider):
        response = APIClient().post("/api/consultations/process/", {"audio": audio})

    assert response.status_code == 200
    body = response.json()
    assert body["meta"]["schema_retries"] == 1
    assert body["soap"]["assessment"] == good_payload["soap"]["assessment"]


def test_malformed_twice_returns_502():
    bad_payload = {"transcript": {"raw_text": ""}}
    provider = MockConsultationProvider(responses=[bad_payload, bad_payload])

    audio = SimpleUploadedFile("clip.webm", WEBM_BYTES, content_type="audio/webm")
    with patch("consultations.views.get_provider", return_value=provider):
        response = APIClient().post("/api/consultations/process/", {"audio": audio})

    assert response.status_code == 502
    assert response.json()["code"] == "AI_EXTRACTION_FAILED"


def test_provider_timeout_returns_504():
    provider = MockConsultationProvider(raise_timeout=True)
    audio = SimpleUploadedFile("clip.webm", WEBM_BYTES, content_type="audio/webm")
    with patch("consultations.views.get_provider", return_value=provider):
        response = APIClient().post("/api/consultations/process/", {"audio": audio})

    assert response.status_code == 504
    assert response.json()["code"] == "AI_PROVIDER_TIMEOUT"


def test_upload_too_large_413():
    oversized = SimpleUploadedFile(
        "big.webm",
        WEBM_BYTES + b"\x00" * (11 * 1024 * 1024 - len(WEBM_BYTES)),
        content_type="audio/webm",
    )
    response = APIClient().post("/api/consultations/process/", {"audio": oversized})

    assert response.status_code == 413
    assert response.json()["code"] == "AUDIO_TOO_LARGE"


def test_upload_exact_ten_mb_allowed():
    exact_10mb = SimpleUploadedFile(
        "exact.webm",
        WEBM_BYTES + b"\x00" * (MAX_AUDIO_BYTES - len(WEBM_BYTES)),
        content_type="audio/webm",
    )
    response = APIClient().post("/api/consultations/process/", {"audio": exact_10mb})
    assert response.status_code == 200


def test_upload_empty_400():
    empty = SimpleUploadedFile("empty.webm", b"", content_type="audio/webm")
    response = APIClient().post("/api/consultations/process/", {"audio": empty})

    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_AUDIO_FILE"


def test_upload_bad_mime_400():
    bad_mime = SimpleUploadedFile("note.txt", b"hello world", content_type="text/plain")
    response = APIClient().post("/api/consultations/process/", {"audio": bad_mime})

    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_AUDIO_FILE"


def test_upload_corrupt_header_400():
    corrupt = SimpleUploadedFile(
        "corrupt.webm",
        b"not-a-valid-webm-header",
        content_type="audio/webm",
    )
    response = APIClient().post("/api/consultations/process/", {"audio": corrupt})

    assert response.status_code == 400
    assert response.json()["code"] == "INVALID_AUDIO_FILE"


def test_upload_accepts_codec_params():
    opus_webm = SimpleUploadedFile(
        "recording.webm",
        WEBM_BYTES,
        content_type="audio/webm;codecs=opus",
    )
    response = APIClient().post("/api/consultations/process/", {"audio": opus_webm})

    assert response.status_code == 200
    assert response.json()["meta"]["provider"] == "mock"


def test_upload_accepts_wav_with_codec_params():
    wav = SimpleUploadedFile("recording.wav", WAV_BYTES, content_type="audio/x-wav; charset=binary")
    response = APIClient().post("/api/consultations/process/", {"audio": wav})
    assert response.status_code == 200


def test_missing_input_400():
    response = APIClient().post("/api/consultations/process/", {}, format="json")

    assert response.status_code == 400
    assert response.json()["code"] == "MISSING_AUDIO_INPUT"


def test_unknown_sample_400():
    response = APIClient().post(
        "/api/consultations/process/",
        {"sample_id": "nonexistent-clip"},
        format="json",
    )

    assert response.status_code == 400
    assert response.json()["code"] == "MISSING_AUDIO_INPUT"


def test_throttle_burst_429(settings):
    rest_framework_cfg = dict(settings.REST_FRAMEWORK)
    rest_framework_cfg["DEFAULT_THROTTLE_RATES"] = {
        "consultation_burst": "2/min",
        "consultation_daily": "60/day",
    }
    settings.REST_FRAMEWORK = rest_framework_cfg

    client = APIClient()
    payload = {"sample_id": "acute-febrile"}
    first = client.post("/api/consultations/process/", payload, format="json")
    second = client.post("/api/consultations/process/", payload, format="json")
    third = client.post("/api/consultations/process/", payload, format="json")

    assert first.status_code == 200
    assert second.status_code == 200
    assert third.status_code == 429
    assert third.json()["code"] == "RATE_LIMIT_EXCEEDED"


def test_samples_list_audio_url_null_when_unrecorded(monkeypatch, tmp_path):
    monkeypatch.setattr("consultations.samples.SAMPLE_AUDIO_DIR", tmp_path)
    client = APIClient()
    list_resp = client.get("/api/demo/samples/")

    assert list_resp.status_code == 200
    samples = list_resp.json()
    assert len(samples) == len(SAMPLES)
    assert all(item["audio_url"] is None for item in samples)

    audio_resp = client.get("/api/demo/samples/acute-febrile/audio/")
    assert audio_resp.status_code == 404
    assert audio_resp.json()["code"] == "NOT_FOUND"


def test_samples_list_and_stream_when_recorded(tmp_path):
    clip = tmp_path / "acute-febrile.webm"
    clip.write_bytes(WEBM_BYTES)

    with patch(
        "consultations.views.sample_audio_path",
        side_effect=lambda sid: clip if sid == "acute-febrile" else None,
    ):
        client = APIClient()
        list_resp = client.get("/api/demo/samples/")
        assert list_resp.status_code == 200
        by_id = {item["id"]: item for item in list_resp.json()}
        expected_suffix = "/api/demo/samples/acute-febrile/audio/"
        assert by_id["acute-febrile"]["audio_url"].endswith(expected_suffix)
        assert by_id["gastritis-followup"]["audio_url"] is None

        audio_resp = client.get("/api/demo/samples/acute-febrile/audio/")
        assert audio_resp.status_code == 200
        assert audio_resp["Content-Type"] == "audio/webm"
        assert b"".join(audio_resp.streaming_content) == WEBM_BYTES


def test_process_sample_unrecorded_non_mock_uses_fixture_provider():
    fake_provider = MockConsultationProvider()
    fake_provider.name = "gemini-flash"

    with (
        patch("consultations.services.sample_audio_path", return_value=None),
        patch("consultations.services.get_provider", return_value=fake_provider),
    ):
        result = process_sample("acute-febrile")

    assert result.meta is not None
    assert result.meta.provider == "fixture"


def test_summarize_patient_history_trims_and_caps_at_three():
    provider = MockConsultationProvider(
        summary=["  First point  ", "", "Second point", "Third point", "Fourth point"]
    )
    with patch("consultations.services.get_provider", return_value=provider):
        bullets = summarize_patient_history([{"date": "2026-12-01", "status": "signed"}])

    assert bullets == ["First point", "Second point", "Third point"]
    assert summarize_patient_history([]) == []


def test_summarize_patient_history_maps_timeout():
    provider = MockConsultationProvider(raise_timeout=True)
    with patch("consultations.services.get_provider", return_value=provider):
        with pytest.raises(AIProviderTimeout):
            summarize_patient_history([{"date": "2026-12-01", "status": "signed"}])


def test_validate_upload_checks_size_before_reading():
    class _ExplodingFile:
        size = 100
        content_type = "audio/webm"

        def read(self, n=-1):
            raise AssertionError("read() must not be called when content_length > 10MB")

    with pytest.raises(AudioTooLarge):
        validate_upload(_ExplodingFile(), content_length=MAX_AUDIO_BYTES + 1)


@pytest.mark.parametrize(
    ("filename", "mime_type", "payload"),
    [
        ("clip.mp3", "audio/mpeg", b"ID3\x03\x00" + b"\x00" * 16),
        ("clip_sync.mp3", "audio/mpeg", b"\xff\xfb\x90\x00" + b"\x00" * 16),
        ("clip.m4a", "audio/mp4", b"\x00\x00\x00\x18ftypM4A " + b"\x00" * 16),
        ("clip.ogg", "audio/ogg", b"OggS\x00\x02" + b"\x00" * 16),
    ],
)
def test_upload_accepts_other_allowed_magic_headers(filename, mime_type, payload):
    uploaded = SimpleUploadedFile(filename, payload, content_type=mime_type)
    response = APIClient().post("/api/consultations/process/", {"audio": uploaded})
    assert response.status_code == 200


def test_malformed_json_triggers_single_retry_and_recovers():
    good_payload = load_fixture("gastritis-followup")

    class _FakeInteractions:
        def __init__(self):
            self.calls = []
            self._outputs = ["{not valid json", json.dumps(good_payload)]

        def create(self, **kwargs):
            self.calls.append(kwargs)
            return SimpleNamespace(output_text=self._outputs.pop(0))

    fake_client = SimpleNamespace(interactions=_FakeInteractions())
    provider = GeminiConsultationProvider(api_key="test", client=fake_client)
    audio = SimpleUploadedFile("clip.webm", WEBM_BYTES, content_type="audio/webm")

    with patch("consultations.views.get_provider", return_value=provider):
        response = APIClient().post("/api/consultations/process/", {"audio": audio})

    assert response.status_code == 200
    body = response.json()
    assert body["meta"]["schema_retries"] == 1
    assert len(fake_client.interactions.calls) == 2
    assert "non-JSON" in fake_client.interactions.calls[1]["input"][0]["text"]


def test_process_non_object_json_returns_400_missing_input():
    response = APIClient().post(
        "/api/consultations/process/",
        ["not-an-object"],
        format="json",
    )
    assert response.status_code == 400
    assert response.json()["code"] == "MISSING_AUDIO_INPUT"


def test_process_sample_unrecorded_gemini_without_key_uses_fixture(settings, monkeypatch, tmp_path):
    monkeypatch.setattr("consultations.samples.SAMPLE_AUDIO_DIR", tmp_path)
    settings.SWARNOTE_AI_PROVIDER = "gemini"
    settings.GEMINI_API_KEY = ""

    response = APIClient().post(
        "/api/consultations/process/",
        {"sample_id": "acute-febrile"},
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["meta"]["provider"] == "fixture"


def test_process_upload_misconfigured_provider_returns_502(settings):
    settings.SWARNOTE_AI_PROVIDER = "gemini"
    settings.GEMINI_API_KEY = ""

    audio = SimpleUploadedFile("clip.webm", WEBM_BYTES, content_type="audio/webm")
    response = APIClient().post("/api/consultations/process/", {"audio": audio})
    assert response.status_code == 502
    assert response.json()["code"] == "AI_EXTRACTION_FAILED"
