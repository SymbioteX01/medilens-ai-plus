from contextlib import contextmanager

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import LANGUAGE_NAMES, SUPPORTED_LANGUAGES, Settings, get_settings
from app.core.rate_limit import rate_limiter
from app.db.base import get_db
from app.db.models import Profile
from app.schemas.voice import (
    HealthHistoryContextSummary,
    VoiceCapabilitiesResponse,
    VoiceMode,
    VoiceSessionCreateRequest,
    VoiceSessionCreateResponse,
)
from app.services.ai_engine import EDUCATIONAL_DISCLAIMER, _normalize_gemini_model
from app.services.chat_service import resolve_authorized_chat_context
from app.services.health_history_service import build_health_history_context
from app.services.voice_service import (
    LiveUpstreamConnector,
    bridge_gemini_live_session,
    build_voice_language_capabilities,
    default_live_upstream_connector,
    voice_session_manager,
)

router = APIRouter(prefix="/api/voice", tags=["voice"])


def get_live_upstream_connector() -> LiveUpstreamConnector:
    return default_live_upstream_connector


@router.get("/capabilities", response_model=VoiceCapabilitiesResponse)
def get_voice_capabilities(
    _current_user: Profile = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    live_available = settings.is_gemini_live_configured
    return VoiceCapabilitiesResponse(
        live_available=live_available,
        live_model=_normalize_gemini_model(settings.gemini_live_model) if live_available else None,
        fallback_available=settings.is_llm_configured,
        audio_persisted=False,
        languages=build_voice_language_capabilities(),
    )


@router.get("/health-history/context", response_model=HealthHistoryContextSummary)
def get_voice_health_history_context(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ctx = build_health_history_context(db, current_user.id)
    return ctx.summary


@router.post("/sessions", response_model=VoiceSessionCreateResponse)
def create_voice_session(
    payload: VoiceSessionCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if payload.language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported language code.",
        )

    rate_limiter.check(f"ai:{current_user.id}", settings.rate_limit_ai_per_hour)

    history_reports_count = 0
    history_verified_trends_count = 0
    if payload.assistant_mode == "health_companion":
        conv, _unused_report, _measurements, _history = resolve_authorized_chat_context(
            db=db,
            user_id=current_user.id,
            conversation_id=payload.conversation_id,
            report_id=None,
        )
        report = None
        history_ctx = build_health_history_context(db, current_user.id)
        history_reports_count = history_ctx.summary.total_reports
        history_verified_trends_count = history_ctx.verified_trends_count
    else:
        conv, report, _measurements, _history = resolve_authorized_chat_context(
            db=db,
            user_id=current_user.id,
            conversation_id=payload.conversation_id,
            report_id=payload.report_id,
        )

    live_available = settings.is_gemini_live_configured
    if payload.preferred_mode == "gemini_live" and not live_available:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Gemini Live API is not configured on the server.",
        )

    if not settings.is_llm_configured:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                f"AI provider ({settings.llm_provider}) API key is not configured on the server. "
                "Please configure GEMINI_API_KEY in the backend environment."
            ),
        )

    mode: VoiceMode = (
        "gemini_live"
        if (payload.preferred_mode != "fallback" and live_available)
        else "fallback_pipeline"
    )

    record = voice_session_manager.create_session(
        user_id=current_user.id,
        report_id=str(report.id) if report else None,
        conversation_id=str(conv.id) if conv else None,
        language=payload.language,
        mode=mode,
        ttl_seconds=settings.voice_session_ttl_seconds,
        assistant_mode=payload.assistant_mode,
    )

    return VoiceSessionCreateResponse(
        session_token=record.token,
        ws_path="/api/voice/live",
        mode=mode,
        assistant_mode=record.assistant_mode,
        live_available=live_available,
        live_model=_normalize_gemini_model(settings.gemini_live_model) if live_available else None,
        language=payload.language,
        language_name=LANGUAGE_NAMES.get(payload.language, "English"),
        report_id=record.report_id,
        report_title=report.title if report else None,
        conversation_id=record.conversation_id,
        history_reports_count=history_reports_count,
        history_verified_trends_count=history_verified_trends_count,
        expires_in_seconds=settings.voice_session_ttl_seconds,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )


@router.websocket("/live")
async def voice_live_websocket(
    websocket: WebSocket,
    session_token: str = Query(default=""),
    settings: Settings = Depends(get_settings),
    connector: LiveUpstreamConnector = Depends(get_live_upstream_connector),
):
    session = voice_session_manager.consume_session(session_token)
    if not session or session.mode != "gemini_live":
        await websocket.close(code=4401, reason="Invalid or expired voice session.")
        return

    db_dep = websocket.app.dependency_overrides.get(get_db, get_db)

    @contextmanager
    def db_factory():
        gen = db_dep()
        db = next(gen)
        try:
            yield db
        finally:
            try:
                next(gen)
            except StopIteration:
                pass

    await websocket.accept()
    try:
        await bridge_gemini_live_session(
            client_ws=websocket,
            session=session,
            db_factory=db_factory,
            settings=settings,
            connector=connector,
        )
    except WebSocketDisconnect:
        return
    finally:
        try:
            await websocket.close()
        except Exception:
            pass
