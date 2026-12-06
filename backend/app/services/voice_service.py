import asyncio
import contextlib
import json
import secrets
import threading
import time
import uuid
from dataclasses import dataclass
from typing import Any, Callable, ContextManager, Dict, List, Optional

import websockets
from fastapi import WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from app.core.config import LANGUAGE_NAMES, SUPPORTED_LANGUAGES, Settings
from app.schemas.voice import (
    HealthHistoryEvidenceRef,
    VoiceAssistantMode,
    VoiceLanguageCapability,
    VoiceMode,
)
from app.services.ai_engine import (
    _normalize_gemini_model,
    build_health_companion_voice_instruction,
    build_voice_system_instruction,
    detect_emergency_intent,
)
from app.services.chat_service import persist_chat_turn, resolve_authorized_chat_context
from app.services.health_history_service import (
    build_health_history_context,
    match_evidence_for_turn,
)

GEMINI_LIVE_WS_URL = (
    "wss://generativelanguage.googleapis.com/ws/"
    "google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent"
)

VOICE_LANGUAGE_META: Dict[str, tuple[str, str]] = {
    "en": ("en-IN", "Full Live audio + native browser speech recognition & synthesis"),
    "hi": ("hi-IN", "Full Live audio + broad browser speech recognition & synthesis"),
    "mr": ("mr-IN", "Full Live audio; browser fallback STT/TTS varies by OS/browser"),
    "ur": ("ur-PK", "Full Live audio + RTL transcript; browser fallback TTS/STT varies by browser"),
    "bn": ("bn-IN", "Full Live audio; browser fallback voice support varies by browser"),
    "gu": ("gu-IN", "Full Live audio; browser fallback voice support varies by browser"),
    "kn": ("kn-IN", "Full Live audio; browser fallback voice support varies by browser"),
    "ml": ("ml-IN", "Full Live audio; browser fallback voice support varies by browser"),
    "or": ("or-IN", "Full Live audio; limited browser fallback voice support"),
    "pa": ("pa-IN", "Full Live audio; browser fallback voice support varies by browser"),
    "ta": ("ta-IN", "Full Live audio; browser fallback voice support varies by browser"),
    "te": ("te-IN", "Full Live audio; browser fallback voice support varies by browser"),
    "as": ("as-IN", "Full Live audio; limited browser fallback voice support"),
}


def build_voice_language_capabilities() -> List[VoiceLanguageCapability]:
    caps: List[VoiceLanguageCapability] = []
    for code in sorted(
        SUPPORTED_LANGUAGES,
        key=lambda c: (0 if c in ("en", "hi", "mr", "ur") else 1, c),
    ):
        bcp47, note = VOICE_LANGUAGE_META.get(
            code, (f"{code}-IN", "Live audio supported; browser fallback support varies")
        )
        caps.append(
            VoiceLanguageCapability(
                code=code,
                name=LANGUAGE_NAMES.get(code, code),
                bcp47=bcp47,
                dir="rtl" if code == "ur" else "ltr",
                live_audio_supported=True,
                browser_speech_note=note,
            )
        )
    return caps


@dataclass
class VoiceSessionRecord:
    token: str
    user_id: uuid.UUID
    report_id: Optional[str]
    conversation_id: Optional[str]
    language: str
    mode: VoiceMode
    expires_at: float
    assistant_mode: VoiceAssistantMode = "report_assistant"


class VoiceSessionManager:
    """In-memory short-lived, single-use session token registry for WebSocket auth."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._sessions: Dict[str, VoiceSessionRecord] = {}

    def create_session(
        self,
        user_id: uuid.UUID,
        report_id: Optional[str],
        conversation_id: Optional[str],
        language: str,
        mode: VoiceMode,
        ttl_seconds: int = 300,
        assistant_mode: VoiceAssistantMode = "report_assistant",
    ) -> VoiceSessionRecord:
        now = time.monotonic()
        token = secrets.token_urlsafe(32)
        record = VoiceSessionRecord(
            token=token,
            user_id=user_id,
            report_id=report_id,
            conversation_id=conversation_id,
            language=language,
            mode=mode,
            expires_at=now + max(30, ttl_seconds),
            assistant_mode=assistant_mode,
        )
        with self._lock:
            self._prune_expired_locked(now)
            self._sessions[token] = record
        return record

    def consume_session(self, token: str) -> Optional[VoiceSessionRecord]:
        if not token:
            return None
        now = time.monotonic()
        with self._lock:
            self._prune_expired_locked(now)
            record = self._sessions.pop(token, None)
            if not record or record.expires_at < now:
                return None
            return record

    def _prune_expired_locked(self, now: float) -> None:
        expired = [tok for tok, rec in self._sessions.items() if rec.expires_at < now]
        for tok in expired:
            self._sessions.pop(tok, None)


voice_session_manager = VoiceSessionManager()


def classify_live_upstream_error(exc: Exception) -> tuple[str, str]:
    """Return (error_code, sanitized_user_message) without exposing secrets or patient data."""
    msg = str(exc)
    lowered = msg.lower()
    if "401" in lowered or "403" in lowered or "unauthenticated" in lowered or "permission" in lowered:
        return (
            "AUTH_ERROR",
            "Gemini Live authentication failed. Please verify GEMINI_API_KEY permissions.",
        )
    if "404" in lowered or "not found" in lowered:
        return (
            "MODEL_UNAVAILABLE",
            "Configured Gemini Live model is unavailable (404). Switching to voice fallback.",
        )
    if "429" in lowered or "quota" in lowered or "resource_exhausted" in lowered:
        return (
            "QUOTA_EXCEEDED",
            "Gemini Live quota or rate limit exceeded (429). Please wait or use voice fallback.",
        )
    if any(code in lowered for code in ("500", "502", "503", "504", "unavailable")):
        return (
            "PROVIDER_ERROR",
            "Gemini Live provider is temporarily unavailable. Switching to voice fallback.",
        )
    return (
        "CONNECTION_ERROR",
        "Unable to maintain Gemini Live audio stream. You can reconnect or use voice fallback.",
    )


def default_live_upstream_connector(settings: Settings) -> Any:
    """Return an async context manager connected to Google's Gemini Live WebSocket."""
    return websockets.connect(
        GEMINI_LIVE_WS_URL,
        additional_headers={"x-goog-api-key": settings.gemini_api_key.strip()},
        open_timeout=15,
        max_size=4 * 1024 * 1024,
    )


LiveUpstreamConnector = Callable[[Settings], Any]


async def _safe_send_json(ws: WebSocket, payload: Dict[str, Any]) -> None:
    with contextlib.suppress(Exception):
        await ws.send_text(json.dumps(payload))


def _extract_referenced_tests(
    text: str, test_names: List[str]
) -> List[str]:
    lowered = text.lower()
    matched: List[str] = []
    for name in test_names:
        if name and name.lower() in lowered and name not in matched:
            matched.append(name)
    return matched


async def bridge_gemini_live_session(
    client_ws: WebSocket,
    session: VoiceSessionRecord,
    db_factory: Callable[[], ContextManager[Session]],
    settings: Settings,
    connector: Optional[LiveUpstreamConnector] = None,
) -> None:
    """Bridge bidirectional audio & transcript frames between browser WS and Gemini Live."""
    if not settings.is_gemini_live_configured:
        await _safe_send_json(
            client_ws,
            {
                "type": "error",
                "code": "NOT_CONFIGURED",
                "message": "Gemini Live API key or model is not configured on the server.",
                "fallback_recommended": True,
            },
        )
        return

    evidence_items: List[HealthHistoryEvidenceRef] = []
    with db_factory() as db:
        if session.assistant_mode == "health_companion":
            conv, _rep, _meas, history = resolve_authorized_chat_context(
                db=db,
                user_id=session.user_id,
                conversation_id=session.conversation_id,
                report_id=None,
            )
            active_conv_id = str(conv.id) if conv else None
            active_report_id = None
            history_ctx = build_health_history_context(db, session.user_id)
            test_names = history_ctx.all_test_names
            evidence_items = history_ctx.evidence_items
            system_instruction, resolved_sources = build_health_companion_voice_instruction(
                language=session.language,
                compact_history_context=history_ctx.compact_prompt_context,
                kb_terms=history_ctx.all_terms_for_kb,
                history=history,
            )
        else:
            conv, report, measurements, history = resolve_authorized_chat_context(
                db=db,
                user_id=session.user_id,
                conversation_id=session.conversation_id,
                report_id=session.report_id,
            )
            active_conv_id = str(conv.id) if conv else None
            active_report_id = str(report.id) if report else None
            test_names = [m.test_name for m in measurements]
            system_instruction, resolved_sources = build_voice_system_instruction(
                language=session.language,
                report=report,
                measurements=measurements,
                history=history,
            )

    active_language = session.language
    sources_payload = [s.model_dump() for s in resolved_sources]
    live_model = _normalize_gemini_model(settings.gemini_live_model)
    connect_fn = connector or default_live_upstream_connector

    try:
        async with connect_fn(settings) as upstream_ws:
            setup_payload = {
                "setup": {
                    "model": f"models/{live_model}",
                    "generationConfig": {
                        "responseModalities": ["AUDIO"],
                        "speechConfig": {
                            "voiceConfig": {
                                "prebuiltVoiceConfig": {
                                    "voiceName": settings.gemini_live_voice or "Aoede"
                                }
                            }
                        },
                    },
                    "inputAudioTranscription": {},
                    "outputAudioTranscription": {},
                    "systemInstruction": {"parts": [{"text": system_instruction}]},
                }
            }
            await upstream_ws.send(json.dumps(setup_payload))

            state: Dict[str, Any] = {
                "input_buf": "",
                "output_buf": "",
                "audio_suppressed": False,
                "emergency_triggered": False,
                "ready_sent": False,
            }

            async def forward_client_to_upstream() -> None:
                nonlocal active_language
                while True:
                    raw = await client_ws.receive_text()
                    msg = json.loads(raw)
                    msg_type = msg.get("type")

                    if msg_type == "audio_chunk":
                        b64_data = msg.get("data") or ""
                        if not b64_data:
                            continue
                        mime_type = msg.get("mime_type") or "audio/pcm;rate=16000"
                        await upstream_ws.send(
                            json.dumps(
                                {
                                    "realtimeInput": {
                                        "audio": {
                                            "mimeType": mime_type,
                                            "data": b64_data,
                                        }
                                    }
                                }
                            )
                        )
                    elif msg_type == "text_turn":
                        text = str(msg.get("text") or "").strip()
                        if not text:
                            continue
                        state["audio_suppressed"] = False
                        state["input_buf"] = text
                        if detect_emergency_intent(text):
                            state["emergency_triggered"] = True
                        await upstream_ws.send(
                            json.dumps(
                                {
                                    "clientContent": {
                                        "turns": [
                                            {"role": "user", "parts": [{"text": text}]}
                                        ],
                                        "turnComplete": True,
                                    }
                                }
                            )
                        )
                    elif msg_type == "interrupt":
                        state["audio_suppressed"] = True
                        await _safe_send_json(client_ws, {"type": "interrupted"})
                    elif msg_type == "set_language":
                        new_lang = str(msg.get("language") or "").strip()
                        if new_lang in SUPPORTED_LANGUAGES and new_lang != active_language:
                            active_language = new_lang
                            lang_label = LANGUAGE_NAMES.get(new_lang, new_lang)
                            await upstream_ws.send(
                                json.dumps(
                                    {
                                        "clientContent": {
                                            "turns": [
                                                {
                                                    "role": "user",
                                                    "parts": [
                                                        {
                                                            "text": (
                                                                f"Please switch your spoken and written responses "
                                                                f"to {lang_label} ({new_lang}) from now on."
                                                            )
                                                        }
                                                    ],
                                                }
                                            ],
                                            "turnComplete": False,
                                        }
                                    }
                                )
                            )
                            await _safe_send_json(
                                client_ws,
                                {"type": "language_updated", "language": active_language},
                            )
                    elif msg_type == "end_session":
                        break

            async def forward_upstream_to_client() -> None:
                nonlocal active_conv_id
                while True:
                    raw = await upstream_ws.recv()
                    if isinstance(raw, bytes):
                        raw = raw.decode("utf-8", errors="replace")
                    msg = json.loads(raw)

                    if "error" in msg:
                        err_obj = msg["error"] or {}
                        err_code_num = str(err_obj.get("code", ""))
                        err_status = str(err_obj.get("status", ""))
                        code, clean_msg = classify_live_upstream_error(
                            RuntimeError(f"{err_code_num} {err_status}")
                        )
                        await _safe_send_json(
                            client_ws,
                            {
                                "type": "error",
                                "code": code,
                                "message": clean_msg,
                                "fallback_recommended": True,
                            },
                        )
                        break

                    if "setupComplete" in msg and not state["ready_sent"]:
                        state["ready_sent"] = True
                        await _safe_send_json(
                            client_ws,
                            {
                                "type": "ready",
                                "mode": "gemini_live",
                                "assistant_mode": session.assistant_mode,
                                "model": live_model,
                                "language": active_language,
                                "conversation_id": active_conv_id,
                            },
                        )
                        continue

                    sc = msg.get("serverContent")
                    if not sc:
                        continue

                    if sc.get("interrupted"):
                        state["audio_suppressed"] = True
                        state["output_buf"] = ""
                        await _safe_send_json(client_ws, {"type": "interrupted"})
                        continue

                    in_tr = sc.get("inputTranscription")
                    if in_tr and in_tr.get("text"):
                        delta = in_tr["text"]
                        state["audio_suppressed"] = False
                        state["input_buf"] = (state["input_buf"] + delta).strip()
                        if detect_emergency_intent(state["input_buf"]):
                            state["emergency_triggered"] = True
                        await _safe_send_json(
                            client_ws,
                            {
                                "type": "input_transcript",
                                "text": delta,
                                "full_text": state["input_buf"],
                            },
                        )

                    out_tr = sc.get("outputTranscription")
                    if out_tr and out_tr.get("text"):
                        state["audio_suppressed"] = False
                        delta = out_tr["text"]
                        state["output_buf"] = state["output_buf"] + delta
                        await _safe_send_json(
                            client_ws,
                            {
                                "type": "output_transcript",
                                "text": delta,
                                "full_text": state["output_buf"].strip(),
                            },
                        )

                    mt = sc.get("modelTurn")
                    if mt and not state["audio_suppressed"]:
                        for part in mt.get("parts") or []:
                            inline = part.get("inlineData")
                            if inline and inline.get("data"):
                                await _safe_send_json(
                                    client_ws,
                                    {
                                        "type": "audio_chunk",
                                        "data": inline["data"],
                                        "mime_type": inline.get("mimeType") or "audio/pcm;rate=24000",
                                    },
                                )

                    if sc.get("turnComplete"):
                        in_text = state["input_buf"].strip()
                        out_text = state["output_buf"].strip()
                        emergency = state["emergency_triggered"] or detect_emergency_intent(in_text)
                        turn_evidence: List[Dict[str, Any]] = []

                        if in_text or out_text:
                            user_final = in_text or "(Voice query)"
                            assistant_final = out_text or "(Spoken audio response)"
                            referenced = _extract_referenced_tests(
                                f"{user_final} {assistant_final}", test_names
                            )
                            if session.assistant_mode == "health_companion":
                                matched_ev = match_evidence_for_turn(
                                    user_final, assistant_final, evidence_items
                                )
                                turn_evidence = [e.model_dump() for e in matched_ev]
                            with db_factory() as db:
                                conv_obj, report_obj, _, _ = resolve_authorized_chat_context(
                                    db=db,
                                    user_id=session.user_id,
                                    conversation_id=active_conv_id,
                                    report_id=active_report_id,
                                )
                                saved_conv, _, _ = persist_chat_turn(
                                    db=db,
                                    user_id=session.user_id,
                                    conv=conv_obj,
                                    report=report_obj,
                                    language=active_language,
                                    user_text=user_final,
                                    assistant_text=assistant_final,
                                    emergency_triggered=emergency,
                                    referenced_tests=referenced,
                                    sources=sources_payload,
                                    evidence_references=turn_evidence,
                                )
                                active_conv_id = str(saved_conv.id)

                        await _safe_send_json(
                            client_ws,
                            {
                                "type": "turn_complete",
                                "conversation_id": active_conv_id,
                                "assistant_mode": session.assistant_mode,
                                "input_transcript": in_text,
                                "output_transcript": out_text,
                                "emergency_triggered": emergency,
                                "sources": sources_payload,
                                "evidence_references": turn_evidence,
                            },
                        )
                        state["input_buf"] = ""
                        state["output_buf"] = ""
                        state["audio_suppressed"] = False
                        state["emergency_triggered"] = False

            client_task = asyncio.create_task(forward_client_to_upstream())
            upstream_task = asyncio.create_task(forward_upstream_to_client())
            try:
                done, pending = await asyncio.wait(
                    [client_task, upstream_task],
                    return_when=asyncio.FIRST_COMPLETED,
                )
                for task in pending:
                    task.cancel()
                    with contextlib.suppress(asyncio.CancelledError, Exception):
                        await task
                for task in done:
                    exc = task.exception()
                    if exc and not isinstance(
                        exc,
                        (
                            WebSocketDisconnect,
                            asyncio.CancelledError,
                            websockets.exceptions.ConnectionClosedOK,
                        ),
                    ):
                        code, clean_msg = classify_live_upstream_error(exc)
                        await _safe_send_json(
                            client_ws,
                            {
                                "type": "error",
                                "code": code,
                                "message": clean_msg,
                                "fallback_recommended": True,
                            },
                        )
            finally:
                for task in (client_task, upstream_task):
                    if not task.done():
                        task.cancel()
                        with contextlib.suppress(asyncio.CancelledError, Exception):
                            await task

    except WebSocketDisconnect:
        return
    except Exception as exc:
        code, clean_msg = classify_live_upstream_error(exc)
        await _safe_send_json(
            client_ws,
            {
                "type": "error",
                "code": code,
                "message": clean_msg,
                "fallback_recommended": True,
            },
        )
