from dataclasses import dataclass
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from consultations.samples import load_fixture
from consultations.schemas import ConsultationExtraction
from core.roles import Role
from patients.models import Patient, Visit
from patients.services import create_visit, sign_visit


@dataclass(frozen=True)
class _VisitSpec:
    fixture_id: str
    role: Role
    signed: bool
    days_ago: int


@dataclass(frozen=True)
class _PatientSpec:
    full_name: str
    age: int
    sex: str
    phone: str
    visits: tuple[_VisitSpec, ...]


_DEMO_PATIENTS: tuple[_PatientSpec, ...] = (
    _PatientSpec(
        full_name="Kamala Adhikari",
        age=46,
        sex="female",
        phone="+977-9801000003",
        visits=(
            _VisitSpec("acute-febrile", "doctor", True, days_ago=14),
            _VisitSpec("gastritis-followup", "nurse", False, days_ago=2),
        ),
    ),
    _PatientSpec(
        full_name="Ram Bahadur Thapa",
        age=58,
        sex="male",
        phone="+977-9801000002",
        visits=(
            _VisitSpec("gastritis-followup", "doctor", True, days_ago=21),
            _VisitSpec("acute-febrile", "doctor", True, days_ago=7),
            _VisitSpec("incomplete-prescription", "nurse", False, days_ago=1),
        ),
    ),
    _PatientSpec(
        full_name="Sita Gurung",
        age=34,
        sex="female",
        phone="+977-9801000001",
        visits=(
            _VisitSpec("gastritis-followup", "doctor", True, days_ago=10),
            _VisitSpec("acute-febrile", "doctor", False, days_ago=1),
        ),
    ),
)


class Command(BaseCommand):
    help = "Seed synthetic demo patients and prior visits (idempotent)."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Delete existing demo patients before seeding.",
        )

    def handle(self, *args, **options) -> None:
        reset = bool(options.get("reset"))
        now = timezone.now()
        created_patients = 0
        skipped_patients = 0

        with transaction.atomic():
            if reset:
                deleted, _ = Patient.objects.filter(is_demo=True).delete()
                self.stdout.write(f"Deleted {deleted} existing demo record(s).")

            for spec in _DEMO_PATIENTS:
                if Patient.objects.filter(full_name=spec.full_name, is_demo=True).exists():
                    skipped_patients += 1
                    continue

                patient = Patient.objects.create(
                    full_name=spec.full_name,
                    age=spec.age,
                    sex=spec.sex,
                    phone=spec.phone,
                    is_demo=True,
                )
                for visit_spec in spec.visits:
                    raw = load_fixture(visit_spec.fixture_id)
                    raw["meta"] = {"provider": "fixture", "latency_ms": 0, "schema_retries": 0}
                    payload = ConsultationExtraction.model_validate(raw)
                    visit = create_visit(patient, payload, visit_spec.role)
                    if visit_spec.signed:
                        visit = sign_visit(visit, "doctor", acknowledge_warnings=True)

                    visit_ts = now - timedelta(days=visit_spec.days_ago)
                    update_fields: dict[str, object] = {"created_at": visit_ts}
                    if visit_spec.signed:
                        update_fields["signed_at"] = visit_ts
                    Visit.objects.filter(pk=visit.pk).update(**update_fields)

                created_patients += 1

        self.stdout.write(
            f"Demo seed complete: {created_patients} created, {skipped_patients} skipped."
        )
