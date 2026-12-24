import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.db.base import get_db
from app.db.models import Profile, SavedEvidenceReference
from app.schemas.evidence import EvidenceSourceMetadata
from app.services.evidence_cache import EvidenceTTLCache
from app.services.evidence_errors import (
    EvidenceNotFoundError,
    EvidenceRateLimitError,
    EvidenceSourceUnavailableError,
    EvidenceValidationError,
)
from app.services.evidence_quality import (
    EVIDENCE_QUALITY_METHODOLOGY_NOTE,
    classify_evidence_quality,
    describe_quality_classification_rules,
    summarize_overall_quality,
)
from app.services.evidence_registry import (
    get_all_registered_sources,
    get_source_by_id,
    is_approved_source_url,
    lookup_sources_for_terms,
    search_registered_sources,
    to_legacy_source_ref,
)
from app.services.knowledge_base import MEDICAL_KNOWLEDGE_STORE


def test_evidence_settings_defaults_and_error_http_mappings():
    settings = Settings(_env_file=None)
    assert settings.evidence_external_sources_enabled is True
    assert settings.evidence_request_timeout_seconds > 0
    assert settings.evidence_cache_ttl_seconds == 3600
    assert settings.medlineplus_connect_base_url.startswith("https://")
    assert settings.ncbi_eutils_base_url.startswith("https://")

    assert EvidenceValidationError("bad url").to_http_exception().status_code == 422
    assert EvidenceNotFoundError("missing ref").to_http_exception().status_code == 404
    assert EvidenceSourceUnavailableError("timeout", source_id="nih").to_http_exception().status_code == 503
    assert EvidenceRateLimitError("too fast").to_http_exception().status_code == 429


def test_evidence_source_schema_enforces_https_and_non_fabricated_dates():
    with pytest.raises(ValidationError):
        EvidenceSourceMetadata(
            source_id="bad-http",
            title="Insecure Source",
            organization="Example",
            authority_tier="curated_fallback",
            url="http://medlineplus.gov/lab-tests/hemoglobin-test/",
            concept="hemoglobin",
            summary="Should reject plain HTTP.",
        )

    valid = EvidenceSourceMetadata(
        source_id="medlineplus-hb",
        title="Hemoglobin Test",
        organization="MedlinePlus (NIH)",
        authority_tier="government_nih_nlm",
        url="https://medlineplus.gov/lab-tests/hemoglobin-test/",
        concept="hemoglobin",
        canonical_terms=["hemoglobin"],
        summary="Educational monograph for hemoglobin.",
    )
    assert valid.publication_date is None
    assert valid.last_reviewed_date is None


def test_registry_wraps_knowledge_base_without_inventing_urls_or_dates():
    sources = get_all_registered_sources()
    assert len(sources) > 0

    for src in sources:
        assert is_approved_source_url(src.url)
        assert src.publication_date is None
        assert src.last_reviewed_date is None

    # Every curated knowledge base entry must resolve cleanly to a registered source.
    for entry in MEDICAL_KNOWLEDGE_STORE.values():
        reg = get_source_by_id(entry.source.id)
        assert reg is not None
        assert reg.url == entry.source.url
        assert entry.canonical_name in reg.canonical_terms

    # Cholesterol family consolidates without duplicate source cards
    lipid_hits = lookup_sources_for_terms(["Total Cholesterol", "LDL Cholesterol", "HDL Cholesterol"])
    assert len([s for s in lipid_hits if s.source_id == "medlineplus-cholesterol"]) == 1

    # Unmapped terms receive transparent general fallback rather than fabricated monographs
    fallback_hits = lookup_sources_for_terms(["Novel Exosome Marker XYZ"])
    assert len(fallback_hits) == 1
    assert fallback_hits[0].source_id == "medlineplus-lab-general"
    assert fallback_hits[0].is_fallback is True

    # Search filtering & legacy MedicalSourceRef bridge preserve fields
    filtered = search_registered_sources(query="gastritis", authority_tier="government_nih_nlm")
    assert any(s.source_id == "niddk-gastritis" for s in filtered)
    legacy = to_legacy_source_ref(filtered[0])
    assert legacy.id == filtered[0].source_id
    assert legacy.url == filtered[0].url


def test_approved_domain_allowlist_blocks_spoofed_subdomains_and_untrusted_hosts():
    assert is_approved_source_url("https://medlineplus.gov/lab-tests/blood-glucose-test/")
    assert is_approved_source_url("https://www.niddk.nih.gov/health-information/diagnostic-tests/upper-gi-endoscopy")
    assert not is_approved_source_url("https://medlineplus.gov.evil.example/fake")
    assert not is_approved_source_url("https://random-blog.example/health")
    assert not is_approved_source_url("javascript:alert(1)")


def test_quality_classification_covers_all_five_labels_and_uncertainty_precedence():
    rules = describe_quality_classification_rules()
    rule_labels = {r.label for r in rules}
    assert rule_labels == {
        "strong_supporting_evidence",
        "limited_supporting_evidence",
        "insufficient_evidence",
        "conflicting_information",
        "unverified",
        "source_unavailable",
    }
    assert "not diagnosing" not in EVIDENCE_QUALITY_METHODOLOGY_NOTE.lower()
    assert "arbitrary numerical confidence" in EVIDENCE_QUALITY_METHODOLOGY_NOTE.lower()

    hb_sources = lookup_sources_for_terms(["Hemoglobin"])
    strong = classify_evidence_quality(hb_sources, direct_concept_match=True)
    assert strong.quality_label == "strong_supporting_evidence"
    assert strong.support_type == "directly_supported"

    # Uncertain OCR must never earn strong_supporting_evidence
    uncertain = classify_evidence_quality(
        hb_sources, direct_concept_match=True, is_report_finding_uncertain=True
    )
    assert uncertain.quality_label == "unverified"
    assert uncertain.support_type == "unverified_or_uncertain"

    # Missing institutional coverage yields insufficient_evidence
    insufficient = classify_evidence_quality([], direct_concept_match=False, external_source_failed=False)
    assert insufficient.quality_label == "insufficient_evidence"
    assert insufficient.support_type == "unsupported"

    # General educational fallback gets limited_supporting_evidence
    general_sources = lookup_sources_for_terms(["Unindexed Clinical Phrase"])
    limited = classify_evidence_quality(general_sources, direct_concept_match=False)
    assert limited.quality_label == "limited_supporting_evidence"
    assert limited.support_type == "general_educational_context"

    # Conflict wins over direct source match
    conflicting = classify_evidence_quality(
        hb_sources, direct_concept_match=True, has_conflicting_sources=True
    )
    assert conflicting.quality_label == "conflicting_information"

    # External failure without fallback yields source_unavailable
    unavailable = classify_evidence_quality([], direct_concept_match=False, external_source_failed=True)
    assert unavailable.quality_label == "source_unavailable"
    assert unavailable.source_unavailable is True

    assert summarize_overall_quality([strong, limited]) == "limited_supporting_evidence"
    assert summarize_overall_quality([strong, conflicting]) == "conflicting_information"


def test_saved_evidence_reference_orm_persistence_and_user_cascade(test_env):
    db_gen = test_env["app"].dependency_overrides[get_db]()
    db = next(db_gen)
    try:
        user = Profile(email="evidence.tester@example.com", full_name="Kavita Nair", preferred_language="en")
        db.add(user)
        db.commit()
        db.refresh(user)

        saved = SavedEvidenceReference(
            user_id=user.id,
            source_id="medlineplus-hb",
            concept="hemoglobin",
            claim_text="Hemoglobin carries oxygen inside red blood cells.",
            evidence_quality="strong_supporting_evidence",
            notes="Discuss CBC trend at next visit.",
            source_snapshot={"title": "Hemoglobin Test", "url": "https://medlineplus.gov/lab-tests/hemoglobin-test/"},
        )
        db.add(saved)
        db.commit()
        db.refresh(saved)

        loaded = db.query(SavedEvidenceReference).filter(SavedEvidenceReference.user_id == user.id).all()
        assert len(loaded) == 1
        assert loaded[0].source_id == "medlineplus-hb"

        # Deleting owner cascades cleanly to saved evidence references
        db.delete(user)
        db.commit()
        remaining = db.query(SavedEvidenceReference).filter(SavedEvidenceReference.id == saved.id).first()
        assert remaining is None
    finally:
        db_gen.close()


def test_evidence_ttl_cache_eviction_and_prefix_invalidation():
    cache = EvidenceTTLCache(max_entries=16)
    for idx in range(18):
        cache.set(f"ext:term_{idx}", idx, ttl_seconds=60)

    # First two oldest entries should have been deterministically evicted at capacity 16
    val0, _ = cache.get("ext:term_0")
    val1, _ = cache.get("ext:term_1")
    val17, stale17 = cache.get("ext:term_17")
    assert val0 is None
    assert val1 is None
    assert val17 == 17 and stale17 is False

    removed = cache.invalidate_prefix("ext:term_1")
    assert removed >= 1
    assert cache.get("ext:term_17")[0] is None
