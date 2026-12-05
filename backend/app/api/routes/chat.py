from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_llm_client
from app.core.config import SUPPORTED_LANGUAGES, Settings, get_settings
from app.core.rate_limit import rate_limiter
from app.db.base import get_db
from app.db.models import Conversation, ExtractedMeasurement, Message, Profile, Report, parse_uuid, utcnow
from app.schemas.auth import MessageResponse
from app.schemas.chat import (
    ChatMessageItem,
    ChatMessageRequest,
    ChatTurnResponse,
    ConversationDetail,
    ConversationSummary,
)
from app.services.ai_engine import LLMClient, generate_chat_response

router = APIRouter(prefix="/api/chat", tags=["chat"])


def _msg_to_item(msg: Message) -> ChatMessageItem:
    return ChatMessageItem(
        id=str(msg.id),
        role=msg.role,
        content=msg.content,
        language=msg.language,
        emergency_triggered=msg.emergency_triggered,
        referenced_tests=msg.referenced_tests,
        sources=msg.sources,
        created_at=msg.created_at.isoformat(),
    )


@router.get("/conversations", response_model=List[ConversationSummary])
def list_conversations(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    convs = (
        db.query(Conversation)
        .filter(Conversation.user_id == current_user.id)
        .order_by(Conversation.updated_at.desc())
        .all()
    )
    out: List[ConversationSummary] = []
    for c in convs:
        rep_title = None
        if c.report_id:
            rep = db.query(Report).filter(Report.id == c.report_id, Report.user_id == current_user.id).first()
            rep_title = rep.title if rep else None
        msg_count = db.query(Message).filter(Message.conversation_id == c.id).count()
        out.append(
            ConversationSummary(
                id=str(c.id),
                title=c.title,
                report_id=str(c.report_id) if c.report_id else None,
                report_title=rep_title,
                language=c.language,
                updated_at=c.updated_at.isoformat(),
                message_count=msg_count,
            )
        )
    return out


@router.get("/conversations/{conversation_id}", response_model=ConversationDetail)
def get_conversation(
    conversation_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cid = parse_uuid(conversation_id, "conversation_id")
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == cid, Conversation.user_id == current_user.id)
        .first()
    )
    if not conv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )

    rep_title = None
    if conv.report_id:
        rep = db.query(Report).filter(Report.id == conv.report_id, Report.user_id == current_user.id).first()
        rep_title = rep.title if rep else None

    msgs = (
        db.query(Message)
        .filter(Message.conversation_id == conv.id)
        .order_by(Message.created_at.asc())
        .all()
    )
    return ConversationDetail(
        id=str(conv.id),
        title=conv.title,
        report_id=str(conv.report_id) if conv.report_id else None,
        report_title=rep_title,
        language=conv.language,
        updated_at=conv.updated_at.isoformat(),
        message_count=len(msgs),
        messages=[_msg_to_item(m) for m in msgs],
    )


@router.post("/message", response_model=ChatTurnResponse)
def send_chat_message(
    payload: ChatMessageRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    llm: LLMClient = Depends(get_llm_client),
):
    if payload.language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported language code.",
        )

    rate_limiter.check(f"ai:{current_user.id}", settings.rate_limit_ai_per_hour)

    conv: Optional[Conversation] = None
    if payload.conversation_id:
        cid = parse_uuid(payload.conversation_id, "conversation_id")
        conv = (
            db.query(Conversation)
            .filter(
                Conversation.id == cid,
                Conversation.user_id == current_user.id,
            )
            .first()
        )
        if not conv:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Conversation not found.",
            )

    requested_report_id = parse_uuid(payload.report_id, "report_id") if payload.report_id else None
    report_id = requested_report_id or (conv.report_id if conv else None)
    report: Optional[Report] = None
    measurements: List[ExtractedMeasurement] = []
    if report_id:
        report = (
            db.query(Report)
            .filter(Report.id == report_id, Report.user_id == current_user.id)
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

    if not conv:
        title_snippet = payload.message.strip()[:60]
        conv = Conversation(
            user_id=current_user.id,
            report_id=report.id if report else None,
            title=title_snippet or "Health Question",
            language=payload.language,
        )
        db.add(conv)
        db.flush()
    else:
        if requested_report_id and conv.report_id != requested_report_id:
            conv.report_id = requested_report_id
        conv.language = payload.language
        conv.updated_at = utcnow()

    history_rows = (
        db.query(Message)
        .filter(Message.conversation_id == conv.id)
        .order_by(Message.created_at.asc())
        .all()
    )
    history = [{"role": m.role, "content": m.content} for m in history_rows]

    ai_out = generate_chat_response(
        user_message=payload.message.strip(),
        language=payload.language,
        history=history,
        report=report,
        measurements=measurements,
        llm=llm,
    )

    user_msg = Message(
        conversation_id=conv.id,
        user_id=current_user.id,
        role="user",
        content=payload.message.strip(),
        language=payload.language,
        emergency_triggered=ai_out["emergency_triggered"],
        referenced_tests=[],
        sources=[],
    )
    assistant_msg = Message(
        conversation_id=conv.id,
        user_id=current_user.id,
        role="assistant",
        content=ai_out["reply"],
        language=payload.language,
        emergency_triggered=ai_out["emergency_triggered"],
        referenced_tests=ai_out["referenced_tests"],
        sources=ai_out["sources"],
    )
    db.add(user_msg)
    db.add(assistant_msg)
    db.commit()
    db.refresh(user_msg)
    db.refresh(assistant_msg)

    return ChatTurnResponse(
        conversation_id=str(conv.id),
        user_message=_msg_to_item(user_msg),
        assistant_message=_msg_to_item(assistant_msg),
    )


@router.delete("/conversations/{conversation_id}", response_model=MessageResponse)
def delete_conversation(
    conversation_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cid = parse_uuid(conversation_id, "conversation_id")
    conv = (
        db.query(Conversation)
        .filter(Conversation.id == cid, Conversation.user_id == current_user.id)
        .first()
    )
    if not conv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    db.delete(conv)
    db.commit()
    return MessageResponse(message="Conversation deleted.")
