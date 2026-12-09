import logging
import math
from typing import Any

from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import (
    APIException,
    MethodNotAllowed,
    NotFound,
    Throttled,
    ValidationError,
)
from rest_framework.response import Response

logger = logging.getLogger(__name__)


class ApiError(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "API_ERROR"
    default_detail = "Request could not be processed."


class InvalidRole(ApiError):
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "INVALID_ROLE"
    default_detail = "Invalid X-SwarNote-Role header. Must be 'doctor' or 'nurse'."


class RolePermissionDenied(ApiError):
    status_code = status.HTTP_403_FORBIDDEN
    default_code = "ROLE_PERMISSION_DENIED"
    default_detail = "Nurses cannot modify medications or sign clinical notes."


class VisitAlreadySigned(ApiError):
    status_code = status.HTTP_409_CONFLICT
    default_code = "VISIT_ALREADY_SIGNED"
    default_detail = "Signed visits cannot be modified."


class VisitNotSigned(ApiError):
    status_code = status.HTTP_409_CONFLICT
    default_code = "VISIT_NOT_SIGNED"
    default_detail = "Only signed visits can be reopened for editing."


class UnverifiedMedications(ApiError):
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "UNVERIFIED_MEDICATIONS"
    default_detail = "Verify or acknowledge flagged medications before signing."


class AudioTooLarge(ApiError):
    status_code = status.HTTP_413_REQUEST_ENTITY_TOO_LARGE
    default_code = "AUDIO_TOO_LARGE"
    default_detail = "Uploaded audio exceeds the 10 MB limit."


class InvalidAudioFile(ApiError):
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "INVALID_AUDIO_FILE"
    default_detail = "Invalid or unsupported audio file."


class MissingAudioInput(ApiError):
    status_code = status.HTTP_400_BAD_REQUEST
    default_code = "MISSING_AUDIO_INPUT"
    default_detail = "Provide an audio file or a valid sample_id."


class AIExtractionFailed(ApiError):
    status_code = status.HTTP_502_BAD_GATEWAY
    default_code = "AI_EXTRACTION_FAILED"
    default_detail = "Failed to extract a valid structured clinical note."


class AIProviderTimeout(ApiError):
    status_code = status.HTTP_504_GATEWAY_TIMEOUT
    default_code = "AI_PROVIDER_TIMEOUT"
    default_detail = "AI provider timed out while processing the consultation."


def _first_validation_error(detail: Any, prefix: str = "") -> str:
    if isinstance(detail, dict):
        for key, value in detail.items():
            if key == "non_field_errors":
                next_prefix = prefix
            elif prefix:
                next_prefix = f"{prefix}.{key}"
            else:
                next_prefix = str(key)
            return _first_validation_error(value, next_prefix)
        return "Invalid request payload."
    if isinstance(detail, list):
        for item in detail:
            if item:
                return _first_validation_error(item, prefix)
        return "Invalid request payload."
    message = str(detail)
    return f"{prefix}: {message}" if prefix else message


def api_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    # Lazy import avoids a circular import when DRF loads DEFAULT_PERMISSION_CLASSES
    # (core.roles -> core.exceptions) during rest_framework.views initialization.
    from rest_framework.views import set_rollback

    set_rollback()

    if isinstance(exc, ApiError):
        codes = exc.get_codes()
        code = codes if isinstance(codes, str) else exc.default_code
        return Response(
            {"code": code, "detail": str(exc.detail)},
            status=exc.status_code,
        )

    if isinstance(exc, ValidationError):
        return Response(
            {"code": "VALIDATION_ERROR", "detail": _first_validation_error(exc.detail)},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if isinstance(exc, (NotFound, Http404)):
        detail = str(exc.detail) if isinstance(exc, NotFound) else (str(exc) or "Not found.")
        return Response(
            {"code": "NOT_FOUND", "detail": detail},
            status=status.HTTP_404_NOT_FOUND,
        )

    if isinstance(exc, Throttled):
        headers = {"Retry-After": str(math.ceil(exc.wait))} if exc.wait is not None else None
        return Response(
            {"code": "RATE_LIMIT_EXCEEDED", "detail": str(exc.detail)},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
            headers=headers,
        )

    if isinstance(exc, MethodNotAllowed):
        return Response(
            {"code": "METHOD_NOT_ALLOWED", "detail": str(exc.detail)},
            status=status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    if isinstance(exc, APIException):
        code = str(exc.default_code).upper()
        return Response(
            {"code": code, "detail": str(exc.detail)},
            status=exc.status_code,
        )

    logger.exception("Unhandled API exception", exc_info=exc)
    return Response(
        {"code": "INTERNAL_ERROR", "detail": "Something went wrong on our side."},
        status=status.HTTP_500_INTERNAL_SERVER_ERROR,
    )
