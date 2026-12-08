from unittest.mock import patch

import pytest
from django.db import DatabaseError
from django.http import Http404
from rest_framework.decorators import api_view
from rest_framework.exceptions import MethodNotAllowed, NotFound, Throttled, ValidationError
from rest_framework.test import APIClient, APIRequestFactory

from core.exceptions import (
    RolePermissionDenied,
    VisitAlreadySigned,
    api_exception_handler,
)
from core.roles import IsDoctor, get_role


@pytest.mark.django_db
def test_health_ok():
    client = APIClient()
    response = client.get("/api/health/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


@pytest.mark.django_db
def test_health_database_unavailable_503():
    client = APIClient()
    with patch("core.views.connection.cursor", side_effect=DatabaseError("db down")):
        response = client.get("/api/health/")
    assert response.status_code == 503
    assert response.json() == {
        "code": "DATABASE_UNAVAILABLE",
        "detail": "Database connection check failed.",
    }


@pytest.mark.django_db
def test_unknown_role_400():
    client = APIClient()
    response = client.get("/api/health/", headers={"X-SwarNote-Role": "admin"})
    assert response.status_code == 400
    body = response.json()
    assert set(body.keys()) == {"code", "detail"}
    assert body["code"] == "INVALID_ROLE"


def test_missing_role_defaults_doctor():
    request = APIRequestFactory().get("/api/health/")
    assert get_role(request) == "doctor"


def test_role_header_strips_and_lowercases():
    request = APIRequestFactory().get("/api/health/", HTTP_X_SWARNOTE_ROLE="  Nurse ")
    assert get_role(request) == "nurse"


def test_is_doctor_permission_blocks_nurse():
    request = APIRequestFactory().post("/api/visits/1/sign/", HTTP_X_SWARNOTE_ROLE="nurse")
    with pytest.raises(RolePermissionDenied) as exc_info:
        IsDoctor().has_permission(request, None)
    assert exc_info.value.status_code == 403
    assert exc_info.value.default_code == "ROLE_PERMISSION_DENIED"


def test_unhandled_exception_is_structured_500():
    @api_view(["GET"])
    def exploding_view(request):
        raise RuntimeError("sensitive internal traceback detail")

    request = APIRequestFactory().get("/api/explode/")
    response = exploding_view(request)
    response.render()
    assert response.status_code == 500
    assert set(response.data.keys()) == {"code", "detail"}
    assert response.data["code"] == "INTERNAL_ERROR"
    assert "sensitive" not in response.data["detail"]


def test_exception_handler_maps_drf_and_api_errors():
    api_resp = api_exception_handler(VisitAlreadySigned(), {})
    assert api_resp.status_code == 409
    assert api_resp.data == {
        "code": "VISIT_ALREADY_SIGNED",
        "detail": "Signed visits cannot be modified.",
    }

    val_resp = api_exception_handler(ValidationError({"age": ["Must be between 0 and 120."]}), {})
    assert val_resp.status_code == 400
    assert val_resp.data == {
        "code": "VALIDATION_ERROR",
        "detail": "age: Must be between 0 and 120.",
    }

    nested_val_resp = api_exception_handler(
        ValidationError({"medications": [{}, {"name": ["This field is required."]}]}),
        {},
    )
    assert nested_val_resp.status_code == 400
    assert nested_val_resp.data == {
        "code": "VALIDATION_ERROR",
        "detail": "medications.name: This field is required.",
    }

    not_found_resp = api_exception_handler(Http404(), {})
    assert not_found_resp.status_code == 404
    assert not_found_resp.data["code"] == "NOT_FOUND"

    drf_not_found_resp = api_exception_handler(NotFound("Patient not found."), {})
    assert drf_not_found_resp.status_code == 404
    assert drf_not_found_resp.data == {"code": "NOT_FOUND", "detail": "Patient not found."}

    throttled_resp = api_exception_handler(Throttled(wait=12.4), {})
    assert throttled_resp.status_code == 429
    assert throttled_resp.data["code"] == "RATE_LIMIT_EXCEEDED"
    assert throttled_resp["Retry-After"] == "13"

    method_resp = api_exception_handler(MethodNotAllowed("POST"), {})
    assert method_resp.status_code == 405
    assert method_resp.data["code"] == "METHOD_NOT_ALLOWED"
