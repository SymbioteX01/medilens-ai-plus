import uuid
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.db.models import Conversation, ExtractedMeasurement, Message, Report, parse_uuid, utcnow


def resolve_authorized_chat_context(
    db: Session,
    user_id: uuid.UUID,
    conversation_id: Optional[str],
    report_id: Optional[str],
) -> Tuple[Optional[Conversation], Optional[Report], List[ExtractedMeasurement], List[Dict[str, str]]]:
    """Load owned conversation, optional owned report, measurements, and message history."""
    conv: Optional[Conversation] = None
    if conversation_id:
        cid = parse_uuid(conversation_id, "conversation_id")
        conv = (
            db.query(Conversation)
            .filter(Conversation.id == cid, Conversation.user_id == user_id)
            .first()
        )
        if not conv:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )

    requested_report_uuid = parse_uuid(report_id, "report_id") if report_id else None
    effective_report_uuid = requested_report_uuid or (conv.report_id if conv else None)

    report: Optional[Report] = None
    measurements: List[ExtractedMeasurement] = []
    if effective_report_uuid:
        report = (
            db.query(Report)
            .filter(Report.id == effective_report_uuid, Report.user_id == user_id)
            .first()
        )
        if not report:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced report not found.",
            )
        measurements = (
            db.query(ExtractedMeasurement)
            .filter(ExtractedMeasurement.report_id == report.id)
            .all()
        )

    history: List[Dict[str, str]] = []
    if conv:
        history_rows = (
            db.query(Message)
            .filter(Message.conversation_id == conv.id)
            .order_by(Message.created_at.asc())
            .all()
        )
        history = [{"role": m.role, "content": m.content} for m in history_rows]

    return conv, report, measurements, history


def persist_chat_turn(
    db: Session,
    user_id: uuid.UUID,
    conv: Optional[Conversation],
    report: Optional[Report],
    language: str,
    user_text: str,
    assistant_text: str,
    emergency_triggered: bool,
    referenced_tests: List[str],
    sources: List[Dict[str, Any]],
) -> Tuple[Conversation, Message, Message]:
    """Create or update a Conversation and persist a user + assistant Message pair."""
    if not conv:
        title_snippet = user_text.strip()[:60]
        conv = Conversation(
            user_id=user_id,
            report_id=report.id if report else None,
            title=title_snippet or "Health Question",
            language=language,
        )
        db.add(conv)
        db.flush()
    else:
        if report and conv.report_id != report.id:
            conv.report_id = report.id
        conv.language = language
        conv.updated_at = utcnow()

    user_msg = Message(
        conversation_id=conv.id,
        user_id=user_id,
        role="user",
        content=user_text.strip(),
        language=language,
        emergency_triggered=emergency_triggered,
        referenced_tests=[],
        sources=[],
    )
    assistant_msg = Message(
        conversation_id=conv.id,
        user_id=user_id,
        role="assistant",
        content=assistant_text.strip(),
        language=language,
        emergency_triggered=emergency_triggered,
        referenced_tests=referenced_tests,
        sources=sources,
    )
    db.add(user_msg)
    db.add(assistant_msg)
    db.commit()
    db.refresh(conv)
    db.refresh(user_msg)
    db.refresh(assistant_msg)
    return conv, user_msg, assistant_msg
