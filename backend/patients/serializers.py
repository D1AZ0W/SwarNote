from rest_framework import serializers

from patients.models import Medication, Patient, SexChoices, SoapNote, Visit, Vital


class SoapNoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = SoapNote
        fields = ("subjective", "objective", "assessment", "plan")


class VitalSerializer(serializers.ModelSerializer):
    class Meta:
        model = Vital
        fields = ("id", "type", "label", "value", "unit", "confidence", "evidence_span")


class MedicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Medication
        fields = (
            "id",
            "name",
            "dose",
            "frequency",
            "duration",
            "confidence",
            "needs_verification",
            "verified_by_clinician",
            "evidence_span",
        )


class VisitSerializer(serializers.ModelSerializer):
    soap_note = SoapNoteSerializer(read_only=True)
    vitals = VitalSerializer(many=True, read_only=True)
    medications = MedicationSerializer(many=True, read_only=True)

    class Meta:
        model = Visit
        fields = (
            "id",
            "patient",
            "status",
            "transcript_text",
            "transcript_segments",
            "detected_languages",
            "warnings",
            "ai_provider",
            "created_by_role",
            "signed_by_role",
            "signed_at",
            "created_at",
            "updated_at",
            "soap_note",
            "vitals",
            "medications",
        )


class PatientSerializer(serializers.ModelSerializer):
    visit_count = serializers.SerializerMethodField()
    sex = serializers.ChoiceField(choices=SexChoices.choices)
    age = serializers.IntegerField(min_value=0, max_value=120)
    phone = serializers.CharField(
        max_length=32,
        required=False,
        allow_blank=True,
        allow_null=True,
        default="",
    )

    class Meta:
        model = Patient
        fields = (
            "id",
            "full_name",
            "age",
            "sex",
            "phone",
            "is_demo",
            "created_at",
            "updated_at",
            "visit_count",
        )
        read_only_fields = ("id", "is_demo", "created_at", "updated_at", "visit_count")

    def validate_full_name(self, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("This field may not be blank.")
        return cleaned

    def validate_phone(self, value: str | None) -> str:
        return (value or "").strip()

    def get_visit_count(self, obj: Patient) -> int:
        annotated = getattr(obj, "visit_count", None)
        if annotated is not None:
            return int(annotated)
        return obj.visits.count()


class PatientDetailSerializer(PatientSerializer):
    visits = VisitSerializer(many=True, read_only=True)

    class Meta(PatientSerializer.Meta):
        fields = (*PatientSerializer.Meta.fields, "visits")


class EvidenceSpanInputSerializer(serializers.Serializer):
    start_char = serializers.IntegerField(min_value=0)
    end_char = serializers.IntegerField(min_value=0)
    quote = serializers.CharField(min_length=1)


class SoapUpdateSerializer(serializers.Serializer):
    subjective = serializers.CharField(required=False, allow_blank=True)
    objective = serializers.CharField(required=False, allow_blank=True)
    assessment = serializers.CharField(required=False, allow_blank=True)
    plan = serializers.CharField(required=False, allow_blank=True)


class VitalInputSerializer(serializers.Serializer):
    type = serializers.CharField(max_length=48)
    label = serializers.CharField(max_length=64)
    value = serializers.CharField(max_length=64, min_length=1)
    unit = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    confidence = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=0.0,
        max_value=1.0,
        default=None,
    )
    evidence_span = EvidenceSpanInputSerializer(required=False, allow_null=True, default=None)


class MedicationInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120, min_length=1)
    dose = serializers.CharField(
        max_length=64,
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    frequency = serializers.CharField(
        max_length=64,
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    duration = serializers.CharField(
        max_length=64,
        required=False,
        allow_null=True,
        allow_blank=True,
        default=None,
    )
    confidence = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=0.0,
        max_value=1.0,
        default=None,
    )
    needs_verification = serializers.BooleanField(required=False, default=False)
    verified_by_clinician = serializers.BooleanField(required=False, default=False)
    evidence_span = EvidenceSpanInputSerializer(required=False, allow_null=True, default=None)


class VisitUpdateSerializer(serializers.Serializer):
    transcript_text = serializers.CharField(required=False, min_length=1)
    soap_note = SoapUpdateSerializer(required=False)
    vitals = VitalInputSerializer(many=True, required=False)
    medications = MedicationInputSerializer(many=True, required=False)


class SignVisitSerializer(serializers.Serializer):
    acknowledge_warnings = serializers.BooleanField(required=False, default=False)
