"""Extract factual claims from reports and explanations and map them to verified sources."""

from typing import Any, Dict, List, Optional, Sequence
import httpx

from app.core.config import Settings
from app.db.models import ExtractedMeasurement, Report, ReportExplanation
from app.schemas.evidence import (
    EvidenceClaim,
    EvidenceQualityAssessment,
    EvidenceSourceMetadata,
    ReportEvidenceResponse,
)
from app.services.ai_engine import EDUCATIONAL_DISCLAIMER
from app.services.evidence_assessment import assess_claim_against_sources
from app.services.evidence_quality import summarize_overall_quality
from app.services.evidence_registry import lookup_sources_for_terms
from app.services.evidence_sources import (
    deduplicate_and_normalize_sources,
    retrieve_medical_evidence_sources,
    sanitize_public_medical_query,
)


def _find_matching_measurement_note(
    test_name: str, notes: Sequence[Any]
) -> Optional[Dict[str, Any]]:
    target = test_name.strip().lower()
    for note in notes:
        if isinstance(note, dict) and str(note.get("test_name", "")).strip().lower() == target:
            return note
    return None


def _find_matching_section_note(
    section_label: str, notes: Sequence[Any]
) -> Optional[Dict[str, Any]]:
    target = section_label.strip().lower()
    for note in notes:
        if isinstance(note, dict) and str(note.get("section_label", "")).strip().lower() == target:
            return note
    return None


def _collect_distinct_concepts(
    report: Report,
    measurements: Sequence[ExtractedMeasurement],
    explanation: Optional[ReportExplanation],
) -> List[str]:
    concepts: List[str] = []
    seen: set[str] = set()

    def _add(raw: Optional[str]) -> None:
        cleaned = sanitize_public_medical_query(raw or "")
        if cleaned and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            concepts.append(cleaned)

    for m in measurements:
        _add(m.test_name)
    for sec in (getattr(report, "structured_sections", None) or []):
        if isinstance(sec, dict):
            for ct in (sec.get("clinical_terms") or []):
                _add(str(ct))
            _add(sec.get("section_label"))
            _add(sec.get("extracted_value"))
    if getattr(report, "report_category_label", None):
        _add(report.report_category_label)
    if explanation:
        for item in (getattr(explanation, "terminology_glossary", None) or []):
            if isinstance(item, dict) and item.get("term"):
                _add(str(item["term"]))

    return concepts


def build_report_evidence(
    report: Report,
    measurements: Sequence[ExtractedMeasurement],
    explanation: Optional[ReportExplanation],
    *,
    language: str,
    settings: Settings,
    include_external: bool = True,
    force_refresh: bool = False,
    http_client: Optional[httpx.Client] = None,
) -> ReportEvidenceResponse:
    """
    Build a structured, safety-hardened claim-to-source evidence map for an owned report
    and its localized explanation without inventing references or concealing uncertainty.
    """
    concepts = _collect_distinct_concepts(report, measurements, explanation)
    max_ext = max(0, int(settings.evidence_max_external_queries_per_request))

    collected_sources: List[EvidenceSourceMetadata] = []
    fallback_used = False
    external_failed = False

    # Seed from curated registry matches across all concepts without risking N external calls
    if concepts:
        collected_sources.extend(lookup_sources_for_terms(concepts, include_general_fallback=False))

    # Optionally enrich top concepts via bounded external NIH/MedlinePlus/PubMed lookups
    for idx, term in enumerate(concepts):
        use_ext = include_external and settings.evidence_external_sources_enabled and idx < max_ext
        if not use_ext:
            continue
        retrieval = retrieve_medical_evidence_sources(
            term,
            settings=settings,
            force_refresh=force_refresh,
            include_external=True,
            http_client=http_client,
        )
        collected_sources.extend(retrieval.sources)
        if retrieval.fallback_active:
            fallback_used = True
        if retrieval.external_failed:
            external_failed = True

    if not collected_sources:
        collected_sources = lookup_sources_for_terms(["general_lab_interpretation"], include_general_fallback=True)
        fallback_used = True

    normalized_sources = deduplicate_and_normalize_sources(collected_sources)

    claims: List[EvidenceClaim] = []
    assessments: List[EvidenceQualityAssessment] = []
    uncertain_findings: List[str] = []

    meas_notes = list(getattr(explanation, "measurement_notes", None) or []) if explanation else []
    sec_notes = list(getattr(explanation, "section_notes", None) or []) if explanation else []

    # 1. Claims grounded in extracted numeric measurements
    for idx, m in enumerate(measurements, start=1):
        val_str = f"{m.test_name}: {m.measured_value_raw} {m.unit or ''}".strip()
        ref_str = m.reference_range_raw or "Not clearly printed"
        note = _find_matching_measurement_note(m.test_name, meas_notes)

        if note:
            claim_text = " ".join(
                part
                for part in [
                    f"{m.test_name} ({m.measured_value_raw} {m.unit or ''}):".strip(),
                    str(note.get("plain_explanation", "")).strip(),
                    str(note.get("range_context", "")).strip(),
                ]
                if part
            )
            category = "measurement_explanation"
        else:
            claim_text = (
                f"Reported {m.test_name} value is {m.measured_value_raw} {m.unit or ''} "
                f"(status: {m.abnormality_flag}; report range: {ref_str})."
            ).strip()
            category = "documented_measurement"

        flags: List[str] = []
        if m.is_uncertain or getattr(m, "verification_status", "needs_review") == "uncertain":
            flag_msg = f"{m.test_name} requires visual verification against the original report."
            flags.append(flag_msg)
            uncertain_findings.append(flag_msg)
        if not m.reference_range_raw:
            flags.append("No printed laboratory reference range detected for this row.")

        concept_terms = [m.test_name, m.canonical_name]
        assessment, _rel, conflicts = assess_claim_against_sources(
            claim_text,
            concept_terms,
            normalized_sources,
            is_report_finding_uncertain=bool(m.is_uncertain),
            verification_status=getattr(m, "verification_status", None),
            external_source_failed=external_failed,
        )
        assessments.append(assessment)
        claims.append(
            EvidenceClaim(
                claim_id=f"{report.id}-meas-{idx}",
                claim_text=claim_text,
                claim_category=category,
                support_type=assessment.support_type,
                quality_label=assessment.quality_label,
                quality_rationale=assessment.rationale,
                supporting_source_ids=assessment.supporting_source_ids,
                conflicting_source_ids=conflicts.conflicting_source_ids,
                related_concepts=[m.canonical_name],
                uncertainty_flags=flags,
                preserved_measurements=[val_str],
                preserved_reference_ranges=[ref_str],
                language=language,
                is_directly_supported=assessment.support_type == "directly_supported",
            )
        )

    # 2. Claims from clinical/narrative sections (e.g., endoscopy, imaging, pathology)
    raw_sections = getattr(report, "structured_sections", None) or []
    for idx, sec in enumerate(raw_sections, start=1):
        if not isinstance(sec, dict):
            continue
        sec_label = str(sec.get("section_label", f"Section {idx}"))
        sec_val = str(sec.get("extracted_value", "")).strip()
        if not sec_val:
            continue
        s_note = _find_matching_section_note(sec_label, sec_notes)
        if s_note and s_note.get("plain_explanation"):
            claim_text = f"{sec_label}: {s_note.get('plain_explanation')}"
            category = "section_explanation"
        else:
            claim_text = f"{sec_label}: {sec_val}"
            category = "documented_section"

        is_uncertain = bool(sec.get("is_uncertain", False))
        v_status = str(sec.get("verification_status", "needs_review"))
        flags = []
        if is_uncertain or v_status == "uncertain":
            flag_msg = sec.get("uncertainty_reason") or f"{sec_label} had low OCR confidence and needs review."
            flags.append(str(flag_msg))
            uncertain_findings.append(f"{sec_label}: {flag_msg}")

        sec_concepts = [sec_label, sec_val, *[str(c) for c in (sec.get("clinical_terms") or [])]]
        assessment, _rel, conflicts = assess_claim_against_sources(
            claim_text,
            sec_concepts,
            normalized_sources,
            is_report_finding_uncertain=is_uncertain,
            verification_status=v_status,
            external_source_failed=external_failed,
        )
        assessments.append(assessment)
        claims.append(
            EvidenceClaim(
                claim_id=f"{report.id}-sec-{idx}",
                claim_text=claim_text,
                claim_category=category,
                support_type=assessment.support_type,
                quality_label=assessment.quality_label,
                quality_rationale=assessment.rationale,
                supporting_source_ids=assessment.supporting_source_ids,
                conflicting_source_ids=conflicts.conflicting_source_ids,
                related_concepts=[c for c in sec_concepts if len(c) < 64][:4],
                uncertainty_flags=flags,
                preserved_measurements=[f"{sec_label}: {sec_val}"],
                preserved_reference_ranges=[],
                language=language,
                is_directly_supported=assessment.support_type == "directly_supported",
            )
        )

    # 3. Explanation summary claim (clearly separated from extracted measurements/sections)
    if explanation and explanation.summary:
        summary_concepts = concepts[:5] or [report.title]
        assessment, _rel, conflicts = assess_claim_against_sources(
            explanation.summary,
            summary_concepts,
            normalized_sources,
            is_report_finding_uncertain=(report.extraction_status == "low_confidence"),
            verification_status=report.extraction_status,
            external_source_failed=external_failed,
        )
        assessments.append(assessment)
        claims.append(
            EvidenceClaim(
                claim_id=f"{report.id}-summary",
                claim_text=explanation.summary,
                claim_category="ai_explanation_summary",
                support_type=assessment.support_type,
                quality_label=assessment.quality_label,
                quality_rationale=assessment.rationale,
                supporting_source_ids=assessment.supporting_source_ids,
                conflicting_source_ids=conflicts.conflicting_source_ids,
                related_concepts=summary_concepts,
                uncertainty_flags=list(report.uncertainty_reasons or []),
                preserved_measurements=[],
                preserved_reference_ranges=[],
                language=explanation.language or language,
                is_directly_supported=assessment.support_type == "directly_supported",
            )
        )

    for reason in (report.uncertainty_reasons or []):
        if str(reason) not in uncertain_findings:
            uncertain_findings.append(str(reason))

    overall_quality = summarize_overall_quality(assessments)
    overall_rationale = (
        f"Evaluated {len(claims)} claim(s) against {len(normalized_sources)} authoritative reference source(s) "
        f"using deterministic source-grounding and report verification rules."
        if claims
        else "No structured measurements or explanation claims were found for this report yet."
    )

    return ReportEvidenceResponse(
        report_id=str(report.id),
        report_title=report.title,
        language=language,
        overall_quality=overall_quality,
        overall_rationale=overall_rationale,
        claims=claims,
        sources=normalized_sources,
        uncertain_findings=uncertain_findings,
        fallback_used=fallback_used,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )
