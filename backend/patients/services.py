from typing import Any

from django.db import transaction
from django.utils import timezone

from consultations.safety import enforce_medication_safety
from consultations.schemas import (
    ConsultationExtraction,
    EvidenceSpan,
    Warning,
)
from consultations.schemas import (
    Medication as MedicationSchema,
)
from consultations.schemas import (
    Vital as VitalSchema,
)
from consultations.spans import repair_extraction_spans, repair_span
from core.exceptions import (
    RolePermissionDenied,
    UnverifiedMedications,
    VisitAlreadySigned,
    VisitNotSigned,
)
from core.roles import Role
from patients.models import (
    Medication,
    Patient,
    SoapNote,
    Visit,
    VisitStatusChoices,
    Vital,
)

_VISIT_PREFETCH_FIELDS = ("vitals", "medications")


def _load_visit_with_relations(visit_id: Any) -> Visit:
    return (
        Visit.objects.select_related("patient", "soap_note")
        .prefetch_related(*_VISIT_PREFETCH_FIELDS)
        .get(pk=visit_id)
    )


def _med_model_to_schema(med: Medication) -> MedicationSchema:
    span = EvidenceSpan.model_validate(med.evidence_span) if med.evidence_span else None
    return MedicationSchema(
        name=med.name,
        dose=med.dose,
        frequency=med.frequency,
        duration=med.duration,
        confidence=med.confidence,
        needs_verification=med.needs_verification,
        verified_by_clinician=med.verified_by_clinician,
        evidence_span=span,
    )


def _create_vitals(visit: Visit, vitals: list[VitalSchema]) -> None:
    if not vitals:
        return
    Vital.objects.bulk_create(
        [
            Vital(
                visit=visit,
                type=v.type,
                label=v.label,
                value=v.value,
                unit=v.unit,
                confidence=v.confidence,
                evidence_span=v.evidence_span.model_dump() if v.evidence_span else None,
            )
            for v in vitals
        ]
    )


def _create_medications(visit: Visit, medications: list[MedicationSchema]) -> None:
    if not medications:
        return
    Medication.objects.bulk_create(
        [
            Medication(
                visit=visit,
                name=m.name,
                dose=m.dose,
                frequency=m.frequency,
                duration=m.duration,
                confidence=m.confidence,
                needs_verification=m.needs_verification,
                verified_by_clinician=m.verified_by_clinician,
                evidence_span=m.evidence_span.model_dump() if m.evidence_span else None,
            )
            for m in medications
        ]
    )


@transaction.atomic
def update_patient(patient: Patient, data: dict[str, Any]) -> Patient:
    for field, value in data.items():
        setattr(patient, field, value)
    patient.save()
    return patient


@transaction.atomic
def delete_patient(patient: Patient, role: Role) -> None:
    if role != "doctor":
        raise RolePermissionDenied("Only doctors can delete patient records.")
    locked_patient = Patient.objects.select_for_update().get(pk=patient.pk)
    locked_patient.delete()


@transaction.atomic
def create_visit(patient: Patient, payload: ConsultationExtraction, role: Role) -> Visit:
    if role == "nurse" and any(med.verified_by_clinician for med in payload.medications):
        raise RolePermissionDenied("Nurses cannot mark medications as verified.")

    repaired = repair_extraction_spans(payload)
    safe_meds, safe_warnings = enforce_medication_safety(repaired.medications, repaired.warnings)
    ai_provider = repaired.meta.provider if repaired.meta is not None else "manual"

    visit = Visit.objects.create(
        patient=patient,
        status=VisitStatusChoices.DRAFT,
        transcript_text=repaired.transcript.raw_text,
        transcript_segments=[seg.model_dump() for seg in repaired.transcript.segments],
        detected_languages=list(repaired.transcript.detected_languages),
        warnings=[w.model_dump() for w in safe_warnings],
        ai_provider=ai_provider,
        created_by_role=role,
    )
    SoapNote.objects.create(
        visit=visit,
        subjective=repaired.soap.subjective,
        objective=repaired.soap.objective,
        assessment=repaired.soap.assessment,
        plan=repaired.soap.plan,
    )
    _create_vitals(visit, repaired.vitals)
    _create_medications(visit, safe_meds)
    patient.save(update_fields=["updated_at"])
    return _load_visit_with_relations(visit.pk)


@transaction.atomic
def update_visit(visit: Visit, data: dict[str, Any], role: Role) -> Visit:
    # Avoid select_related("soap_note") on FOR UPDATE: reverse OneToOne emits a LEFT OUTER JOIN,
    # which PostgreSQL rejects with FeatureNotSupported.
    locked_visit = Visit.objects.select_for_update().select_related("patient").get(pk=visit.pk)
    if locked_visit.status == VisitStatusChoices.SIGNED:
        raise VisitAlreadySigned()

    if role == "nurse" and "medications" in data:
        raise RolePermissionDenied("Nurses cannot modify medications or sign clinical notes.")

    transcript_changed = (
        "transcript_text" in data and data["transcript_text"] != locked_visit.transcript_text
    )
    if "transcript_text" in data:
        locked_visit.transcript_text = data["transcript_text"]

    if "soap_note" in data and data["soap_note"] is not None:
        soap_note, _ = SoapNote.objects.get_or_create(visit=locked_visit)
        soap_data = data["soap_note"]
        for field in ("subjective", "objective", "assessment", "plan"):
            if field in soap_data:
                setattr(soap_note, field, soap_data[field])
        soap_note.save()

    raw_text = locked_visit.transcript_text

    if "vitals" in data:
        incoming_vitals = [VitalSchema.model_validate(v) for v in data["vitals"]]
        repaired_vitals = [
            v.model_copy(update={"evidence_span": repair_span(raw_text, v.evidence_span)})
            for v in incoming_vitals
        ]
        locked_visit.vitals.all().delete()
        _create_vitals(locked_visit, repaired_vitals)
    elif transcript_changed:
        existing_vitals = list(locked_visit.vitals.all())
        for vital_obj in existing_vitals:
            span = (
                EvidenceSpan.model_validate(vital_obj.evidence_span)
                if vital_obj.evidence_span
                else None
            )
            repaired_span = repair_span(raw_text, span)
            vital_obj.evidence_span = repaired_span.model_dump() if repaired_span else None
        if existing_vitals:
            Vital.objects.bulk_update(existing_vitals, ["evidence_span"])

    existing_warnings = [Warning.model_validate(w) for w in (locked_visit.warnings or [])]

    if "medications" in data:
        incoming_meds = [MedicationSchema.model_validate(m) for m in data["medications"]]
        repaired_meds = [
            m.model_copy(update={"evidence_span": repair_span(raw_text, m.evidence_span)})
            for m in incoming_meds
        ]
        safe_meds, safe_warnings = enforce_medication_safety(repaired_meds, existing_warnings)
        locked_visit.medications.all().delete()
        _create_medications(locked_visit, safe_meds)
        locked_visit.warnings = [w.model_dump() for w in safe_warnings]
    else:
        existing_meds = list(locked_visit.medications.all())
        if transcript_changed and existing_meds:
            for med_obj in existing_meds:
                span = (
                    EvidenceSpan.model_validate(med_obj.evidence_span)
                    if med_obj.evidence_span
                    else None
                )
                repaired_span = repair_span(raw_text, span)
                med_obj.evidence_span = repaired_span.model_dump() if repaired_span else None
            Medication.objects.bulk_update(existing_meds, ["evidence_span"])

        med_schemas = [_med_model_to_schema(m) for m in existing_meds]
        safe_meds, safe_warnings = enforce_medication_safety(med_schemas, existing_warnings)
        for med_obj, safe_med in zip(existing_meds, safe_meds, strict=True):
            if med_obj.needs_verification != safe_med.needs_verification:
                med_obj.needs_verification = safe_med.needs_verification
                med_obj.save(update_fields=["needs_verification"])
        locked_visit.warnings = [w.model_dump() for w in safe_warnings]

    locked_visit.save()
    locked_visit.patient.save(update_fields=["updated_at"])
    return _load_visit_with_relations(locked_visit.pk)


@transaction.atomic
def sign_visit(visit: Visit, role: Role, acknowledge_warnings: bool = False) -> Visit:
    if role != "doctor":
        raise RolePermissionDenied("Nurses cannot modify medications or sign clinical notes.")

    # Avoid select_related("soap_note") on FOR UPDATE (PostgreSQL rejects outer-join locks).
    locked_visit = (
        Visit.objects.select_for_update()
        .select_related("patient")
        .prefetch_related(*_VISIT_PREFETCH_FIELDS)
        .get(pk=visit.pk)
    )
    if locked_visit.status == VisitStatusChoices.SIGNED:
        raise VisitAlreadySigned()

    has_unverified = any(
        med.needs_verification and not med.verified_by_clinician
        for med in locked_visit.medications.all()
    )
    if has_unverified and not acknowledge_warnings:
        raise UnverifiedMedications("Verify or acknowledge flagged medications before signing.")

    locked_visit.status = VisitStatusChoices.SIGNED
    locked_visit.signed_by_role = role
    locked_visit.signed_at = timezone.now()
    locked_visit.save(update_fields=["status", "signed_by_role", "signed_at", "updated_at"])
    locked_visit.patient.save(update_fields=["updated_at"])
    return _load_visit_with_relations(locked_visit.pk)


@transaction.atomic
def reopen_visit(visit: Visit, role: Role) -> Visit:
    if role != "doctor":
        raise RolePermissionDenied("Only doctors can reopen signed visits.")

    # Avoid select_related("soap_note") on FOR UPDATE (PostgreSQL rejects outer-join locks).
    locked_visit = Visit.objects.select_for_update().select_related("patient").get(pk=visit.pk)
    if locked_visit.status != VisitStatusChoices.SIGNED:
        raise VisitNotSigned()

    locked_visit.status = VisitStatusChoices.DRAFT
    locked_visit.signed_by_role = None
    locked_visit.signed_at = None
    locked_visit.save(update_fields=["status", "signed_by_role", "signed_at", "updated_at"])
    locked_visit.patient.save(update_fields=["updated_at"])
    return _load_visit_with_relations(locked_visit.pk)


@transaction.atomic
def delete_visit(visit: Visit, role: Role) -> None:
    locked_visit = Visit.objects.select_for_update().select_related("patient").get(pk=visit.pk)
    if locked_visit.status == VisitStatusChoices.SIGNED and role != "doctor":
        raise RolePermissionDenied("Nurses cannot delete signed visits.")

    patient_id = locked_visit.patient_id
    locked_visit.delete()
    Patient.objects.filter(pk=patient_id).update(
        cached_summary=None,
        summary_generated_at=None,
        updated_at=timezone.now(),
    )


def _visit_to_summary_dict(visit: Visit) -> dict[str, Any]:
    soap = getattr(visit, "soap_note", None)
    return {
        "date": visit.created_at.date().isoformat(),
        "status": visit.status,
        "soap": {
            "subjective": soap.subjective if soap else "",
            "objective": soap.objective if soap else "",
            "assessment": soap.assessment if soap else "",
            "plan": soap.plan if soap else "",
        },
        "vitals": [
            {"label": v.label, "value": v.value, "unit": v.unit} for v in visit.vitals.all()
        ],
        "medications": [
            {
                "name": m.name,
                "dose": m.dose,
                "frequency": m.frequency,
                "duration": m.duration,
            }
            for m in visit.medications.all()
        ],
    }


def get_summary(patient: Patient) -> dict[str, Any]:
    visits = list(
        patient.visits.select_related("soap_note")
        .prefetch_related(*_VISIT_PREFETCH_FIELDS)
        .order_by("created_at")
    )
    visit_count = len(visits)
    if visit_count == 0:
        return {
            "patient_id": str(patient.id),
            "bullets": [],
            "visit_count": 0,
            "cached": False,
        }

    latest_updated_at = max(v.updated_at for v in visits)
    if (
        patient.cached_summary is not None
        and patient.summary_generated_at is not None
        and patient.summary_generated_at >= latest_updated_at
    ):
        return {
            "patient_id": str(patient.id),
            "bullets": list(patient.cached_summary),
            "visit_count": visit_count,
            "cached": True,
        }

    # Deferred import so patients.services loads before W1 merges consultations.services.
    from consultations.services import summarize_patient_history

    bullets = summarize_patient_history([_visit_to_summary_dict(v) for v in visits])
    now = timezone.now()
    with transaction.atomic():
        Patient.objects.filter(pk=patient.pk).update(
            cached_summary=bullets,
            summary_generated_at=now,
        )
    patient.cached_summary = bullets
    patient.summary_generated_at = now
    return {
        "patient_id": str(patient.id),
        "bullets": bullets,
        "visit_count": visit_count,
        "cached": False,
    }
