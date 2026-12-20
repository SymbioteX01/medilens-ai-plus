from typing import List, Literal, Optional
from urllib.parse import urlparse

from pydantic import BaseModel, Field, field_validator


EvidenceQualityLabel = Literal[
    "strong_supporting_evidence",
    "limited_supporting_evidence",
    "insufficient_evidence",
    "conflicting_information",
    "unverified",
    "source_unavailable",
]

ClaimSupportType = Literal[
    "directly_supported",
    "general_educational_context",
    "unverified_or_uncertain",
    "unsupported",
]

SourceAvailabilityStatus = Literal[
    "available",
    "cached_fallback",
    "unavailable",
    "rate_limited",
]

SourceAuthorityTier = Literal[
    "government_nih_nlm",
    "national_clinical_guideline",
    "peer_reviewed_reference",
    "curated_fallback",
]


class EvidenceSourceMetadata(BaseModel):
    """Normalized metadata contract for an authoritative medical reference source."""

    source_id: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=300)
    organization: str = Field(min_length=1, max_length=200)
    authority_tier: SourceAuthorityTier
    url: str = Field(min_length=1, max_length=500)
    concept: str = Field(min_length=1, max_length=120)
    canonical_terms: List[str] = Field(default_factory=list)
    summary: str = Field(min_length=1)
    what_it_is: Optional[str] = None
    body_role: Optional[str] = None
    why_measured: Optional[str] = None
    interpretation_caution: Optional[str] = None
    # Strictly None when not verified from an official source payload; never fabricated.
    publication_date: Optional[str] = None
    last_reviewed_date: Optional[str] = None
    retrieved_at: Optional[str] = None
    source_language: str = "en"
    availability_status: SourceAvailabilityStatus = "available"
    is_fallback: bool = False
    limitations: Optional[str] = None

    @field_validator("url")
    @classmethod
    def validate_https_url(cls, value: str) -> str:
        parsed = urlparse(value.strip())
        if parsed.scheme != "https" or not parsed.netloc:
            raise ValueError("Evidence source URL must be a valid HTTPS institutional URL.")
        return value.strip()


class EvidenceClaim(BaseModel):
    """An individual educational or factual claim extracted from an AI explanation."""

    claim_id: str = Field(min_length=1, max_length=120)
    claim_text: str = Field(min_length=1)
    claim_category: str = Field(default="educational_explanation", max_length=64)
    support_type: ClaimSupportType
    quality_label: EvidenceQualityLabel
    quality_rationale: str = Field(min_length=1)
    supporting_source_ids: List[str] = Field(default_factory=list)
    conflicting_source_ids: List[str] = Field(default_factory=list)
    related_concepts: List[str] = Field(default_factory=list)
    uncertainty_flags: List[str] = Field(default_factory=list)
    preserved_measurements: List[str] = Field(default_factory=list)
    preserved_reference_ranges: List[str] = Field(default_factory=list)
    language: str = "en"
    is_directly_supported: bool = False


class EvidenceQualityRuleInfo(BaseModel):
    """Human-readable specification explaining how an evidence quality indicator is assigned."""

    label: EvidenceQualityLabel
    display_name: str
    summary: str
    assignment_criteria: str
    recommended_user_action: str


class EvidenceQualityAssessment(BaseModel):
    """Result of deterministic evidence quality evaluation for a claim or concept."""

    quality_label: EvidenceQualityLabel
    support_type: ClaimSupportType
    rationale: str
    supporting_source_ids: List[str] = Field(default_factory=list)
    has_conflict: bool = False
    source_unavailable: bool = False
    uncertainty_notes: List[str] = Field(default_factory=list)


class EvidenceQualityRulesResponse(BaseModel):
    rules: List[EvidenceQualityRuleInfo]
    methodology_note: str
    disclaimer: str


class EvidenceExploreResponse(BaseModel):
    query: Optional[str] = None
    total_sources: int
    sources: List[EvidenceSourceMetadata]
    quality_rules: List[EvidenceQualityRuleInfo]
    fallback_active: bool = False
    availability_note: Optional[str] = None
    disclaimer: str


class EvidenceConceptDetailResponse(BaseModel):
    concept: str
    title: str
    quality_label: EvidenceQualityLabel
    quality_rationale: str
    sources: List[EvidenceSourceMetadata]
    limitations: str
    disclaimer: str


class ReportEvidenceResponse(BaseModel):
    report_id: str
    report_title: str
    language: str
    overall_quality: EvidenceQualityLabel
    overall_rationale: str
    claims: List[EvidenceClaim]
    sources: List[EvidenceSourceMetadata]
    uncertain_findings: List[str] = Field(default_factory=list)
    fallback_used: bool = False
    disclaimer: str


class SavedEvidenceCreateRequest(BaseModel):
    source_id: str = Field(min_length=1, max_length=120)
    concept: str = Field(min_length=1, max_length=120)
    report_id: Optional[str] = None
    claim_text: Optional[str] = Field(default=None, max_length=2000)
    evidence_quality: EvidenceQualityLabel = "limited_supporting_evidence"
    notes: Optional[str] = Field(default=None, max_length=1000)


class SavedEvidenceItem(BaseModel):
    id: str
    report_id: Optional[str] = None
    source_id: str
    concept: str
    claim_text: Optional[str] = None
    evidence_quality: EvidenceQualityLabel
    notes: Optional[str] = None
    source: Optional[EvidenceSourceMetadata] = None
    created_at: str
