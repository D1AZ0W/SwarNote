import sys
import types
import uuid
from unittest.mock import MagicMock

import pytest
from django.core.management import call_command
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from consultations.samples import load_fixture
from patients.models import Medication, Patient, SoapNote, Visit, Vital
from patients.services import reopen_visit, sign_visit, update_visit


def _patch_summarize_history(monkeypatch, mock_fn):
    import consultations

    try:
        import consultations.services as services_mod
    except ModuleNotFoundError:
        services_mod = types.ModuleType("consultations.services")
        monkeypatch.setitem(sys.modules, "consultations.services", services_mod)
        monkeypatch.setattr(consultations, "services", services_mod, raising=False)
    monkeypatch.setattr(services_mod, "summarize_patient_history", mock_fn, raising=False)


@pytest.mark.django_db
def test_list_ordered_by_updated_at():
    client = APIClient()
    p1 = Patient.objects.create(full_name="First Patient", age=30, sex="female")
    p2 = Patient.objects.create(full_name="Second Patient", age=45, sex="male")
    # Touch p1 so its updated_at becomes newer than p2.
    p1.phone = "9800000001"
    p1.save()

    resp = client.get("/api/patients/")
    assert resp.status_code == 200
    data = resp.json()
    assert [row["id"] for row in data] == [str(p1.id), str(p2.id)]
    assert data[0]["visit_count"] == 0


@pytest.mark.django_db
def test_create_patient_201():
    client = APIClient()
    resp = client.post(
        "/api/patients/",
        {"full_name": "Bikram Shrestha", "age": 41, "sex": "male", "phone": "9841000000"},
        format="json",
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["full_name"] == "Bikram Shrestha"
    assert body["age"] == 41
    assert body["sex"] == "male"
    assert body["phone"] == "9841000000"
    assert body["is_demo"] is False
    assert body["visit_count"] == 0
    assert uuid.UUID(body["id"])

    bad_resp = client.post(
        "/api/patients/",
        {"full_name": "Invalid Age", "age": 130, "sex": "male"},
        format="json",
    )
    assert bad_resp.status_code == 400
    assert bad_resp.json()["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_patient_detail_404_structured():
    client = APIClient()
    resp = client.get(f"/api/patients/{uuid.uuid4()}/")
    assert resp.status_code == 404
    body = resp.json()
    assert set(body.keys()) == {"code", "detail"}
    assert body["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_create_visit_flags_missing_dosage():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    payload = load_fixture("incomplete-prescription")
    payload["meta"] = {"provider": "mock", "latency_ms": 12, "schema_retries": 0}

    resp = client.post(f"/api/patients/{patient.id}/visits/", payload, format="json")
    assert resp.status_code == 201
    body = resp.json()
    assert body["status"] == "draft"
    assert body["ai_provider"] == "mock"
    assert body["created_by_role"] == "doctor"
    assert len(body["medications"]) == 2
    assert all(med["needs_verification"] is True for med in body["medications"])
    missing_warnings = [w for w in body["warnings"] if w["code"] == "MISSING_DOSAGE"]
    assert len(missing_warnings) == 2

    bad_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        {"transcript": {"raw_text": ""}},
        format="json",
    )
    assert bad_resp.status_code == 400
    assert bad_resp.json()["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_nurse_create_with_extracted_meds_201():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    payload = load_fixture("acute-febrile")

    resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        payload,
        format="json",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["created_by_role"] == "nurse"
    assert body["ai_provider"] == "manual"
    assert len(body["medications"]) == 2


@pytest.mark.django_db
def test_nurse_create_with_verified_med_403():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    payload = load_fixture("gastritis-followup")
    payload["medications"][0]["verified_by_clinician"] = True

    resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        payload,
        format="json",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert resp.status_code == 403
    assert resp.json()["code"] == "ROLE_PERMISSION_DENIED"


@pytest.mark.django_db
def test_nurse_patch_medications_403():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("acute-febrile"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    resp = client.patch(
        f"/api/visits/{visit_id}/",
        {"medications": []},
        format="json",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert resp.status_code == 403
    assert resp.json()["code"] == "ROLE_PERMISSION_DENIED"


@pytest.mark.django_db
def test_nurse_patch_soap_200():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("acute-febrile"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    resp = client.patch(
        f"/api/visits/{visit_id}/",
        {"soap_note": {"subjective": "Updated fever duration to 4 days."}},
        format="json",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["soap_note"]["subjective"] == "Updated fever duration to 4 days."
    assert body["soap_note"]["objective"] != ""


@pytest.mark.django_db
def test_patch_signed_409():
    client = APIClient()
    patient = Patient.objects.create(full_name="Ram Bahadur Thapa", age=58, sex="male")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    sign_resp = client.post(f"/api/visits/{visit_id}/sign/", {}, format="json")
    assert sign_resp.status_code == 200

    doctor_patch = client.patch(
        f"/api/visits/{visit_id}/",
        {"soap_note": {"plan": "Changed plan"}},
        format="json",
    )
    assert doctor_patch.status_code == 409
    assert doctor_patch.json()["code"] == "VISIT_ALREADY_SIGNED"

    nurse_patch = client.patch(
        f"/api/visits/{visit_id}/",
        {"medications": []},
        format="json",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert nurse_patch.status_code == 409
    assert nurse_patch.json()["code"] == "VISIT_ALREADY_SIGNED"


@pytest.mark.django_db
def test_patch_recomputes_warnings():
    client = APIClient()
    patient = Patient.objects.create(full_name="Kamala Adhikari", age=46, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("acute-febrile"),
        format="json",
    )
    visit = create_resp.json()
    assert len(visit["warnings"]) == 1

    updated_meds = list(visit["medications"])
    updated_meds[1] = {
        **updated_meds[1],
        "dose": "500mg",
        "frequency": "TDS",
        "duration": "5 days",
        "needs_verification": False,
        "verified_by_clinician": True,
    }
    patch_resp = client.patch(
        f"/api/visits/{visit['id']}/",
        {"medications": updated_meds},
        format="json",
    )
    assert patch_resp.status_code == 200
    body = patch_resp.json()
    assert body["warnings"] == []
    assert body["medications"][1]["needs_verification"] is False
    assert body["medications"][1]["verified_by_clinician"] is True


@pytest.mark.django_db
def test_patch_transcript_rerepairs_spans():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    fixture = load_fixture("acute-febrile")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        fixture,
        format="json",
    )
    visit = create_resp.json()

    # Prepend a prefix (shifts offsets) and remove the second vital's quote ("BP 130/85 mmHg").
    new_transcript = (
        "Follow-up note: "
        "Patient lai 3 din dekhi fever ra dry cough cha. "
        "Temperature 101.4 F cha. "
        "Azithromycin 500mg OD for 3 days ra Paracetamol dine."
    )
    patch_resp = client.patch(
        f"/api/visits/{visit['id']}/",
        {"transcript_text": new_transcript},
        format="json",
    )
    assert patch_resp.status_code == 200
    body = patch_resp.json()

    temp_vital = body["vitals"][0]
    assert temp_vital["evidence_span"] is not None
    span = temp_vital["evidence_span"]
    assert new_transcript[span["start_char"] : span["end_char"]] == "Temperature 101.4 F"

    bp_vital = body["vitals"][1]
    assert bp_vital["evidence_span"] is None

    azithro_med = body["medications"][0]
    assert azithro_med["evidence_span"] is not None
    med_span = azithro_med["evidence_span"]
    assert (
        new_transcript[med_span["start_char"] : med_span["end_char"]]
        == "Azithromycin 500mg OD for 3 days"
    )


@pytest.mark.django_db
def test_sign_nurse_403():
    client = APIClient()
    patient = Patient.objects.create(full_name="Ram Bahadur Thapa", age=58, sex="male")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    resp = client.post(
        f"/api/visits/{visit_id}/sign/",
        {"acknowledge_warnings": False},
        format="json",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert resp.status_code == 403
    assert resp.json()["code"] == "ROLE_PERMISSION_DENIED"


@pytest.mark.django_db
def test_sign_twice_409():
    client = APIClient()
    patient = Patient.objects.create(full_name="Ram Bahadur Thapa", age=58, sex="male")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    first = client.post(f"/api/visits/{visit_id}/sign/", {}, format="json")
    assert first.status_code == 200

    second = client.post(f"/api/visits/{visit_id}/sign/", {}, format="json")
    assert second.status_code == 409
    assert second.json()["code"] == "VISIT_ALREADY_SIGNED"


@pytest.mark.django_db
def test_sign_unverified_400():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("incomplete-prescription"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    resp = client.post(
        f"/api/visits/{visit_id}/sign/",
        {"acknowledge_warnings": False},
        format="json",
    )
    assert resp.status_code == 400
    assert resp.json()["code"] == "UNVERIFIED_MEDICATIONS"


@pytest.mark.django_db
def test_sign_acknowledged_200():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("incomplete-prescription"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    resp = client.post(
        f"/api/visits/{visit_id}/sign/",
        {"acknowledge_warnings": True},
        format="json",
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "signed"
    assert body["signed_by_role"] == "doctor"
    assert body["signed_at"] is not None


@pytest.mark.django_db
def test_visit_get_and_sign_when_clinician_verified():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    payload = load_fixture("incomplete-prescription")
    for med in payload["medications"]:
        med["verified_by_clinician"] = True

    create_resp = client.post(f"/api/patients/{patient.id}/visits/", payload, format="json")
    assert create_resp.status_code == 201
    visit_id = create_resp.json()["id"]

    get_resp = client.get(f"/api/visits/{visit_id}/")
    assert get_resp.status_code == 200
    assert get_resp.json()["id"] == visit_id

    sign_resp = client.post(
        f"/api/visits/{visit_id}/sign/",
        {"acknowledge_warnings": False},
        format="json",
    )
    assert sign_resp.status_code == 200
    assert sign_resp.json()["status"] == "signed"


@pytest.mark.django_db
def test_seed_demo_idempotent():
    non_demo = Patient.objects.create(full_name="Non Demo Patient", age=40, sex="male")

    call_command("seed_demo")
    assert Patient.objects.filter(is_demo=True).count() == 3
    first_visit_count = Visit.objects.filter(patient__is_demo=True).count()
    assert first_visit_count == 7
    assert Visit.objects.filter(patient__is_demo=True, status="signed").count() == 4
    assert Visit.objects.filter(patient__is_demo=True, status="draft").count() == 3

    sita = Patient.objects.get(full_name="Sita Gurung", is_demo=True)
    assert (sita.age, sita.sex) == (34, "female")
    ram = Patient.objects.get(full_name="Ram Bahadur Thapa", is_demo=True)
    assert (ram.age, ram.sex) == (58, "male")
    kamala = Patient.objects.get(full_name="Kamala Adhikari", is_demo=True)
    assert (kamala.age, kamala.sex) == (46, "female")

    # Running again without --reset is idempotent.
    call_command("seed_demo")
    assert Patient.objects.filter(is_demo=True).count() == 3
    assert Visit.objects.filter(patient__is_demo=True).count() == first_visit_count

    # --reset recreates demo records without touching non-demo patients.
    sita_id_before = sita.id
    call_command("seed_demo", reset=True)
    assert Patient.objects.filter(pk=non_demo.id).exists()
    assert Patient.objects.filter(is_demo=True).count() == 3
    assert Visit.objects.filter(patient__is_demo=True).count() == first_visit_count
    sita_after = Patient.objects.get(full_name="Sita Gurung", is_demo=True)
    assert sita_after.id != sita_id_before


@pytest.mark.django_db
def test_export_json_attachment():
    client = APIClient()
    patient = Patient.objects.create(
        full_name="Sita Gurung",
        age=34,
        sex="female",
        phone="9801112233",
    )
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    visit_id = create_resp.json()["id"]
    client.post(f"/api/visits/{visit_id}/sign/", {}, format="json")

    resp = client.get(f"/api/visits/{visit_id}/export/?format=json")
    assert resp.status_code == 200
    assert resp["Content-Disposition"] == f'attachment; filename="swarnote-visit-{visit_id}.json"'
    data = resp.json()
    assert data["visit_id"] == visit_id
    assert data["status"] == "signed"
    assert data["signed_by_role"] == "doctor"
    assert data["signed_at"] is not None
    assert data["patient"]["full_name"] == "Sita Gurung"
    assert "raw_text" in data["transcript"]
    assert set(data["soap_note"].keys()) == {"subjective", "objective", "assessment", "plan"}
    assert len(data["vitals"]) == 2
    assert len(data["medications"]) == 1


@pytest.mark.django_db
def test_export_other_format_400():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    resp_pdf = client.get(f"/api/visits/{visit_id}/export/?format=pdf")
    assert resp_pdf.status_code == 400
    assert resp_pdf.json()["code"] == "VALIDATION_ERROR"

    resp_missing = client.get(f"/api/visits/{visit_id}/export/")
    assert resp_missing.status_code == 400
    assert resp_missing.json()["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_summary_empty_no_provider_call(monkeypatch):
    mock_summarize = MagicMock(return_value=["Should not be called"])
    _patch_summarize_history(monkeypatch, mock_summarize)

    client = APIClient()
    patient = Patient.objects.create(full_name="Empty Patient", age=29, sex="other")

    resp = client.get(f"/api/patients/{patient.id}/summary/")
    assert resp.status_code == 200
    assert resp.json() == {
        "patient_id": str(patient.id),
        "bullets": [],
        "visit_count": 0,
        "cached": False,
    }
    mock_summarize.assert_not_called()


@pytest.mark.django_db
def test_summary_cached_until_visit_updated(monkeypatch):
    mock_summarize = MagicMock(
        side_effect=[
            ["Bullet 1", "Bullet 2", "Bullet 3"],
            ["Updated bullet 1", "Updated bullet 2", "Updated bullet 3"],
        ]
    )
    _patch_summarize_history(monkeypatch, mock_summarize)

    client = APIClient()
    patient = Patient.objects.create(full_name="Kamala Adhikari", age=46, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    first = client.get(f"/api/patients/{patient.id}/summary/")
    assert first.status_code == 200
    assert first.json() == {
        "patient_id": str(patient.id),
        "bullets": ["Bullet 1", "Bullet 2", "Bullet 3"],
        "visit_count": 1,
        "cached": False,
    }
    assert mock_summarize.call_count == 1

    second = client.get(f"/api/patients/{patient.id}/summary/")
    assert second.status_code == 200
    assert second.json()["cached"] is True
    assert second.json()["bullets"] == ["Bullet 1", "Bullet 2", "Bullet 3"]
    assert mock_summarize.call_count == 1

    patch_resp = client.patch(
        f"/api/visits/{visit_id}/",
        {"soap_note": {"assessment": "Resolved gastritis symptoms."}},
        format="json",
    )
    assert patch_resp.status_code == 200

    third = client.get(f"/api/patients/{patient.id}/summary/")
    assert third.status_code == 200
    assert third.json()["cached"] is False
    assert third.json()["bullets"] == [
        "Updated bullet 1",
        "Updated bullet 2",
        "Updated bullet 3",
    ]
    assert mock_summarize.call_count == 2


@pytest.mark.django_db
def test_detail_query_count(django_assert_max_num_queries):
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    for fixture_name in ("acute-febrile", "gastritis-followup", "incomplete-prescription"):
        resp = client.post(
            f"/api/patients/{patient.id}/visits/",
            load_fixture(fixture_name),
            format="json",
        )
        assert resp.status_code == 201

    assert Visit.objects.filter(patient=patient).count() == 3

    with django_assert_max_num_queries(6):
        detail_resp = client.get(f"/api/patients/{patient.id}/")

    assert detail_resp.status_code == 200
    body = detail_resp.json()
    assert body["visit_count"] == 3
    assert len(body["visits"]) == 3


@pytest.mark.django_db
def test_visit_lock_queries_avoid_outer_join():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    visit = Visit.objects.get(pk=create_resp.json()["id"])

    with CaptureQueriesContext(connection) as patch_queries:
        update_visit(visit, {"soap_note": {"plan": "Updated plan"}}, role="doctor")

    patch_visit_selects = [
        q["sql"] for q in patch_queries if "SELECT" in q["sql"] and 'FROM "visits"' in q["sql"]
    ]
    assert patch_visit_selects
    assert "LEFT OUTER JOIN" not in patch_visit_selects[0]

    with CaptureQueriesContext(connection) as sign_queries:
        sign_visit(visit, role="doctor", acknowledge_warnings=False)

    sign_visit_selects = [
        q["sql"] for q in sign_queries if "SELECT" in q["sql"] and 'FROM "visits"' in q["sql"]
    ]
    assert sign_visit_selects
    assert "LEFT OUTER JOIN" not in sign_visit_selects[0]

    with CaptureQueriesContext(connection) as reopen_queries:
        reopen_visit(visit, role="doctor")

    reopen_visit_selects = [
        q["sql"] for q in reopen_queries if "SELECT" in q["sql"] and 'FROM "visits"' in q["sql"]
    ]
    assert reopen_visit_selects
    assert "LEFT OUTER JOIN" not in reopen_visit_selects[0]


@pytest.mark.django_db
def test_patch_patient_doctor_and_nurse():
    client = APIClient()
    patient = Patient.objects.create(
        full_name="Sita Gurung",
        age=34,
        sex="female",
        phone="9800000001",
    )

    doc_resp = client.patch(
        f"/api/patients/{patient.id}/",
        {"full_name": "Sita Gurung Lama", "age": 35},
        format="json",
    )
    assert doc_resp.status_code == 200
    assert doc_resp.json()["full_name"] == "Sita Gurung Lama"
    assert doc_resp.json()["age"] == 35
    assert doc_resp.json()["sex"] == "female"
    assert doc_resp.json()["phone"] == "9800000001"

    nurse_resp = client.patch(
        f"/api/patients/{patient.id}/",
        {"phone": "9841999999", "sex": "other"},
        format="json",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert nurse_resp.status_code == 200
    assert nurse_resp.json()["phone"] == "9841999999"
    assert nurse_resp.json()["sex"] == "other"

    bad_resp = client.patch(
        f"/api/patients/{patient.id}/",
        {"full_name": "   "},
        format="json",
    )
    assert bad_resp.status_code == 400
    assert bad_resp.json()["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_delete_patient_doctor_204_cascades_and_nurse_403():
    client = APIClient()
    patient = Patient.objects.create(full_name="Ram Bahadur Thapa", age=58, sex="male")
    visit_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    assert visit_resp.status_code == 201
    visit_id = visit_resp.json()["id"]

    nurse_resp = client.delete(
        f"/api/patients/{patient.id}/",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert nurse_resp.status_code == 403
    assert nurse_resp.json()["code"] == "ROLE_PERMISSION_DENIED"
    assert Patient.objects.filter(pk=patient.id).exists()

    doc_resp = client.delete(f"/api/patients/{patient.id}/")
    assert doc_resp.status_code == 204
    assert not Patient.objects.filter(pk=patient.id).exists()
    assert not Visit.objects.filter(pk=visit_id).exists()
    assert not SoapNote.objects.filter(visit_id=visit_id).exists()
    assert not Vital.objects.filter(visit_id=visit_id).exists()
    assert not Medication.objects.filter(visit_id=visit_id).exists()


@pytest.mark.django_db
def test_reopen_signed_visit_flow_and_permissions():
    client = APIClient()
    patient = Patient.objects.create(full_name="Sita Gurung", age=34, sex="female")
    create_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    visit_id = create_resp.json()["id"]

    # Reopening an already-draft visit returns 409 VISIT_NOT_SIGNED.
    draft_reopen = client.post(f"/api/visits/{visit_id}/reopen/", {}, format="json")
    assert draft_reopen.status_code == 409
    assert draft_reopen.json()["code"] == "VISIT_NOT_SIGNED"

    sign_resp = client.post(f"/api/visits/{visit_id}/sign/", {}, format="json")
    assert sign_resp.status_code == 200
    assert sign_resp.json()["status"] == "signed"

    # Nurse cannot reopen a signed visit.
    nurse_reopen = client.post(
        f"/api/visits/{visit_id}/reopen/",
        {},
        format="json",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert nurse_reopen.status_code == 403
    assert nurse_reopen.json()["code"] == "ROLE_PERMISSION_DENIED"

    # Doctor reopens -> status returns to draft and signature fields clear.
    doc_reopen = client.post(f"/api/visits/{visit_id}/reopen/", {}, format="json")
    assert doc_reopen.status_code == 200
    reopened = doc_reopen.json()
    assert reopened["status"] == "draft"
    assert reopened["signed_by_role"] is None
    assert reopened["signed_at"] is None

    # Unlocked for PATCH and re-signing.
    patch_resp = client.patch(
        f"/api/visits/{visit_id}/",
        {"soap_note": {"plan": "Updated after reopening signed visit."}},
        format="json",
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["soap_note"]["plan"] == "Updated after reopening signed visit."

    resign_resp = client.post(f"/api/visits/{visit_id}/sign/", {}, format="json")
    assert resign_resp.status_code == 200
    assert resign_resp.json()["status"] == "signed"
    assert resign_resp.json()["signed_by_role"] == "doctor"
    assert resign_resp.json()["signed_at"] is not None


@pytest.mark.django_db
def test_delete_visit_roles_and_summary_cache_invalidation(monkeypatch):
    mock_summarize = MagicMock(
        side_effect=[
            ["Two-visit summary 1", "Two-visit summary 2", "Two-visit summary 3"],
            ["One-visit summary 1", "One-visit summary 2", "One-visit summary 3"],
        ]
    )
    _patch_summarize_history(monkeypatch, mock_summarize)

    client = APIClient()
    patient = Patient.objects.create(full_name="Kamala Adhikari", age=46, sex="female")

    draft_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("acute-febrile"),
        format="json",
    )
    draft_id = draft_resp.json()["id"]

    signed_resp = client.post(
        f"/api/patients/{patient.id}/visits/",
        load_fixture("gastritis-followup"),
        format="json",
    )
    signed_id = signed_resp.json()["id"]
    assert client.post(f"/api/visits/{signed_id}/sign/", {}, format="json").status_code == 200

    # Nurse can delete a draft visit, but cannot delete a signed visit.
    nurse_signed_del = client.delete(
        f"/api/visits/{signed_id}/",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert nurse_signed_del.status_code == 403
    assert nurse_signed_del.json()["code"] == "ROLE_PERMISSION_DENIED"
    assert Visit.objects.filter(pk=signed_id).exists()

    # Warm summary cache with 2 visits.
    first_summary = client.get(f"/api/patients/{patient.id}/summary/")
    assert first_summary.status_code == 200
    assert first_summary.json()["visit_count"] == 2
    assert first_summary.json()["cached"] is False
    assert client.get(f"/api/patients/{patient.id}/summary/").json()["cached"] is True

    # Nurse deletes the draft visit -> summary cache MUST be invalidated.
    nurse_draft_del = client.delete(
        f"/api/visits/{draft_id}/",
        headers={"X-SwarNote-Role": "nurse"},
    )
    assert nurse_draft_del.status_code == 204
    assert not Visit.objects.filter(pk=draft_id).exists()

    after_first_del = client.get(f"/api/patients/{patient.id}/summary/")
    assert after_first_del.status_code == 200
    assert after_first_del.json() == {
        "patient_id": str(patient.id),
        "bullets": ["One-visit summary 1", "One-visit summary 2", "One-visit summary 3"],
        "visit_count": 1,
        "cached": False,
    }

    # Doctor deletes the signed visit -> summary returns empty cleanly.
    doc_signed_del = client.delete(f"/api/visits/{signed_id}/")
    assert doc_signed_del.status_code == 204
    assert not Visit.objects.filter(pk=signed_id).exists()

    empty_summary = client.get(f"/api/patients/{patient.id}/summary/")
    assert empty_summary.status_code == 200
    assert empty_summary.json() == {
        "patient_id": str(patient.id),
        "bullets": [],
        "visit_count": 0,
        "cached": False,
    }
