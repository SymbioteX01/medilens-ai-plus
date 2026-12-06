from typing import List, Literal, Optional
from pydantic import BaseModel


VoiceMode = Literal["gemini_live", "fallback_pipeline"]
VoiceAssistantMode = Literal["report_assistant", "health_companion"]


class HealthHistoryEvidenceRef(BaseModel):
    report_id: str
    report_title: str
    report_date: Optional[str] = None
    has_report_date: bool = True
    biomarker: str
    canonical_name: str
    original_value: str
    original_unit: Optional[str] = None
    reference_range: Optional[str] = None
    confidence: float
    is_verified: bool


class HealthHistoryContextSummary(BaseModel):
    total_reports: int
    reports_with_dates: int
    reports_missing_dates: int
    unique_biomarkers_count: int
    verified_observations_count: int
    unverified_observations_count: int
    comparable_trends_count: int
    top_biomarkers: List[str]
    latest_report_id: Optional[str] = None
    latest_report_title: Optional[str] = None
    latest_report_date: Optional[str] = None
    insufficient_data_state: Optional[str] = None
    guidance: str


class VoiceSessionCreateRequest(BaseModel):
    report_id: Optional[str] = None
    conversation_id: Optional[str] = None
    language: str = "en"
    preferred_mode: Literal["auto", "gemini_live", "fallback"] = "auto"
    assistant_mode: VoiceAssistantMode = "report_assistant"


class VoiceSessionCreateResponse(BaseModel):
    session_token: str
    ws_path: str
    mode: VoiceMode
    assistant_mode: VoiceAssistantMode = "report_assistant"
    live_available: bool
    live_model: Optional[str] = None
    language: str
    language_name: str
    report_id: Optional[str] = None
    report_title: Optional[str] = None
    conversation_id: Optional[str] = None
    history_reports_count: int = 0
    history_verified_trends_count: int = 0
    expires_in_seconds: int
    disclaimer: str


class VoiceLanguageCapability(BaseModel):
    code: str
    name: str
    bcp47: str
    dir: Literal["ltr", "rtl"]
    live_audio_supported: bool
    browser_speech_note: str


class VoiceCapabilitiesResponse(BaseModel):
    live_available: bool
    live_model: Optional[str] = None
    fallback_available: bool
    audio_persisted: bool
    languages: List[VoiceLanguageCapability]
