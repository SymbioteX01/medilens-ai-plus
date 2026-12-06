import type { LanguageCode } from '../i18n';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  preferred_language: LanguageCode;
  onboarding_completed: boolean;
  created_at: string;
}

export interface AuthSession {
  access_token?: string | null;
  refresh_token?: string | null;
  token_type: string;
  requires_email_verification?: boolean;
  message?: string | null;
  user?: UserProfile | null;
}

export interface HealthStatus {
  status: string;
  app_name: string;
  auth_provider: string;
  database_connected: boolean;
  ocr_ready: boolean;
  llm_configured: boolean;
  llm_provider: string;
  supported_languages_count: number;
}

export interface ExtractedMeasurement {
  id: string;
  test_name: string;
  canonical_name: string;
  measured_value_raw: string;
  measured_value_num: number | null;
  unit: string | null;
  reference_range_raw: string | null;
  ref_low: number | null;
  ref_high: number | null;
  abnormality_flag: 'normal' | 'outside_range' | 'uncertain';
  report_flag_raw: string | null;
  original_text?: string | null;
  page_number?: number;
  verification_status?: 'verified' | 'uncertain' | 'user_corrected' | 'needs_review' | string;
  confidence: number;
  is_uncertain: boolean;
}

export interface ExtractedSection {
  id: string;
  section_key: string;
  section_label: string;
  extracted_value: string;
  original_text: string;
  confidence: number;
  page_number: number;
  verification_status: 'verified' | 'uncertain' | 'user_corrected' | 'needs_review' | string;
  is_uncertain: boolean;
  uncertainty_reason?: string | null;
  clinical_terms: string[];
}

export interface SectionNote {
  section_label: string;
  documented_finding: string;
  plain_explanation: string;
  terminology_explained?: string | null;
  uncertainty_note?: string | null;
}

export interface TerminologyGlossaryItem {
  term: string;
  simple_meaning: string;
  context_in_report?: string | null;
}

export interface MedicalSourceRef {
  id: string;
  title: string;
  organization: string;
  url: string;
  concept: string;
}

export interface ReportExplanation {
  id: string;
  report_id: string;
  language: LanguageCode;
  summary: string;
  key_takeaways: string[];
  measurement_notes: Array<{
    test_name: string;
    plain_explanation: string;
    range_context: string;
    uncertainty_note?: string | null;
  }>;
  section_notes?: SectionNote[];
  terminology_glossary?: TerminologyGlossaryItem[];
  questions_for_doctor: string[];
  limitations_and_uncertainty: string;
  disclaimer: string;
  sources: MedicalSourceRef[];
  created_at: string;
}

export interface MedicalReportSummary {
  id: string;
  title: string;
  file_name: string;
  file_type: string;
  document_type?: string;
  report_category?: string;
  report_category_label?: string | null;
  page_count?: number;
  report_date: string | null;
  extraction_confidence: number;
  extraction_status: 'verified' | 'needs_review' | 'low_confidence';
  measurements_count: number;
  sections_count?: number;
  has_explanation: boolean;
  created_at: string;
}

export interface MedicalReportDetail extends MedicalReportSummary {
  patient_label: string | null;
  raw_extracted_text: string;
  uncertainty_reasons: string[];
  document_metadata?: Record<string, unknown>;
  structured_sections?: ExtractedSection[];
  measurements: ExtractedMeasurement[];
  explanation: ReportExplanation | null;
}

export interface VerifyReportFieldsRequest {
  report_date?: string | null;
  sections?: Array<{
    id: string;
    extracted_value: string;
    confirm_verified?: boolean;
  }>;
  measurements?: Array<{
    id: string;
    test_name?: string;
    measured_value_raw?: string;
    unit?: string | null;
    reference_range_raw?: string | null;
    confirm_verified?: boolean;
  }>;
}

export interface ExplainTermResponse {
  term: string;
  language: LanguageCode;
  what_it_means: string;
  body_role: string;
  why_measured: string;
  what_report_says: string;
  range_relationship: string;
  doctor_clarifications: string[];
  uncertainty_note: string | null;
  sources: MedicalSourceRef[];
  disclaimer: string;
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: LanguageCode;
  emergency_triggered: boolean;
  referenced_tests: string[];
  sources: MedicalSourceRef[];
  evidence_references?: HealthHistoryEvidenceRef[];
  created_at: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  report_id: string | null;
  report_title: string | null;
  language: LanguageCode;
  updated_at: string;
  message_count: number;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessageItem[];
}

export interface ComparisonSeriesPoint {
  report_id: string;
  report_title: string;
  report_date: string;
  measured_value_num: number;
  measured_value_raw: string;
  unit: string;
  reference_range_raw: string | null;
  abnormality_flag: string;
}

export interface ComparableTestSeries {
  canonical_name: string;
  display_name: string;
  unit: string;
  points: ComparisonSeriesPoint[];
  trend_direction: 'increasing' | 'decreasing' | 'stable' | 'mixed';
  delta_summary: string;
}

export interface ComparisonResult {
  comparable_series: ComparableTestSeries[];
  non_comparable_notes: string[];
  ai_summary: string | null;
  ai_error: string | null;
  disclaimer: string;
}

export type VoiceMode = 'gemini_live' | 'fallback_pipeline';
export type VoiceAssistantMode = 'report_assistant' | 'health_companion';

export interface HealthHistoryEvidenceRef {
  report_id: string;
  report_title: string;
  report_date: string | null;
  has_report_date: boolean;
  biomarker: string;
  canonical_name: string;
  original_value: string;
  original_unit: string | null;
  reference_range: string | null;
  confidence: number;
  is_verified: boolean;
}

export interface HealthHistoryContextSummary {
  total_reports: number;
  reports_with_dates: number;
  reports_missing_dates: number;
  unique_biomarkers_count: number;
  verified_observations_count: number;
  unverified_observations_count: number;
  comparable_trends_count: number;
  top_biomarkers: string[];
  latest_report_id: string | null;
  latest_report_title: string | null;
  latest_report_date: string | null;
  insufficient_data_state: string | null;
  guidance: string;
}

export type VoiceState =
  | 'idle'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'reconnecting'
  | 'error'
  | 'ended';

export interface VoiceSessionResponse {
  session_token: string;
  ws_path: string;
  mode: VoiceMode;
  assistant_mode?: VoiceAssistantMode;
  live_available: boolean;
  live_model: string | null;
  language: LanguageCode;
  language_name: string;
  report_id: string | null;
  report_title: string | null;
  conversation_id: string | null;
  history_reports_count?: number;
  history_verified_trends_count?: number;
  expires_in_seconds: number;
  disclaimer: string;
}

export interface VoiceLanguageCapability {
  code: LanguageCode;
  name: string;
  bcp47: string;
  dir: 'ltr' | 'rtl';
  live_audio_supported: boolean;
  browser_speech_note: string;
}

export interface VoiceCapabilitiesResponse {
  live_available: boolean;
  live_model: string | null;
  fallback_available: boolean;
  audio_persisted: boolean;
  languages: VoiceLanguageCapability[];
}

export interface VoiceTurnItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: LanguageCode;
  emergency_triggered: boolean;
  sources: MedicalSourceRef[];
  evidence_references?: HealthHistoryEvidenceRef[];
  interrupted?: boolean;
}

export interface TimelineReportItem {
  id: string;
  title: string;
  report_type: string;
  file_name: string;
  file_type: string;
  report_date: string | null;
  report_date_iso: string | null;
  has_report_date: boolean;
  effective_date_iso: string;
  biomarkers_count: number;
  trend_comparisons_available: number;
  comparable_biomarker_names: string[];
  extraction_status: 'verified' | 'needs_review' | 'low_confidence';
  extraction_confidence: number;
  has_explanation: boolean;
  created_at: string;
}

export interface HealthTimelineResponse {
  total_reports: number;
  reports_with_dates: number;
  reports_missing_dates: number;
  total_biomarkers_extracted: number;
  unique_biomarkers_count: number;
  comparable_biomarkers_count: number;
  insufficient_data_state: 'no_reports' | 'single_report' | 'missing_dates' | 'no_common_biomarkers' | null;
  next_step_guidance: string | null;
  timeline: TimelineReportItem[];
}

export interface BiomarkerCatalogItem {
  canonical_name: string;
  display_name: string;
  observation_count: number;
  verified_observation_count: number;
  units_seen: string[];
  has_compatible_trend: boolean;
  has_unit_conflict: boolean;
  latest_value_raw: string | null;
  latest_unit: string | null;
  latest_date: string | null;
}

export interface BiomarkerCatalogResponse {
  biomarkers: BiomarkerCatalogItem[];
}

export interface BiomarkerObservationItem {
  measurement_id: string;
  biomarker_name: string;
  canonical_name: string;
  original_value_raw: string;
  original_value_num: number | null;
  original_unit: string | null;
  normalized_value_num: number | null;
  normalized_unit: string | null;
  conversion_applied: boolean;
  conversion_note: string | null;
  reference_range_raw: string | null;
  ref_low: number | null;
  ref_high: number | null;
  abnormality_flag: 'normal' | 'outside_range' | 'uncertain' | string;
  report_id: string;
  report_title: string;
  report_type: string;
  report_date: string | null;
  report_date_iso: string | null;
  has_report_date: boolean;
  effective_date_iso: string;
  extraction_confidence: number;
  is_uncertain: boolean;
  is_verified: boolean;
  report_extraction_status: string;
}

export interface BiomarkerReferenceBand {
  ref_low: number | null;
  ref_high: number | null;
  unit: string;
  is_consistent_across_reports: boolean;
  source_note: string;
}

export interface BiomarkerTrendResponse {
  canonical_name: string;
  display_name: string;
  observations: BiomarkerObservationItem[];
  chart_unit: string | null;
  chartable_points: BiomarkerObservationItem[];
  incompatible_observations: BiomarkerObservationItem[];
  reference_band: BiomarkerReferenceBand | null;
  reference_range_note: string;
  missing_dates_count: number;
  unverified_count: number;
  insufficient_data_reason:
    | 'no_observations'
    | 'single_observation'
    | 'incompatible_units'
    | 'missing_dates'
    | 'non_numeric'
    | null;
  next_step_guidance: string | null;
  disclaimer: string;
}

export interface BiomarkerComparisonRow {
  canonical_name: string;
  display_name: string;
  earlier_test_name: string;
  later_test_name: string;
  earlier_value_raw: string;
  earlier_value_num: number | null;
  earlier_unit: string | null;
  earlier_reference_range: string | null;
  earlier_confidence: number;
  earlier_is_verified: boolean;
  later_value_raw: string;
  later_value_num: number | null;
  later_unit: string | null;
  later_reference_range: string | null;
  later_confidence: number;
  later_is_verified: boolean;
  comparison_status:
    | 'comparable_exact'
    | 'comparable_converted'
    | 'unavailable_incompatible_units'
    | 'unavailable_non_numeric'
    | 'unavailable_missing_unit';
  comparison_unit: string | null;
  conversion_applied: boolean;
  conversion_note: string | null;
  earlier_converted_num: number | null;
  later_converted_num: number | null;
  absolute_difference: number | null;
  percent_difference: number | null;
  percent_difference_note: string | null;
  direction: 'increased' | 'decreased' | 'unchanged' | 'unavailable';
  reference_ranges_differ: boolean;
  availability_reason: string | null;
  uncertainty_warning: string | null;
}

export interface TrendCompareResponse {
  earlier_report: TimelineReportItem;
  later_report: TimelineReportItem;
  common_biomarkers: BiomarkerComparisonRow[];
  compatible_count: number;
  incompatible_count: number;
  earlier_only_biomarkers: string[];
  later_only_biomarkers: string[];
  insufficient_data_reason: 'no_common_biomarkers' | 'incompatible_units' | null;
  next_step_guidance: string | null;
  warnings: string[];
  disclaimer: string;
}

export interface TrendExplainResponse {
  scope: 'biomarker' | 'comparison' | 'overview' | string;
  canonical_name: string | null;
  language: LanguageCode;
  evidence_sufficient: boolean;
  insufficient_evidence_reason: string | null;
  summary: string;
  what_changed: string[];
  stable_values: string[];
  discuss_with_doctor: string[];
  data_limitations: string[];
  included_observations_count: number;
  excluded_unverified_count: number;
  excluded_unverified_notes: string[];
  sources: MedicalSourceRef[];
  disclaimer: string;
}
