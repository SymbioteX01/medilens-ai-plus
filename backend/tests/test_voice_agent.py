import asyncio
import json

import pytest
from starlette.websockets import WebSocketDisconnect

from app.api.routes.voice import get_live_upstream_connector
from app.core.config import Settings
from app.services.voice_service import (
    GEMINI_LIVE_WS_URL,
    classify_live_upstream_error,
    voice_session_manager,
)
from tests.conftest import make_synthetic_report_pdf
from tests.test_auth import register_and_get_headers


def test_voice_capabilities_and_auth_isolation(test_env):
    client = test_env["client"]
    app = test_env["app"]
    base_settings = test_env["settings"]

    # Unauthenticated access rejected
    assert client.get("/api/voice/capabilities").status_code == 401
    assert client.post("/api/voice/sessions", json={"language": "en"}).status_code == 401

    headers_a, _ = register_and_get_headers(client, email="voice_a@example.com")
    headers_b, _ = register_and_get_headers(client, email="voice_b@example.com")

    pdf_bytes = make_synthetic_report_pdf()
    rep_a = client.post(
        "/api/reports/upload",
        headers=headers_a,
        files={"file": ("cbc.pdf", pdf_bytes, "application/pdf")},
    ).json()

    # Configure Gemini key in test settings
    live_settings = base_settings.model_copy(
        update={
            "llm_provider": "gemini",
            "gemini_api_key": "AIzaUnitTestOnlyKey123",
            "gemini_live_model": "gemini-3.1-flash-live-preview",
        }
    )
    from app.core.config import get_settings

    app.dependency_overrides[get_settings] = lambda: live_settings

    caps = client.get("/api/voice/capabilities", headers=headers_a)
    assert caps.status_code == 200
    caps_data = caps.json()
    assert caps_data["live_available"] is True
    assert caps_data["live_model"] == "gemini-3.1-flash-live-preview"
    assert caps_data["audio_persisted"] is False
    assert len(caps_data["languages"]) == 13

    # User B cannot open a voice session against User A's report
    forbidden_resp = client.post(
        "/api/voice/sessions",
        headers=headers_b,
        json={"report_id": rep_a["id"], "language": "en"},
    )
    assert forbidden_resp.status_code == 404

    # Invalid language rejected
    bad_lang = client.post(
        "/api/voice/sessions",
        headers=headers_a,
        json={"language": "xx"},
    )
    assert bad_lang.status_code == 422

    # User A creates valid Live session bound to their report
    sess_resp = client.post(
        "/api/voice/sessions",
        headers=headers_a,
        json={"report_id": rep_a["id"], "language": "mr"},
    )
    assert sess_resp.status_code == 200
    sess = sess_resp.json()
    assert sess["mode"] == "gemini_live"
    assert sess["report_id"] == rep_a["id"]
    assert sess["language"] == "mr"
    assert "AIzaUnitTestOnlyKey123" not in json.dumps(sess)

    # Consume token so we don't leave test state
    assert voice_session_manager.consume_session(sess["session_token"]) is not None
    # Single-use token cannot be reused
    assert voice_session_manager.consume_session(sess["session_token"]) is None


def test_voice_session_missing_key_returns_503(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="voice_nokey@example.com")

    resp = client.post(
        "/api/voice/sessions",
        headers=headers,
        json={"language": "en"},
    )
    assert resp.status_code == 503


def test_voice_live_websocket_rejects_invalid_token(test_env):
    client = test_env["client"]
    with pytest.raises(WebSocketDisconnect) as exc_info:
        with client.websocket_connect("/api/voice/live?session_token=invalid-token") as ws:
            ws.receive_text()
    assert exc_info.value.code == 4401


def test_voice_live_bidirectional_bridge_grounding_interrupt_and_persistence(test_env):
    client = test_env["client"]
    app = test_env["app"]
    base_settings = test_env["settings"]

    headers, _ = register_and_get_headers(client, email="voice_live@example.com")
    pdf_bytes = make_synthetic_report_pdf()
    rep = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc.pdf", pdf_bytes, "application/pdf")},
    ).json()

    from app.core.config import get_settings

    live_settings = base_settings.model_copy(
        update={
            "llm_provider": "gemini",
            "gemini_api_key": "AIzaLiveMockKeySecret987",
            "gemini_live_model": "gemini-3.1-flash-live-preview",
        }
    )
    app.dependency_overrides[get_settings] = lambda: live_settings

    upstream_sent = []

    class FakeUpstreamWS:
        def __init__(self):
            self.incoming = asyncio.Queue()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def send(self, raw_data: str):
            msg = json.loads(raw_data)
            upstream_sent.append(msg)
            if "setup" in msg:
                await self.incoming.put(json.dumps({"setupComplete": {}}))
            elif "clientContent" in msg:
                cc = msg["clientContent"]
                if cc.get("turnComplete"):
                    await self.incoming.put(
                        json.dumps(
                            {
                                "serverContent": {
                                    "inputTranscription": {"text": "Explain my hemoglobin"},
                                    "outputTranscription": {
                                        "text": "Your Hemoglobin is 10 g/dL, below 12.0 - 15.5."
                                    },
                                    "modelTurn": {
                                        "parts": [
                                            {
                                                "inlineData": {
                                                    "mimeType": "audio/pcm;rate=24000",
                                                    "data": "AAAA",
                                                }
                                            }
                                        ]
                                    },
                                }
                            }
                        )
                    )
                    await self.incoming.put(
                        json.dumps({"serverContent": {"turnComplete": True}})
                    )

        async def recv(self):
            return await self.incoming.get()

    app.dependency_overrides[get_live_upstream_connector] = lambda: (lambda _s: FakeUpstreamWS())

    sess = client.post(
        "/api/voice/sessions",
        headers=headers,
        json={"report_id": rep["id"], "language": "en"},
    ).json()

    with client.websocket_connect(f"/api/voice/live?session_token={sess['session_token']}") as ws:
        ready = json.loads(ws.receive_text())
        assert ready["type"] == "ready"
        assert ready["mode"] == "gemini_live"
        assert ready["model"] == "gemini-3.1-flash-live-preview"

        # Send audio chunk
        ws.send_text(json.dumps({"type": "audio_chunk", "data": "BBBB", "mime_type": "audio/pcm;rate=16000"}))
        # Send text turn
        ws.send_text(json.dumps({"type": "text_turn", "text": "Explain my hemoglobin"}))

        frames = []
        for _ in range(6):
            frame = json.loads(ws.receive_text())
            frames.append(frame)
            if frame["type"] == "turn_complete":
                break

        frame_types = [f["type"] for f in frames]
        assert "input_transcript" in frame_types
        assert "output_transcript" in frame_types
        assert "audio_chunk" in frame_types
        assert "turn_complete" in frame_types

        turn_done = next(f for f in frames if f["type"] == "turn_complete")
        conv_id = turn_done["conversation_id"]
        assert conv_id

        # Test manual interrupt and language switch
        ws.send_text(json.dumps({"type": "interrupt"}))
        interrupted_frame = json.loads(ws.receive_text())
        assert interrupted_frame["type"] == "interrupted"

        ws.send_text(json.dumps({"type": "set_language", "language": "mr"}))
        lang_frame = json.loads(ws.receive_text())
        assert lang_frame == {"type": "language_updated", "language": "mr"}

        ws.send_text(json.dumps({"type": "end_session"}))

    # Verify setup instruction grounded in report values & safety rules
    setup_payload = upstream_sent[0]["setup"]
    assert setup_payload["model"] == "models/gemini-3.1-flash-live-preview"
    sys_text = setup_payload["systemInstruction"]["parts"][0]["text"]
    assert "Hemoglobin" in sys_text
    assert "12.0 - 15.5" in sys_text
    assert "NEVER diagnose" in sys_text

    # Verify conversation text was persisted (and no audio bytes saved)
    conv_detail = client.get(f"/api/chat/conversations/{conv_id}", headers=headers)
    assert conv_detail.status_code == 200
    msgs = conv_detail.json()["messages"]
    assert len(msgs) == 2
    assert "Hemoglobin" in msgs[1]["content"]


def test_voice_live_upstream_error_classification_never_leaks_secrets():
    assert "?" not in GEMINI_LIVE_WS_URL
    assert "key=" not in GEMINI_LIVE_WS_URL

    fake_secret = "AIzaLiveSecretTokenXYZ"
    for exc, expected_code in [
        (RuntimeError(f"HTTP 401 unauthorized {fake_secret}"), "AUTH_ERROR"),
        (RuntimeError("HTTP 404 model not found"), "MODEL_UNAVAILABLE"),
        (RuntimeError("HTTP 429 resource_exhausted quota"), "QUOTA_EXCEEDED"),
        (RuntimeError("HTTP 503 service unavailable"), "PROVIDER_ERROR"),
    ]:
        code, msg = classify_live_upstream_error(exc)
        assert code == expected_code
        assert fake_secret not in msg
