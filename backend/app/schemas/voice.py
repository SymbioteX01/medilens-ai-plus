from typing import List, Literal, Optional
from pydantic import BaseModel


VoiceMode = Literal["gemini_live", "fallback_pipeline"]


class VoiceSessionCreateRequest(BaseModel):
    report_id: Optional[str] = None
    conversation_id: Optional[str] = None
    language: str = "en"
    preferred_mode: Literal["auto", "gemini_live", "fallback"] = "auto"


class VoiceSessionCreateResponse(BaseModel):
    session_token: str
    ws_path: str
    mode: VoiceMode
    live_available: bool
    live_model: Optional[str] = None
    language: str
    language_name: str
    report_id: Optional[str] = None
    report_title: Optional[str] = None
    conversation_id: Optional[str] = None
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
