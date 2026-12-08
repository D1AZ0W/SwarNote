from consultations.schemas import AIExtraction, EvidenceSpan


def _find_all(haystack: str, needle: str) -> list[int]:
    positions: list[int] = []
    start = 0
    while True:
        idx = haystack.find(needle, start)
        if idx == -1:
            break
        positions.append(idx)
        start = idx + 1
    return positions


def repair_span(raw_text: str, span: EvidenceSpan | None) -> EvidenceSpan | None:
    if span is None:
        return None

    quote = span.quote.strip()
    if not quote:
        return None

    text_len = len(raw_text)
    if (
        0 <= span.start_char < span.end_char <= text_len
        and raw_text[span.start_char : span.end_char].strip().lower() == quote.lower()
    ):
        return EvidenceSpan(
            start_char=span.start_char,
            end_char=span.end_char,
            quote=raw_text[span.start_char : span.end_char],
        )

    positions = _find_all(raw_text, quote)
    if not positions:
        positions = _find_all(raw_text.lower(), quote.lower())
    if not positions:
        return None

    best_start = min(positions, key=lambda pos: abs(pos - span.start_char))
    best_end = best_start + len(quote)
    if best_end > text_len:
        return None

    return EvidenceSpan(
        start_char=best_start,
        end_char=best_end,
        quote=raw_text[best_start:best_end],
    )


def repair_extraction_spans[ExtractionT: AIExtraction](extraction: ExtractionT) -> ExtractionT:
    raw_text = extraction.transcript.raw_text
    vitals = [
        vital.model_copy(update={"evidence_span": repair_span(raw_text, vital.evidence_span)})
        for vital in extraction.vitals
    ]
    medications = [
        med.model_copy(update={"evidence_span": repair_span(raw_text, med.evidence_span)})
        for med in extraction.medications
    ]
    return extraction.model_copy(update={"vitals": vitals, "medications": medications})
