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
  confidence: number;
  is_uncertain: boolean;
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
  report_date: string | null;
  extraction_confidence: number;
  extraction_status: 'verified' | 'needs_review' | 'low_confidence';
  measurements_count: number;
  has_explanation: boolean;
  created_at: string;
}

export interface MedicalReportDetail extends MedicalReportSummary {
  patient_label: string | null;
  raw_extracted_text: string;
  uncertainty_reasons: string[];
  measurements: ExtractedMeasurement[];
  explanation: ReportExplanation | null;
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
  live_available: boolean;
  live_model: string | null;
  language: LanguageCode;
  language_name: string;
  report_id: string | null;
  report_title: string | null;
  conversation_id: string | null;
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
  interrupted?: boolean;
}
