import copy
from typing import Any

from consultations.providers.base import ProviderTimeoutError
from consultations.samples import load_fixture


class MockConsultationProvider:
    name = "mock"

    def __init__(
        self,
        fixture_id: str = "acute-febrile",
        responses: list[dict[str, Any]] | None = None,
        summary: list[str] | None = None,
        raise_timeout: bool = False,
    ) -> None:
        self.fixture_id = fixture_id
        self._responses = list(responses) if responses is not None else None
        self._response_index = 0
        self._summary = list(summary) if summary is not None else None
        self.raise_timeout = raise_timeout

    def process_audio(
        self,
        audio_bytes: bytes,
        mime_type: str,
        repair_errors: str | None = None,
    ) -> dict[str, Any]:
        if self.raise_timeout:
            raise ProviderTimeoutError("Mock provider simulated timeout.")

        if self._responses is not None and self._responses:
            idx = min(self._response_index, len(self._responses) - 1)
            self._response_index += 1
            return copy.deepcopy(self._responses[idx])

        return load_fixture(self.fixture_id)

    def summarize_history(self, visits: list[dict[str, Any]]) -> list[str]:
        if self.raise_timeout:
            raise ProviderTimeoutError("Mock provider simulated timeout.")

        if self._summary is not None:
            return list(self._summary)

        if not visits:
            return []

        latest = visits[-1]
        bullets: list[str] = []

        assessment = (latest.get("soap") or {}).get("assessment") or "No assessment recorded"
        latest_date = latest.get("date", "unknown")
        bullets.append(f"{len(visits)} recorded visit(s); latest ({latest_date}): {assessment}")

        vitals = latest.get("vitals") or []
        if vitals:
            vital_str = ", ".join(
                f"{v.get('label', '')} {v.get('value', '')} {v.get('unit', '')}".strip()
                for v in vitals
            )
            bullets.append(f"Latest vitals: {vital_str}.")

        meds = latest.get("medications") or []
        if meds:
            med_names = ", ".join(m.get("name", "") for m in meds if m.get("name"))
            if med_names:
                bullets.append(f"Recent medications: {med_names}.")

        return bullets[:3]
