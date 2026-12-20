import json
from types import SimpleNamespace

import httpx
import pytest

from app.core.config import Settings
from app.services.evidence_assessment import (
    assess_claim_against_sources,
    detect_source_conflicts,
    evaluate_source_relevance,
)
from app.services.evidence_cache import evidence_cache
from app.services.evidence_mapper import build_report_evidence
from app.services.evidence_sources import (
    deduplicate_and_normalize_sources,
    fetch_medlineplus_topics,
    fetch_pubmed_reviews,
    parse_medlineplus_xml,
    retrieve_medical_evidence_sources,
    sanitize_public_medical_query,
)
from app.schemas.evidence import EvidenceSourceMetadata


class FakeMockTransport(httpx.BaseTransport):
    def __init__(self, handler):
        self.handler = handler

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        return self.handler(request)


def setup_function():
    evidence_cache.clear()


def test_sanitize_public_medical_query_strips_values_units_and_ranges():
    cleaned = sanitize_public_medical_query("Hemoglobin 10.2 g/dL (12.0 - 15.5) Patient: X")
    assert "10.2" not in cleaned
    assert "g/dL" not in cleaned
    assert "12.0" not in cleaned
    assert "Hemoglobin" in cleaned


def test_medlineplus_and_pubmed_adapters_parse_real_metadata_without_fabricating_dates():
    sample_xml = """<?xml version="1.0" encoding="UTF-8"?>
    <nlmSearchResult>
      <list>
        <document url="https://medlineplus.gov/anemia.html">
          <content name="title">Anemia</content>
          <content name="organizationName">MedlinePlus (NLM)</content>
          <content name="FullSummary">Anemia means having fewer red blood cells or lower &lt;b&gt;hemoglobin&lt;/b&gt; than usual.</content>
          <content name="dateCreated">2024-03-10</content>
        </document>
        <document url="https://untrusted.example.com/fake">
          <content name="title">Untrusted Page</content>
          <content name="FullSummary">Must be ignored by allowlist.</content>
        </document>
      </list>
    </nlmSearchResult>
    """

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "wsearch.nlm.nih.gov" in url:
            return httpx.Response(200, text=sample_xml)
        if "esearch.fcgi" in url:
            return httpx.Response(200, json={"esearchresult": {"idlist": ["38900112"]}})
        if "esummary.fcgi" in url:
            return httpx.Response(
                200,
                json={
                    "result": {
                        "38900112": {
                            "title": "Iron deficiency and anemia overview in adults.",
                            "fulljournalname": "New England Journal of Medicine",
                            "pubdate": "2025 Jan",
                        }
                    }
                },
            )
        return httpx.Response(404)

    settings = Settings(_env_file=None, evidence_external_sources_enabled=True)
    with httpx.Client(transport=FakeMockTransport(handler)) as client:
        mlp = fetch_medlineplus_topics("Anemia", settings=settings, http_client=client)
        assert len(mlp) == 1
        assert mlp[0].title == "Anemia"
        assert mlp[0].publication_date == "2024-03-10"
        assert mlp[0].last_reviewed_date is None  # not present -> never invented
        assert mlp[0].retrieved_at is not None

        pm = fetch_pubmed_reviews("Anemia", settings=settings, http_client=client)
        assert len(pm) == 1
        assert pm[0].source_id == "pubmed-38900112"
        assert pm[0].url == "https://pubmed.ncbi.nlm.nih.gov/38900112/"
        assert pm[0].publication_date == "2025 Jan"
        assert pm[0].authority_tier == "peer_reviewed_reference"


def test_xml_dtd_and_external_timeout_fallback_to_curated_registry():
    with pytest.raises(Exception):
        parse_medlineplus_xml("<!DOCTYPE foo><nlmSearchResult/>", query="cbc", retrieved_at="2026-12-20T00:00:00Z")

    def failing_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("External timeout")

    settings = Settings(_env_file=None, evidence_external_sources_enabled=True)
    with httpx.Client(transport=FakeMockTransport(failing_handler)) as client:
        result = retrieve_medical_evidence_sources(
            "Hemoglobin", settings=settings, include_external=True, http_client=client
        )
    assert result.external_failed is True
    assert result.fallback_active is True
    assert any(s.source_id == "medlineplus-hb" for s in result.sources)
    assert any("timed out" in n.lower() for n in result.provider_notes)


def test_cache_serves_hits_until_force_refresh():
    calls = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        calls["count"] += 1
        url = str(request.url)
        if "wsearch.nlm.nih.gov" in url:
            return httpx.Response(
                200,
                text='<nlmSearchResult><list><document url="https://medlineplus.gov/vitaminb12.html"><content name="title">Vitamin B12</content><content name="FullSummary">Essential nutrient for nerves.</content></document></list></nlmSearchResult>',
            )
        return httpx.Response(200, json={"esearchresult": {"idlist": []}})

    settings = Settings(_env_file=None, evidence_external_sources_enabled=True)
    with httpx.Client(transport=FakeMockTransport(handler)) as client:
        retrieve_medical_evidence_sources("Vitamin B12", settings=settings, http_client=client)
        first_calls = calls["count"]
        retrieve_medical_evidence_sources("Vitamin B12", settings=settings, http_client=client)
        assert calls["count"] == first_calls  # served from TTL cache

        retrieve_medical_evidence_sources(
            "Vitamin B12", settings=settings, force_refresh=True, http_client=client
        )
        assert calls["count"] > first_calls


def test_semantic_relevance_rejects_unrelated_keyword_match_and_detects_conflicts():
    src_a = EvidenceSourceMetadata(
        source_id="src-lipid-a",
        title="Cholesterol Screening Guidelines A",
        organization="NIH",
        authority_tier="government_nih_nlm",
        url="https://medlineplus.gov/cholesterol-a.html",
        concept="total_cholesterol",
        canonical_terms=["total_cholesterol"],
        summary="Fasting required before lipid measurement; target < 200 mg/dL.",
    )
    src_b = EvidenceSourceMetadata(
        source_id="src-lipid-b",
        title="Cholesterol Screening Guidelines B",
        organization="WHO",
        authority_tier="national_clinical_guideline",
        url="https://who.int/cholesterol-b.html",
        concept="total_cholesterol",
        canonical_terms=["total_cholesterol"],
        summary="Non-fasting lipid testing is acceptable; threshold < 190 mg/dL.",
    )

    # Single generic word ('normal' / 'blood') must not count as direct support for unrelated analyte
    unrelated = evaluate_source_relevance(
        "Reported Alpha-1 Antitrypsin test level within normal blood range.",
        ["alpha_1_antitrypsin"],
        [src_a],
    )
    assert unrelated.direct_concept_match is False

    conflict = detect_source_conflicts([src_a, src_b], concept_label="Total Cholesterol")
    assert conflict.has_conflict is True
    assert set(conflict.conflicting_source_ids) == {"src-lipid-a", "src-lipid-b"}

    assessment, _rel, _conf = assess_claim_against_sources(
        "Total Cholesterol 210 mg/dL measured against reference cutoff.",
        ["total_cholesterol"],
        [src_a, src_b],
    )
    assert assessment.quality_label == "conflicting_information"


def test_report_claim_mapping_separates_verified_uncertain_and_section_claims():
    report = SimpleNamespace(
        id="11111111-1111-1111-1111-111111111111",
        title="Synthetic CBC & GI Summary",
        report_category_label="Laboratory & Endoscopy",
        extraction_status="needs_review",
        uncertainty_reasons=["Blurry row detected on line 2."],
        structured_sections=[
            {
                "id": "sec-1",
                "section_label": "Stomach Findings",
                "extracted_value": "Mild antral erythema",
                "clinical_terms": ["gastritis", "erythema"],
                "verification_status": "verified",
                "is_uncertain": False,
            }
        ],
    )
    measurements = [
        SimpleNamespace(
            test_name="Hemoglobin",
            canonical_name="hemoglobin",
            measured_value_raw="13.5",
            unit="g/dL",
            reference_range_raw="12.0 - 15.5",
            abnormality_flag="normal",
            verification_status="verified",
            is_uncertain=False,
        ),
        SimpleNamespace(
            test_name="Platelet Count",
            canonical_name="platelet_count",
            measured_value_raw="145000",
            unit="/cumm",
            reference_range_raw=None,
            abnormality_flag="uncertain",
            verification_status="uncertain",
            is_uncertain=True,
        ),
    ]
    explanation = SimpleNamespace(
        language="en",
        summary="Educational summary of your hemoglobin and mild antral erythema findings.",
        measurement_notes=[
            {
                "test_name": "Hemoglobin",
                "plain_explanation": "Hemoglobin carries oxygen in red blood cells.",
                "range_context": "13.5 g/dL is within this report's printed range (12.0 - 15.5).",
            }
        ],
        section_notes=[
            {
                "section_label": "Stomach Findings",
                "plain_explanation": "Antral erythema describes mild redness in the lower stomach lining.",
            }
        ],
        terminology_glossary=[{"term": "Antral erythema"}],
    )

    settings = Settings(_env_file=None, evidence_external_sources_enabled=False)
    mapped = build_report_evidence(
        report,
        measurements,
        explanation,
        language="en",
        settings=settings,
        include_external=False,
    )

    by_id = {c.claim_id: c for c in mapped.claims}
    hb_claim = by_id["11111111-1111-1111-1111-111111111111-meas-1"]
    plt_claim = by_id["11111111-1111-1111-1111-111111111111-meas-2"]
    sec_claim = by_id["11111111-1111-1111-1111-111111111111-sec-1"]

    assert hb_claim.quality_label == "strong_supporting_evidence"
    assert "medlineplus-hb" in hb_claim.supporting_source_ids
    assert hb_claim.preserved_measurements == ["Hemoglobin: 13.5 g/dL"]

    assert plt_claim.quality_label == "unverified"
    assert plt_claim.support_type == "unverified_or_uncertain"
    assert len(plt_claim.uncertainty_flags) >= 1

    assert sec_claim.quality_label == "strong_supporting_evidence"
    assert "niddk-gastritis" in sec_claim.supporting_source_ids
    assert len(mapped.uncertain_findings) >= 1


def test_deduplicate_merges_canonical_terms_and_drops_non_approved_urls():
    s1 = EvidenceSourceMetadata(
        source_id="medlineplus-hb",
        title="Hemoglobin Test",
        organization="MedlinePlus (NIH)",
        authority_tier="government_nih_nlm",
        url="https://medlineplus.gov/lab-tests/hemoglobin-test",
        concept="hemoglobin",
        canonical_terms=["hemoglobin"],
        summary="General overview.",
        is_fallback=True,
    )
    s2 = EvidenceSourceMetadata(
        source_id="medlineplus-hb",
        title="Hemoglobin Test",
        organization="MedlinePlus (NIH)",
        authority_tier="government_nih_nlm",
        url="https://medlineplus.gov/lab-tests/hemoglobin-test/",
        concept="hemoglobin",
        canonical_terms=["hb"],
        summary="Authoritative overview.",
        publication_date="2025-02-01",
        is_fallback=False,
    )
    merged = deduplicate_and_normalize_sources([s1, s2])
    assert len(merged) == 1
    assert merged[0].is_fallback is False
    assert set(merged[0].canonical_terms) == {"hemoglobin", "hb"}
    assert merged[0].publication_date == "2025-02-01"
