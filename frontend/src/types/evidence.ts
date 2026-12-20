export type EvidenceQualityLabel =
  | 'strong_supporting_evidence'
  | 'limited_supporting_evidence'
  | 'insufficient_evidence'
  | 'conflicting_information'
  | 'unverified'
  | 'source_unavailable';

export type ClaimSupportType =
  | 'directly_supported'
  | 'general_educational_context'
  | 'unverified_or_uncertain'
  | 'unsupported';

export type SourceAvailabilityStatus =
  | 'available'
  | 'cached_fallback'
  | 'unavailable'
  | 'rate_limited';

export type SourceAuthorityTier =
  | 'government_nih_nlm'
  | 'national_clinical_guideline'
  | 'peer_reviewed_reference'
  | 'curated_fallback';

export interface EvidenceSourceMetadata {
  source_id: string;
  title: string;
  organization: string;
  authority_tier: SourceAuthorityTier;
  url: string;
  concept: string;
  canonical_terms: string[];
  summary: string;
  what_it_is?: string | null;
  body_role?: string | null;
  why_measured?: string | null;
  interpretation_caution?: string | null;
  publication_date?: string | null;
  last_reviewed_date?: string | null;
  retrieved_at?: string | null;
  source_language?: string;
  availability_status: SourceAvailabilityStatus;
  is_fallback: boolean;
  limitations?: string | null;
}

export interface EvidenceClaim {
  claim_id: string;
  claim_text: string;
  claim_category: string;
  support_type: ClaimSupportType;
  quality_label: EvidenceQualityLabel;
  quality_rationale: string;
  supporting_source_ids: string[];
  conflicting_source_ids?: string[];
  related_concepts: string[];
  uncertainty_flags: string[];
  preserved_measurements: string[];
  preserved_reference_ranges?: string[];
  language?: string;
  is_directly_supported: boolean;
}

export interface EvidenceQualityRuleInfo {
  label: EvidenceQualityLabel;
  display_name: string;
  summary: string;
  assignment_criteria: string;
  recommended_user_action: string;
}

export interface EvidenceQualityRulesResponse {
  rules: EvidenceQualityRuleInfo[];
  methodology_note: string;
  disclaimer: string;
}

export interface EvidenceExploreResponse {
  query?: string | null;
  total_sources: number;
  sources: EvidenceSourceMetadata[];
  quality_rules: EvidenceQualityRuleInfo[];
  fallback_active: boolean;
  availability_note?: string | null;
  disclaimer: string;
}

export interface EvidenceConceptDetailResponse {
  concept: string;
  title: string;
  quality_label: EvidenceQualityLabel;
  quality_rationale: string;
  sources: EvidenceSourceMetadata[];
  limitations: string;
  disclaimer: string;
}

export interface ReportEvidenceResponse {
  report_id: string;
  report_title: string;
  language: string;
  overall_quality: EvidenceQualityLabel;
  overall_rationale: string;
  claims: EvidenceClaim[];
  sources: EvidenceSourceMetadata[];
  uncertain_findings: string[];
  fallback_used: boolean;
  disclaimer: string;
}

export interface SavedEvidenceCreateRequest {
  source_id: string;
  concept: string;
  report_id?: string | null;
  claim_text?: string | null;
  evidence_quality?: EvidenceQualityLabel;
  notes?: string | null;
}

export interface SavedEvidenceItem {
  id: string;
  report_id?: string | null;
  source_id: string;
  concept: string;
  claim_text?: string | null;
  evidence_quality: EvidenceQualityLabel;
  notes?: string | null;
  source?: EvidenceSourceMetadata | null;
  created_at: string;
}
