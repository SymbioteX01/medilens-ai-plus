import uuid
from typing import Any, Dict, List, Optional, Set, Tuple

from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.db.models import Conversation, ExtractedMeasurement, Message, Report, parse_uuid, utcnow
from app.schemas.voice import HealthHistoryEvidenceRef

EVIDENCE_ENTRY_KIND = "evidence_reference"


def encode_message_sources_payload(
    sources: List[Dict[str, Any]],
    evidence_references: Optional[List[Dict[str, Any]]] = None,
) -> List[Dict[str, Any]]:
    """
    Pack MedicalSourceRef dicts and optional HealthHistoryEvidenceRef envelopes
    into the existing Message.sources JSON/JSONB column without schema changes.
    """
    payload: List[Dict[str, Any]] = [
        dict(s) for s in (sources or []) if isinstance(s, dict) and s.get("_kind") != EVIDENCE_ENTRY_KIND
    ]
    for ev in evidence_references or []:
        if isinstance(ev, dict):
            payload.append({"_kind": EVIDENCE_ENTRY_KIND, "evidence": dict(ev)})
    return payload


def decode_message_sources_and_evidence(
    raw_sources: Any,
    owned_report_ids: Optional[Set[str]] = None,
) -> Tuple[List[Dict[str, Any]], List[HealthHistoryEvidenceRef]]:
    """
    Separate clean MedicalSourceRef dicts from persisted HealthHistoryEvidenceRef
    envelopes, enforcing ownership against `owned_report_ids` when provided.
    """
    clean_sources: List[Dict[str, Any]] = []
    evidence_refs: List[HealthHistoryEvidenceRef] = []

    if not isinstance(raw_sources, list):
        return clean_sources, evidence_refs

    for entry in raw_sources:
        if not isinstance(entry, dict):
            continue
        if entry.get("_kind") == EVIDENCE_ENTRY_KIND:
            ev_data = entry.get("evidence")
            if not isinstance(ev_data, dict):
                continue
            try:
                ev_obj = HealthHistoryEvidenceRef.model_validate(ev_data)
            except ValidationError:
                continue
            if owned_report_ids is not None and ev_obj.report_id not in owned_report_ids:
                continue
            evidence_refs.append(ev_obj)
        else:
            clean_sources.append(entry)

    return clean_sources, evidence_refs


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
    evidence_references: Optional[List[Dict[str, Any]]] = None,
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
    stored_sources = encode_message_sources_payload(sources, evidence_references)
    assistant_msg = Message(
        conversation_id=conv.id,
        user_id=user_id,
        role="assistant",
        content=assistant_text.strip(),
        language=language,
        emergency_triggered=emergency_triggered,
        referenced_tests=referenced_tests,
        sources=stored_sources,
    )
    db.add(user_msg)
    db.add(assistant_msg)
    db.commit()
    db.refresh(conv)
    db.refresh(user_msg)
    db.refresh(assistant_msg)
    return conv, user_msg, assistant_msg
