"""Semantic claim-to-source relevance and conflicting-evidence assessment."""

from dataclasses import dataclass, field
import re
from typing import Iterable, List, Sequence, Set, Tuple

from app.schemas.evidence import EvidenceQualityAssessment, EvidenceSourceMetadata
from app.services.evidence_quality import classify_evidence_quality
from app.services.medical_extractor import canonicalize_test_name

_STOP_CLINICAL_WORDS: Set[str] = {
    "test",
    "tests",
    "level",
    "levels",
    "report",
    "reports",
    "result",
    "results",
    "normal",
    "range",
    "reference",
    "high",
    "low",
    "value",
    "values",
    "patient",
    "blood",
    "finding",
    "findings",
    "clinical",
    "medical",
    "within",
    "outside",
    "above",
    "below",
    "doctor",
    "explain",
    "simple",
    "educational",
}

_POSITIVE_POLARITY_RE = re.compile(
    r"\b(?:fasting required|requires fasting|recommended for screening|routinely indicated|beneficial)\b",
    flags=re.IGNORECASE,
)
_NEGATIVE_POLARITY_RE = re.compile(
    r"\b(?:no fasting required|non[- ]fasting|not recommended|not routinely indicated|controversial|conflicting|inconclusive)\b",
    flags=re.IGNORECASE,
)
_THRESHOLD_NUM_RE = re.compile(r"(?:<|<=|>|>=|below|above|under)\s*(\d+(?:\.\d+)?)\s*(mg/dl|g/dl|mmol/l|%)", flags=re.IGNORECASE)


@dataclass
class SourceRelevanceResult:
    matched_sources: List[EvidenceSourceMetadata]
    direct_concept_match: bool
    relevance_reasons: List[str] = field(default_factory=list)


@dataclass
class ConflictAnalysisResult:
    has_conflict: bool
    conflicting_source_ids: List[str] = field(default_factory=list)
    conflict_summary: str | None = None


def _extract_clinical_tokens(text: str) -> Set[str]:
    tokens = {
        tok
        for tok in re.findall(r"[a-z0-9]{3,}", (text or "").lower())
        if tok not in _STOP_CLINICAL_WORDS
    }
    return tokens


def evaluate_source_relevance(
    claim_text: str,
    claim_concepts: Iterable[str],
    candidate_sources: Sequence[EvidenceSourceMetadata],
) -> SourceRelevanceResult:
    """
    Validate semantic alignment between an AI claim and candidate sources so a single
    accidental keyword never impersonates direct clinical evidence.
    """
    canon_targets = {
        canonicalize_test_name(c) or c.strip().lower()
        for c in claim_concepts
        if c and c.strip()
    }
    claim_tokens = _extract_clinical_tokens(claim_text)
    for c in claim_concepts:
        claim_tokens |= _extract_clinical_tokens(c)

    direct_matches: List[EvidenceSourceMetadata] = []
    general_matches: List[EvidenceSourceMetadata] = []
    reasons: List[str] = []

    for src in candidate_sources:
        src_canons = {canonicalize_test_name(t) or t.lower() for t in [src.concept, *src.canonical_terms] if t}
        src_corpus_tokens = _extract_clinical_tokens(
            " ".join(
                [
                    src.title,
                    src.summary,
                    src.what_it_is or "",
                    src.body_role or "",
                    src.why_measured or "",
                ]
            )
        )
        token_overlap = claim_tokens & src_corpus_tokens
        canon_overlap = canon_targets & src_canons

        if src.is_fallback:
            general_matches.append(src)
            continue

        # Direct support requires canonical concept alignment + substantive text validation,
        # OR strong multi-token clinical alignment in the source title/monograph.
        if canon_overlap and (len(token_overlap) >= 1 or any(c in src.title.lower() for c in canon_overlap)):
            direct_matches.append(src)
            reasons.append(f"{src.title} matches verified concept ({', '.join(sorted(canon_overlap))}).")
        elif len(token_overlap) >= 2:
            direct_matches.append(src)
            reasons.append(f"{src.title} shares specific clinical terminology ({', '.join(sorted(list(token_overlap)[:4]))}).")
        elif len(token_overlap) == 1 and any(tok in src.title.lower() for tok in token_overlap):
            general_matches.append(src)
            reasons.append(f"{src.title} provides peripheral educational context.")

    if direct_matches:
        return SourceRelevanceResult(
            matched_sources=direct_matches,
            direct_concept_match=True,
            relevance_reasons=reasons,
        )

    return SourceRelevanceResult(
        matched_sources=general_matches,
        direct_concept_match=False,
        relevance_reasons=reasons,
    )


def detect_source_conflicts(
    sources: Sequence[EvidenceSourceMetadata],
    *,
    concept_label: str = "",
) -> ConflictAnalysisResult:
    """
    Detect material disagreements between two or more retrieved medical sources, such as
    opposing screening/fasting recommendations or conflicting numeric thresholds.
    """
    usable = [s for s in sources if not s.is_fallback and s.availability_status in ("available", "cached_fallback")]
    if len(usable) < 2:
        return ConflictAnalysisResult(has_conflict=False)

    positive_ids: List[str] = []
    negative_ids: List[str] = []
    thresholds_by_unit: dict[str, set[Tuple[str, str]]] = {}

    for src in usable:
        body = " ".join(
            [
                src.title,
                src.summary,
                src.interpretation_caution or "",
                src.limitations or "",
            ]
        )
        if _POSITIVE_POLARITY_RE.search(body):
            positive_ids.append(src.source_id)
        if _NEGATIVE_POLARITY_RE.search(body):
            negative_ids.append(src.source_id)
        for val, unit in _THRESHOLD_NUM_RE.findall(body):
            u_norm = unit.lower()
            thresholds_by_unit.setdefault(u_norm, set()).add((val, src.source_id))

    if positive_ids and negative_ids:
        involved = list(dict.fromkeys([*positive_ids, *negative_ids]))
        return ConflictAnalysisResult(
            has_conflict=True,
            conflicting_source_ids=involved,
            conflict_summary=(
                f"Retrieved references express differing clinical guidance for {concept_label or 'this topic'}; "
                "follow your ordering laboratory's instructions and discuss with your clinician."
            ),
        )

    for unit, pairs in thresholds_by_unit.items():
        distinct_vals = {p[0] for p in pairs}
        if len(distinct_vals) >= 2:
            involved = list(dict.fromkeys([p[1] for p in pairs]))
            return ConflictAnalysisResult(
                has_conflict=True,
                conflicting_source_ids=involved,
                conflict_summary=(
                    f"Retrieved references cite differing numeric cutoffs in {unit} ({', '.join(sorted(distinct_vals))}); "
                    "rely on the reference range printed on your laboratory report."
                ),
            )

    return ConflictAnalysisResult(has_conflict=False)


def assess_claim_against_sources(
    claim_text: str,
    claim_concepts: Iterable[str],
    candidate_sources: Sequence[EvidenceSourceMetadata],
    *,
    is_report_finding_uncertain: bool = False,
    verification_status: str | None = None,
    external_source_failed: bool = False,
) -> tuple[EvidenceQualityAssessment, SourceRelevanceResult, ConflictAnalysisResult]:
    """Run relevance filtering, conflict analysis, and deterministic quality grading together."""
    relevance = evaluate_source_relevance(claim_text, claim_concepts, candidate_sources)
    conflicts = detect_source_conflicts(relevance.matched_sources, concept_label=", ".join(claim_concepts))
    assessment = classify_evidence_quality(
        relevance.matched_sources,
        direct_concept_match=relevance.direct_concept_match,
        is_report_finding_uncertain=is_report_finding_uncertain,
        verification_status=verification_status,
        has_conflicting_sources=conflicts.has_conflict,
        external_source_failed=external_source_failed,
    )
    if conflicts.has_conflict and conflicts.conflict_summary:
        assessment = assessment.model_copy(update={"rationale": conflicts.conflict_summary})
    return assessment, relevance, conflicts
