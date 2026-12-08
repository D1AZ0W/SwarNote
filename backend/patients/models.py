import uuid

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class SexChoices(models.TextChoices):
    MALE = "male", "Male"
    FEMALE = "female", "Female"
    OTHER = "other", "Other"


class RoleChoices(models.TextChoices):
    DOCTOR = "doctor", "Doctor"
    NURSE = "nurse", "Nurse"


class VisitStatusChoices(models.TextChoices):
    DRAFT = "draft", "Draft"
    SIGNED = "signed", "Signed"


class Patient(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    full_name = models.CharField(max_length=120)
    age = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(0), MaxValueValidator(120)],
    )
    sex = models.CharField(max_length=16, choices=SexChoices.choices)
    phone = models.CharField(max_length=32, blank=True, default="")
    is_demo = models.BooleanField(default=False)
    cached_summary = models.JSONField(null=True, blank=True)
    summary_generated_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "patients"
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["-updated_at"], name="patients_updated_at_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.full_name} ({self.age}{self.sex[:1].upper()})"


class Visit(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    patient = models.ForeignKey(Patient, on_delete=models.CASCADE, related_name="visits")
    status = models.CharField(
        max_length=16,
        choices=VisitStatusChoices.choices,
        default=VisitStatusChoices.DRAFT,
    )
    transcript_text = models.TextField()
    transcript_segments = models.JSONField(default=list)
    detected_languages = models.JSONField(default=list)
    warnings = models.JSONField(default=list)
    ai_provider = models.CharField(max_length=64, default="manual")
    created_by_role = models.CharField(max_length=16, choices=RoleChoices.choices)
    signed_by_role = models.CharField(  # noqa: DJ001 - nullable per SPEC §6 until signed
        max_length=16,
        choices=RoleChoices.choices,
        null=True,
        blank=True,
    )
    signed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "visits"
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["patient", "created_at"], name="visits_patient_created_idx"),
        ]

    def __str__(self) -> str:
        return f"Visit {self.id} ({self.status})"


class SoapNote(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visit = models.OneToOneField(Visit, on_delete=models.CASCADE, related_name="soap_note")
    subjective = models.TextField(blank=True, default="")
    objective = models.TextField(blank=True, default="")
    assessment = models.TextField(blank=True, default="")
    plan = models.TextField(blank=True, default="")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "soap_notes"

    def __str__(self) -> str:
        return f"SOAP for Visit {self.visit_id}"


class Vital(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visit = models.ForeignKey(Visit, on_delete=models.CASCADE, related_name="vitals")
    type = models.CharField(max_length=48)
    label = models.CharField(max_length=64)
    value = models.CharField(max_length=64)
    unit = models.CharField(max_length=32, blank=True, default="")
    confidence = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
    )
    evidence_span = models.JSONField(null=True, blank=True)

    class Meta:
        db_table = "vitals"

    def __str__(self) -> str:
        return f"{self.label}: {self.value} {self.unit}".strip()


class Medication(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    visit = models.ForeignKey(Visit, on_delete=models.CASCADE, related_name="medications")
    name = models.CharField(max_length=120)
    dose = models.CharField(max_length=64, null=True, blank=True)  # noqa: DJ001 - SPEC §5/6 null
    frequency = models.CharField(  # noqa: DJ001 - SPEC §5/6 null
        max_length=64,
        null=True,
        blank=True,
    )
    duration = models.CharField(  # noqa: DJ001 - SPEC §5/6 null
        max_length=64,
        null=True,
        blank=True,
    )
    confidence = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
    )
    needs_verification = models.BooleanField(default=False)
    verified_by_clinician = models.BooleanField(default=False)
    evidence_span = models.JSONField(null=True, blank=True)

    class Meta:
        db_table = "medications"

    def __str__(self) -> str:
        return self.name
