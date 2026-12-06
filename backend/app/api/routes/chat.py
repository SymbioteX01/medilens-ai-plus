from typing import List, Optional, Set

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_llm_client
from app.core.config import SUPPORTED_LANGUAGES, Settings, get_settings
from app.core.rate_limit import rate_limiter
from app.db.base import get_db
from app.db.models import Conversation, Message, Profile, Report, parse_uuid
from app.schemas.auth import MessageResponse
from app.schemas.chat import (
    ChatMessageItem,
    ChatMessageRequest,
    ChatTurnResponse,
    ConversationDetail,
    ConversationSummary,
)
from app.services.ai_engine import (
    LLMClient,
    generate_chat_response,
    generate_health_companion_chat_response,
)
from app.services.chat_service import (
    decode_message_sources_and_evidence,
    persist_chat_turn,
    resolve_authorized_chat_context,
)
from app.services.health_history_service import (
    build_health_history_context,
    match_evidence_for_turn,
)

router = APIRouter(prefix="/api/chat", tags=["chat"])


def _get_owned_report_ids(db: Session, user_id) -> Set[str]:
    rows = db.query(Report.id).filter(Report.user_id == user_id).all()
    return {str(row[0]) for row in rows}


def _msg_to_item(
    msg: Message, owned_report_ids: Optional[Set[str]] = None
) -> ChatMessageItem:
    clean_sources, evidence_refs = decode_message_sources_and_evidence(
        msg.sources, owned_report_ids=owned_report_ids
    )
    return ChatMessageItem(
        id=str(msg.id),
        role=msg.role,
        content=msg.content,
        language=msg.language,
        emergency_triggered=msg.emergency_triggered,
        referenced_tests=msg.referenced_tests,
        sources=clean_sources,
        evidence_references=evidence_refs,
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
        .filter(Message.conversation_id == conv.id, Message.user_id == current_user.id)
        .order_by(Message.created_at.asc())
        .all()
    )
    owned_report_ids = _get_owned_report_ids(db, current_user.id)
    return ConversationDetail(
        id=str(conv.id),
        title=conv.title,
        report_id=str(conv.report_id) if conv.report_id else None,
        report_title=rep_title,
        language=conv.language,
        updated_at=conv.updated_at.isoformat(),
        message_count=len(msgs),
        messages=[_msg_to_item(m, owned_report_ids=owned_report_ids) for m in msgs],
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

    evidence_refs = []
    if payload.assistant_mode == "health_companion":
        conv, report, _measurements, history = resolve_authorized_chat_context(
            db=db,
            user_id=current_user.id,
            conversation_id=payload.conversation_id,
            report_id=None,
        )
        history_ctx = build_health_history_context(db, current_user.id)
        ai_out = generate_health_companion_chat_response(
            user_message=payload.message.strip(),
            language=payload.language,
            history=history,
            compact_history_context=history_ctx.compact_prompt_context,
            kb_terms=history_ctx.all_terms_for_kb,
            llm=llm,
        )
        evidence_refs = match_evidence_for_turn(
            payload.message.strip(), ai_out["reply"], history_ctx.evidence_items
        )
    else:
        conv, report, measurements, history = resolve_authorized_chat_context(
            db=db,
            user_id=current_user.id,
            conversation_id=payload.conversation_id,
            report_id=payload.report_id,
        )

        ai_out = generate_chat_response(
            user_message=payload.message.strip(),
            language=payload.language,
            history=history,
            report=report,
            measurements=measurements,
            llm=llm,
        )

    evidence_payload = [e.model_dump() for e in evidence_refs]
    conv, user_msg, assistant_msg = persist_chat_turn(
        db=db,
        user_id=current_user.id,
        conv=conv,
        report=report,
        language=payload.language,
        user_text=payload.message.strip(),
        assistant_text=ai_out["reply"],
        emergency_triggered=ai_out["emergency_triggered"],
        referenced_tests=ai_out["referenced_tests"],
        sources=ai_out["sources"],
        evidence_references=evidence_payload,
    )

    owned_report_ids = _get_owned_report_ids(db, current_user.id)
    assistant_item = _msg_to_item(assistant_msg, owned_report_ids=owned_report_ids)

    return ChatTurnResponse(
        conversation_id=str(conv.id),
        user_message=_msg_to_item(user_msg, owned_report_ids=owned_report_ids),
        assistant_message=assistant_item,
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
