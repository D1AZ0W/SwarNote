from django.http import FileResponse
from django.urls import reverse
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.settings import api_settings
from rest_framework.throttling import ScopedRateThrottle, SimpleRateThrottle
from rest_framework.views import APIView

from consultations.providers import ProviderError, get_provider
from consultations.samples import SAMPLES, sample_audio_path
from consultations.services import process_consultation, process_sample
from consultations.upload import MAX_AUDIO_BYTES, validate_upload
from core.exceptions import AIExtractionFailed, AudioTooLarge, MissingAudioInput

# Allow multipart boundary/header overhead when checking raw Content-Length before parsing files.
_MULTIPART_OVERHEAD_BYTES = 64 * 1024


class _ConsultationThrottle(ScopedRateThrottle):
    def get_rate(self) -> str | None:
        return api_settings.DEFAULT_THROTTLE_RATES.get(self.scope)

    def allow_request(self, request, view) -> bool:
        # ScopedRateThrottle overwrites self.scope from view.throttle_scope; preserve class scope
        # so both burst and daily throttles enforce independently on one view.
        if not self.scope:
            self.scope = getattr(view, self.scope_attr, None)
        if not self.scope:
            return True
        self.rate = self.get_rate()
        self.num_requests, self.duration = self.parse_rate(self.rate)
        return SimpleRateThrottle.allow_request(self, request, view)


class ConsultationBurstThrottle(_ConsultationThrottle):
    scope = "consultation_burst"


class ConsultationDailyThrottle(_ConsultationThrottle):
    scope = "consultation_daily"


def _parse_content_length(request) -> int | None:
    raw = request.META.get("CONTENT_LENGTH")
    if not raw:
        return None
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return None
    return value if value >= 0 else None


class ProcessConsultationView(APIView):
    throttle_classes = [ConsultationBurstThrottle, ConsultationDailyThrottle]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request) -> Response:
        content_length = _parse_content_length(request)
        max_body_bytes = MAX_AUDIO_BYTES + _MULTIPART_OVERHEAD_BYTES
        if content_length is not None and content_length > max_body_bytes:
            raise AudioTooLarge()

        if "audio" in request.FILES:
            uploaded_file = request.FILES["audio"]
            audio_bytes, mime_type = validate_upload(uploaded_file, content_length=None)
            try:
                provider = get_provider()
            except ProviderError as exc:
                raise AIExtractionFailed(str(exc)) from exc
            result = process_consultation(audio_bytes, mime_type, provider)
            return Response(result.model_dump(mode="json"), status=status.HTTP_200_OK)

        sample_id = request.data.get("sample_id") if isinstance(request.data, dict) else None
        if not isinstance(sample_id, str) or not sample_id.strip():
            raise MissingAudioInput()

        result = process_sample(sample_id.strip())
        return Response(result.model_dump(mode="json"), status=status.HTTP_200_OK)


class DemoSampleListView(APIView):
    def get(self, request) -> Response:
        payload = []
        for sample in SAMPLES.values():
            audio_url = (
                request.build_absolute_uri(
                    reverse("consultations:demo-sample-audio", kwargs={"sample_id": sample.id})
                )
                if sample_audio_path(sample.id) is not None
                else None
            )
            payload.append(
                {
                    "id": sample.id,
                    "title": sample.title,
                    "description": sample.description,
                    "duration_sec": sample.duration_sec,
                    "audio_url": audio_url,
                }
            )
        return Response(payload, status=status.HTTP_200_OK)


class DemoSampleAudioView(APIView):
    def get(self, request, sample_id: str) -> FileResponse:
        audio_path = sample_audio_path(sample_id)
        if audio_path is None:
            raise NotFound("Sample audio clip has not been recorded yet.")
        return FileResponse(audio_path.open("rb"), content_type="audio/webm")
