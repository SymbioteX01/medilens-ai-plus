"""Deterministic, transparent evidence-quality classification rules (no arbitrary numeric scores)."""

from typing import List, Optional, Sequence

from app.schemas.evidence import (
    ClaimSupportType,
    EvidenceQualityAssessment,
    EvidenceQualityLabel,
    EvidenceQualityRuleInfo,
    EvidenceSourceMetadata,
)

EVIDENCE_QUALITY_METHODOLOGY_NOTE = (
    "MediLens AI+ assigns evidence quality labels using deterministic source-grounding and "
    "data-verification rules rather than arbitrary numerical confidence percentages. "
    "Educational references never constitute a clinical diagnosis."
)


def describe_quality_classification_rules() -> List[EvidenceQualityRuleInfo]:
    """Return transparent explanations of every evidence quality indicator."""
    return [
        EvidenceQualityRuleInfo(
            label="strong_supporting_evidence",
            display_name="Strong Supporting Evidence",
            summary="Directly supported by at least one authoritative institutional reference matching verified report concepts.",
            assignment_criteria=(
                "Assigned when one or more concept-specific NIH/MedlinePlus/NIDDK (or approved institutional) sources "
                "are available without detected source conflicts, and the underlying report finding is not flagged as uncertain."
            ),
            recommended_user_action=(
                "Review the linked institutional monograph alongside your report's printed reference range and discuss context with your clinician."
            ),
        ),
        EvidenceQualityRuleInfo(
            label="limited_supporting_evidence",
            display_name="Limited Supporting Evidence",
            summary="Supported only by general laboratory education material or unconfirmed background context.",
            assignment_criteria=(
                "Assigned when no direct concept-specific monograph matched the claim, so explanation relies on general educational guidance "
                "(such as MedlinePlus 'How to Understand Your Lab Results') or awaits optional user verification."
            ),
            recommended_user_action=(
                "Treat the note as general background education and confirm test-specific interpretation with your physician."
            ),
        ),
        EvidenceQualityRuleInfo(
            label="insufficient_evidence",
            display_name="Insufficient Evidence",
            summary="No concept-specific or verified medical reference adequately backs this claim.",
            assignment_criteria=(
                "Assigned when no matching institutional reference covers the claim or required clinical context is missing."
            ),
            recommended_user_action=(
                "Treat unsupported claims cautiously and ask a qualified physician for medical clarification."
            ),
        ),
        EvidenceQualityRuleInfo(
            label="unverified",
            display_name="Unverified Report Finding",
            summary="The underlying extracted report measurement or clinical section requires visual verification against the original report.",
            assignment_criteria=(
                "Assigned when OCR confidence is low or uncertain (`is_uncertain=True` or `verification_status='uncertain'`), "
                "preventing uncertain extractions from being labeled as strongly supported."
            ),
            recommended_user_action=(
                "Open the original report document, verify or correct the extracted text/value, and review with your doctor."
            ),
        ),
        EvidenceQualityRuleInfo(
            label="conflicting_information",
            display_name="Conflicting Information",
            summary="Retrieved institutional references or reference criteria show material differences requiring clinical review.",
            assignment_criteria=(
                "Assigned when two or more authoritative sources present differing guidance, cutoffs, or unresolved methodological differences."
            ),
            recommended_user_action=(
                "Review both referenced sources and rely on the laboratory range printed on your report plus clinician advice."
            ),
        ),
        EvidenceQualityRuleInfo(
            label="source_unavailable",
            display_name="Source Unavailable",
            summary="External medical reference sources could not be reached and no cached or local fallback source matched.",
            assignment_criteria=(
                "Assigned when external medical APIs fail, time out, or are rate-limited and the local NIH/MedlinePlus fallback registry contains no matching entry."
            ),
            recommended_user_action=(
                "Retry later when external sources are reachable, or verify terminology directly with your healthcare provider."
            ),
        ),
    ]


def classify_evidence_quality(
    sources: Sequence[EvidenceSourceMetadata],
    *,
    direct_concept_match: bool,
    is_report_finding_uncertain: bool = False,
    verification_status: Optional[str] = None,
    has_conflicting_sources: bool = False,
    external_source_failed: bool = False,
) -> EvidenceQualityAssessment:
    """
    Deterministically evaluate evidence quality and claim support type.
    Precedence strictly protects medical safety:
      1. source_unavailable
      2. conflicting_information
      3. insufficient_evidence (uncertain report findings or unsupported claim)
      4. limited_supporting_evidence (general/fallback context or unverified row)
      5. strong_supporting_evidence (verified finding + direct authoritative source)
    """
    usable_sources = [
        s for s in sources if s.availability_status in ("available", "cached_fallback")
    ]
    source_ids = [s.source_id for s in usable_sources]
    uncertainty_notes: List[str] = []

    if is_report_finding_uncertain or verification_status == "uncertain":
        uncertainty_notes.append(
            "Underlying report value or clinical finding is flagged as uncertain OCR and must be verified against the original document."
        )

    if not usable_sources and (external_source_failed or any(s.availability_status == "unavailable" for s in sources)):
        return EvidenceQualityAssessment(
            quality_label="source_unavailable",
            support_type="unsupported",
            rationale=(
                "External reference sources were unavailable and no matching fallback institutional monograph could be resolved."
            ),
            supporting_source_ids=[],
            has_conflict=False,
            source_unavailable=True,
            uncertainty_notes=uncertainty_notes,
        )

    if has_conflicting_sources:
        return EvidenceQualityAssessment(
            quality_label="conflicting_information",
            support_type="general_educational_context" if usable_sources else "unsupported",
            rationale=(
                "Retrieved reference sources contain differing clinical guidance or thresholds; discuss these differences with a clinician."
            ),
            supporting_source_ids=source_ids,
            has_conflict=True,
            source_unavailable=external_source_failed,
            uncertainty_notes=uncertainty_notes,
        )

    if is_report_finding_uncertain or verification_status == "uncertain":
        return EvidenceQualityAssessment(
            quality_label="unverified",
            support_type="unverified_or_uncertain",
            rationale=(
                "The underlying extracted finding carries OCR or range uncertainty and remains unverified until confirmed against the original document."
            ),
            supporting_source_ids=source_ids,
            has_conflict=False,
            source_unavailable=external_source_failed,
            uncertainty_notes=uncertainty_notes,
        )

    if not usable_sources:
        return EvidenceQualityAssessment(
            quality_label="insufficient_evidence",
            support_type="unsupported",
            rationale="No authoritative medical reference matched this specific claim.",
            supporting_source_ids=[],
            has_conflict=False,
            source_unavailable=external_source_failed,
            uncertainty_notes=uncertainty_notes,
        )

    non_fallback_sources = [s for s in usable_sources if not s.is_fallback]
    if direct_concept_match and non_fallback_sources:
        return EvidenceQualityAssessment(
            quality_label="strong_supporting_evidence",
            support_type="directly_supported",
            rationale=(
                "Directly supported by concept-specific authoritative institutional reference(s) without detected conflicts or OCR uncertainty."
            ),
            supporting_source_ids=source_ids,
            has_conflict=False,
            source_unavailable=False,
            uncertainty_notes=uncertainty_notes,
        )

    fallback_reason = (
        "External institutional lookup failed; relying on general curated NIH/MedlinePlus reference context."
        if external_source_failed
        else "Supported by general laboratory educational context rather than a concept-specific monograph."
    )
    support_type: ClaimSupportType = "general_educational_context"
    return EvidenceQualityAssessment(
        quality_label="limited_supporting_evidence",
        support_type=support_type,
        rationale=fallback_reason,
        supporting_source_ids=source_ids,
        has_conflict=False,
        source_unavailable=external_source_failed,
        uncertainty_notes=uncertainty_notes,
    )


def summarize_overall_quality(assessments: Sequence[EvidenceQualityAssessment]) -> EvidenceQualityLabel:
    """Compute a conservative aggregate quality label across a set of claims."""
    if not assessments:
        return "insufficient_evidence"
    labels = {a.quality_label for a in assessments}
    for conservative in (
        "conflicting_information",
        "source_unavailable",
        "unverified",
        "insufficient_evidence",
        "limited_supporting_evidence",
    ):
        if conservative in labels:
            if (
                conservative in ("insufficient_evidence", "unverified")
                and "strong_supporting_evidence" in labels
            ):
                return "limited_supporting_evidence"
            return conservative
    return "strong_supporting_evidence"
