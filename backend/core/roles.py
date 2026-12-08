from typing import Literal

from rest_framework.permissions import BasePermission

from core.exceptions import InvalidRole, RolePermissionDenied

Role = Literal["doctor", "nurse"]

ROLE_HEADER = "X-SwarNote-Role"


def get_role(request) -> Role:
    raw = request.headers.get(ROLE_HEADER)
    if raw is None:
        return "doctor"
    normalized = raw.strip().lower()
    if normalized == "doctor":
        return "doctor"
    if normalized == "nurse":
        return "nurse"
    raise InvalidRole(f"Unknown role '{raw.strip()}'. Expected 'doctor' or 'nurse'.")


class ValidRole(BasePermission):
    def has_permission(self, request, view) -> bool:
        get_role(request)
        return True


class IsDoctor(BasePermission):
    def has_permission(self, request, view) -> bool:
        if get_role(request) != "doctor":
            raise RolePermissionDenied("Nurses cannot modify medications or sign clinical notes.")
        return True
