from typing import List, Literal, Optional
from pydantic import BaseModel, Field

from app.schemas.report import MedicalSourceRef
from app.schemas.voice import HealthHistoryEvidenceRef, VoiceAssistantMode


class ChatMessageRequest(BaseModel):
    conversation_id: Optional[str] = None
    report_id: Optional[str] = None
    language: str = "en"
    message: str = Field(min_length=1, max_length=2000)
    assistant_mode: VoiceAssistantMode = "report_assistant"


class ChatMessageItem(BaseModel):
    id: str
    role: str
    content: str
    language: str
    emergency_triggered: bool
    referenced_tests: List[str]
    sources: List[MedicalSourceRef]
    evidence_references: List[HealthHistoryEvidenceRef] = Field(default_factory=list)
    created_at: str


class ChatTurnResponse(BaseModel):
    conversation_id: str
    user_message: ChatMessageItem
    assistant_message: ChatMessageItem


class ConversationSummary(BaseModel):
    id: str
    title: str
    report_id: Optional[str] = None
    report_title: Optional[str] = None
    language: str
    updated_at: str
    message_count: int


class ConversationDetail(ConversationSummary):
    messages: List[ChatMessageItem]
