import pytest
from fastapi import HTTPException

from app.core.rate_limit import SlidingWindowRateLimiter
from app.services.knowledge_base import (
    GENERAL_HEALTH_SOURCE,
    MEDICAL_KNOWLEDGE_STORE,
    build_knowledge_context_text,
    retrieve_knowledge_for_terms,
)


def test_rate_limiter_enforces_limit_and_isolates_keys():
    limiter = SlidingWindowRateLimiter()
    for _ in range(3):
        limiter.check("user-a", limit=3, window_seconds=60)

    with pytest.raises(HTTPException) as exc_info:
        limiter.check("user-a", limit=3, window_seconds=60)

    assert exc_info.value.status_code == 429
    assert "Rate limit exceeded" in exc_info.value.detail

    # Different bucket keys remain independent
    limiter.check("user-b", limit=3, window_seconds=60)


def test_rate_limiter_expires_old_entries_after_window(monkeypatch):
    clock = {"now": 1000.0}
    monkeypatch.setattr("app.core.rate_limit.time.monotonic", lambda: clock["now"])

    limiter = SlidingWindowRateLimiter()
    limiter.check("ai:user-1", limit=2, window_seconds=30)
    clock["now"] = 1010.0
    limiter.check("ai:user-1", limit=2, window_seconds=30)

    with pytest.raises(HTTPException) as exc_info:
        limiter.check("ai:user-1", limit=2, window_seconds=30)
    assert exc_info.value.status_code == 429

    # Advance past the 30-second window for the first entry (1000.0 + 30.0 < 1031.0)
    clock["now"] = 1031.0
    limiter.check("ai:user-1", limit=2, window_seconds=30)


def test_retrieve_knowledge_for_terms_canonical_and_clinical_dedup():
    entries = retrieve_knowledge_for_terms(
        [
            "Hemoglobin",
            "hb",
            "Mild antral gastritis",
            "Antral erythema",
            "Upper GI EGD",
        ]
    )
    canonical_names = [entry.canonical_name for entry in entries]

    assert "hemoglobin" in canonical_names
    assert "gastritis" in canonical_names
    assert "upper_gi_endoscopy" in canonical_names
    assert len(canonical_names) == len(set(canonical_names))


def test_build_knowledge_context_text_fallback_when_empty():
    text, sources = build_knowledge_context_text([])

    assert "without inventing values or diagnosing" in text
    assert sources == [GENERAL_HEALTH_SOURCE]


def test_build_knowledge_context_text_includes_monographs_and_general_source():
    entries = [MEDICAL_KNOWLEDGE_STORE["hemoglobin"], MEDICAL_KNOWLEDGE_STORE["wbc_count"]]
    text, sources = build_knowledge_context_text(entries)

    assert "Hemoglobin (Hb)" in text
    assert "White Blood Cell (WBC) Count" in text
    assert sources[-1] == GENERAL_HEALTH_SOURCE
    source_ids = [src.id for src in sources]
    assert len(source_ids) == len(set(source_ids))
