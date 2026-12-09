from uuid import UUID

from django.db.models import Count, Prefetch
from django.shortcuts import get_object_or_404
from pydantic import ValidationError as PydanticValidationError
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from consultations.schemas import ConsultationExtraction
from core.exceptions import RolePermissionDenied, VisitAlreadySigned
from core.roles import IsDoctor, get_role
from patients.models import Patient, Visit, VisitStatusChoices
from patients.serializers import (
    MedicationSerializer,
    PatientDetailSerializer,
    PatientSerializer,
    SignVisitSerializer,
    SoapNoteSerializer,
    VisitSerializer,
    VisitUpdateSerializer,
    VitalSerializer,
)
from patients.services import (
    create_visit,
    delete_patient,
    delete_visit,
    get_summary,
    reopen_visit,
    sign_visit,
    update_patient,
    update_visit,
)


def _pydantic_error_to_drf(exc: PydanticValidationError) -> ValidationError:
    first = exc.errors()[0] if exc.errors() else None
    if not first:
        return ValidationError("Invalid consultation payload.")
    field_path = ".".join(str(part) for part in first.get("loc", ()))
    msg = str(first.get("msg", "Invalid value."))
    if field_path:
        return ValidationError({field_path: [msg]})
    return ValidationError(msg)


def _visit_prefetch_queryset():
    return (
        Visit.objects.select_related("soap_note")
        .prefetch_related("vitals", "medications")
        .order_by("created_at")
    )


class PatientListCreateView(APIView):
    def get(self, request) -> Response:
        patients = Patient.objects.annotate(visit_count=Count("visits")).order_by("-updated_at")
        return Response(PatientSerializer(patients, many=True).data)

    def post(self, request) -> Response:
        serializer = PatientSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        patient = serializer.save()
        return Response(PatientSerializer(patient).data, status=status.HTTP_201_CREATED)


class PatientDetailView(APIView):
    def get(self, request, patient_id: UUID) -> Response:
        queryset = Patient.objects.annotate(visit_count=Count("visits")).prefetch_related(
            Prefetch("visits", queryset=_visit_prefetch_queryset())
        )
        patient = get_object_or_404(queryset, pk=patient_id)
        return Response(PatientDetailSerializer(patient).data)

    def patch(self, request, patient_id: UUID) -> Response:
        patient = get_object_or_404(Patient, pk=patient_id)
        serializer = PatientSerializer(patient, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = update_patient(patient, serializer.validated_data)
        return Response(PatientSerializer(updated).data)

    def delete(self, request, patient_id: UUID) -> Response:
        patient = get_object_or_404(Patient, pk=patient_id)
        role = get_role(request)
        delete_patient(patient, role)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PatientSummaryView(APIView):
    def get(self, request, patient_id: UUID) -> Response:
        patient = get_object_or_404(Patient, pk=patient_id)
        return Response(get_summary(patient))


class PatientVisitCreateView(APIView):
    def post(self, request, patient_id: UUID) -> Response:
        patient = get_object_or_404(Patient, pk=patient_id)
        role = get_role(request)
        try:
            payload = ConsultationExtraction.model_validate(request.data)
        except PydanticValidationError as exc:
            raise _pydantic_error_to_drf(exc) from exc

        visit = create_visit(patient, payload, role)
        return Response(VisitSerializer(visit).data, status=status.HTTP_201_CREATED)


class VisitDetailView(APIView):
    def get(self, request, visit_id: UUID) -> Response:
        visit = get_object_or_404(
            Visit.objects.select_related("soap_note").prefetch_related("vitals", "medications"),
            pk=visit_id,
        )
        return Response(VisitSerializer(visit).data)

    def patch(self, request, visit_id: UUID) -> Response:
        visit = get_object_or_404(Visit, pk=visit_id)
        role = get_role(request)

        # Enforce immutability before role/payload checks so nurse PATCH on signed -> 409.
        if visit.status == VisitStatusChoices.SIGNED:
            raise VisitAlreadySigned()
        if role == "nurse" and isinstance(request.data, dict) and "medications" in request.data:
            raise RolePermissionDenied("Nurses cannot modify medications or sign clinical notes.")

        serializer = VisitUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        updated = update_visit(visit, serializer.validated_data, role)
        return Response(VisitSerializer(updated).data)

    def delete(self, request, visit_id: UUID) -> Response:
        visit = get_object_or_404(Visit, pk=visit_id)
        role = get_role(request)
        delete_visit(visit, role)
        return Response(status=status.HTTP_204_NO_CONTENT)


class VisitSignView(APIView):
    permission_classes = [IsDoctor]

    def post(self, request, visit_id: UUID) -> Response:
        visit = get_object_or_404(Visit, pk=visit_id)
        role = get_role(request)
        serializer = SignVisitSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        signed = sign_visit(
            visit,
            role,
            acknowledge_warnings=serializer.validated_data["acknowledge_warnings"],
        )
        return Response(VisitSerializer(signed).data)


class VisitReopenView(APIView):
    permission_classes = [IsDoctor]

    def post(self, request, visit_id: UUID) -> Response:
        visit = get_object_or_404(Visit, pk=visit_id)
        role = get_role(request)
        reopened = reopen_visit(visit, role)
        return Response(VisitSerializer(reopened).data)


class VisitExportView(APIView):
    def get(self, request, visit_id: UUID) -> Response:
        export_format = request.query_params.get("format")
        if export_format != "json":
            raise ValidationError({"format": ["Only 'json' export format is supported."]})

        visit = get_object_or_404(
            Visit.objects.select_related("patient", "soap_note").prefetch_related(
                "vitals", "medications"
            ),
            pk=visit_id,
        )
        payload = {
            "visit_id": str(visit.id),
            "status": visit.status,
            "ai_provider": visit.ai_provider,
            "created_by_role": visit.created_by_role,
            "signed_by_role": visit.signed_by_role,
            "signed_at": visit.signed_at.isoformat() if visit.signed_at else None,
            "created_at": visit.created_at.isoformat(),
            "updated_at": visit.updated_at.isoformat(),
            "patient": {
                "id": str(visit.patient.id),
                "full_name": visit.patient.full_name,
                "age": visit.patient.age,
                "sex": visit.patient.sex,
                "phone": visit.patient.phone,
            },
            "transcript": {
                "raw_text": visit.transcript_text,
                "detected_languages": visit.detected_languages,
                "segments": visit.transcript_segments,
            },
            "soap_note": SoapNoteSerializer(visit.soap_note).data,
            "vitals": VitalSerializer(visit.vitals.all(), many=True).data,
            "medications": MedicationSerializer(visit.medications.all(), many=True).data,
            "warnings": visit.warnings,
        }
        return Response(
            payload,
            headers={
                "Content-Disposition": f'attachment; filename="swarnote-visit-{visit.id}.json"'
            },
        )
