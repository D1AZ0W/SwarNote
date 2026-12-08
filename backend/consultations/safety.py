from consultations.schemas import Medication, Warning

MISSING_DOSAGE_CODE = "MISSING_DOSAGE"
_REQUIRED_DOSAGE_FIELDS = ("dose", "frequency", "duration")


def _join_fields(fields: list[str]) -> str:
    if len(fields) == 1:
        return fields[0]
    if len(fields) == 2:
        return f"{fields[0]} and {fields[1]}"
    return f"{', '.join(fields[:-1])}, and {fields[-1]}"


def _is_blank(value: str | None) -> bool:
    return value is None or not value.strip()


def enforce_medication_safety(
    medications: list[Medication],
    warnings: list[Warning],
) -> tuple[list[Medication], list[Warning]]:
    updated_meds: list[Medication] = []
    updated_warnings = [w for w in warnings if w.code != MISSING_DOSAGE_CODE]

    for index, med in enumerate(medications):
        missing = [
            field_name
            for field_name in _REQUIRED_DOSAGE_FIELDS
            if _is_blank(getattr(med, field_name))
        ]
        if missing:
            updated_meds.append(med.model_copy(update={"needs_verification": True}))
            fields_text = _join_fields(missing)
            updated_warnings.append(
                Warning(
                    code=MISSING_DOSAGE_CODE,
                    severity="warning",
                    field_path=f"medications[{index}]",
                    message=f"{med.name} is missing {fields_text}. Verify before signing.",
                )
            )
        else:
            updated_meds.append(med.model_copy())

    return updated_meds, updated_warnings
