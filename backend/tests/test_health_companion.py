import asyncio
import json

from app.api.routes.voice import get_live_upstream_connector
from app.core.config import get_settings
from tests.conftest import make_synthetic_report_pdf
from tests.test_auth import register_and_get_headers


def _enable_live_settings(app, base_settings):
    live_settings = base_settings.model_copy(
        update={
            "llm_provider": "gemini",
            "gemini_api_key": "AIzaCompanionTestKey123",
            "gemini_live_model": "gemini-3.1-flash-live-preview",
        }
    )
    app.dependency_overrides[get_settings] = lambda: live_settings
    return live_settings


def test_health_companion_empty_and_single_report_states(test_env):
    client = test_env["client"]
    app = test_env["app"]
    _enable_live_settings(app, test_env["settings"])

    # Unauthenticated rejected
    assert client.get("/api/voice/health-history/context").status_code == 401

    headers, _ = register_and_get_headers(client, email="hc_empty@example.com")

    # Empty medical history
    ctx0 = client.get("/api/voice/health-history/context", headers=headers)
    assert ctx0.status_code == 200
    d0 = ctx0.json()
    assert d0["total_reports"] == 0
    assert d0["comparable_trends_count"] == 0
    assert d0["insufficient_data_state"] == "no_reports"

    sess0 = client.post(
        "/api/voice/sessions",
        headers=headers,
        json={"language": "en", "assistant_mode": "health_companion"},
    )
    assert sess0.status_code == 200
    assert sess0.json()["assistant_mode"] == "health_companion"
    assert sess0.json()["history_reports_count"] == 0

    # Single-report history
    pdf1 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-08-01",
            "Hemoglobin   10.5   g/dL   12.0 - 15.5",
        ]
    )
    rep1 = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("single.pdf", pdf1, "application/pdf")},
        data={"title": "Single August CBC"},
    ).json()

    ctx1 = client.get("/api/voice/health-history/context", headers=headers)
    assert ctx1.status_code == 200
    d1 = ctx1.json()
    assert d1["total_reports"] == 1
    assert d1["insufficient_data_state"] == "single_report"
    assert d1["latest_report_id"] == rep1["id"]
    assert d1["comparable_trends_count"] == 0


def test_health_companion_cross_report_context_isolation_and_safety(test_env):
    client = test_env["client"]
    app = test_env["app"]
    fake_llm = test_env["fake_llm"]
    _enable_live_settings(app, test_env["settings"])

    headers_a, _ = register_and_get_headers(client, email="hc_user_a@example.com")
    headers_b, _ = register_and_get_headers(client, email="hc_user_b@example.com")

    # User A uploads:
    # 1) Verified July CBC
    # 2) Verified Sep CBC with Vitamin D in ng/mL
    # 3) Undated report with UNVERIFIED Hemoglobin (missing ref range -> is_uncertain=True) + incompatible Vitamin D (%)
    pdf_a1 = make_synthetic_report_pdf(
        [
            "COMPLETE BLOOD COUNT",
            "Report Date: 2026-07-01",
            "Hemoglobin   10.0   g/dL   12.0 - 15.5",
            "Vitamin D   22   ng/mL   30 - 100",
        ]
    )
    pdf_a2 = make_synthetic_report_pdf(
        [
            "COMPLETE BLOOD COUNT",
            "Report Date: 2026-09-01",
            "Hemoglobin   11.5   g/dL   12.0 - 15.5",
            "Platelet Count   230000   /cumm   150000 - 450000",
        ]
    )
    pdf_a3_undated_unverified = make_synthetic_report_pdf(
        [
            "FOLLOWUP LAB",
            "Hemoglobin   19.9   g/dL",  # Unverified (missing ref range -> excluded from confident conclusions)
            "Vitamin D   80   %   30 - 100",  # Incompatible unit vs ng/mL
        ]
    )

    r_a1 = client.post("/api/reports/upload", headers=headers_a, files={"file": ("a1.pdf", pdf_a1, "application/pdf")}, data={"title": "July Lab A"}).json()
    r_a2 = client.post("/api/reports/upload", headers=headers_a, files={"file": ("a2.pdf", pdf_a2, "application/pdf")}, data={"title": "Sep Lab A"}).json()
    r_a3 = client.post("/api/reports/upload", headers=headers_a, files={"file": ("a3.pdf", pdf_a3_undated_unverified, "application/pdf")}, data={"title": "Undated Lab A"}).json()

    # User B uploads their own completely separate report
    pdf_b1 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-10-01",
            "Fasting Blood Sugar   94   mg/dL   70 - 100",
        ]
    )
    r_b1 = client.post("/api/reports/upload", headers=headers_b, files={"file": ("b1.pdf", pdf_b1, "application/pdf")}, data={"title": "User B Sugar"}).json()

    # Check User A's context summary
    ctx_a = client.get("/api/voice/health-history/context", headers=headers_a).json()
    assert ctx_a["total_reports"] == 3
    assert ctx_a["reports_with_dates"] == 2
    assert ctx_a["reports_missing_dates"] == 1
    assert ctx_a["comparable_trends_count"] == 1  # Verified Hemoglobin trend across July & Sep
    assert ctx_a["unverified_observations_count"] >= 1

    # Check User B's context summary — completely isolated from User A
    ctx_b = client.get("/api/voice/health-history/context", headers=headers_b).json()
    assert ctx_b["total_reports"] == 1
    assert ctx_b["latest_report_id"] == r_b1["id"]
    assert "Hemoglobin" not in ctx_b["top_biomarkers"]

    # Fallback chat in Health Companion mode for User A returns grounded reply & evidence references
    chat_a = client.post(
        "/api/chat/message",
        headers=headers_a,
        json={
            "message": "What has changed in my hemoglobin across my historical blood tests?",
            "language": "mr",
            "assistant_mode": "health_companion",
        },
    )
    assert chat_a.status_code == 200
    body_a = chat_a.json()
    ev_refs = body_a["assistant_message"]["evidence_references"]
    assert len(ev_refs) >= 2
    ev_report_ids = {e["report_id"] for e in ev_refs}
    assert r_a1["id"] in ev_report_ids
    assert r_a2["id"] in ev_report_ids
    assert r_b1["id"] not in ev_report_ids

    # Verify User A's LLM prompt included verified 10.0 and 11.5, noted missing date & incompatible unit,
    # and NEVER included unverified 19.9 in VERIFIED BIOMARKER OBSERVATIONS!
    last_prompt = fake_llm.calls[-1]["user"]
    assert "10.0" in last_prompt
    assert "11.5" in last_prompt
    assert "19.9" not in last_prompt
    assert "INCOMPATIBLE UNITS" in last_prompt or "MISSING DATES" in last_prompt

    # User B cannot hijack User A's conversation_id in Health Companion mode
    hijack = client.post(
        "/api/voice/sessions",
        headers=headers_b,
        json={
            "language": "en",
            "assistant_mode": "health_companion",
            "conversation_id": body_a["conversation_id"],
        },
    )
    assert hijack.status_code == 404
    assert r_a3["id"] not in json.dumps(ctx_b)


def test_health_companion_gemini_live_session_and_report_assistant_regression(test_env):
    client = test_env["client"]
    app = test_env["app"]
    _enable_live_settings(app, test_env["settings"])

    headers, _ = register_and_get_headers(client, email="hc_live@example.com")

    pdf1 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-06-01",
            "Hemoglobin   10.2   g/dL   12.0 - 15.5",
        ]
    )
    pdf2 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-09-01",
            "Hemoglobin   11.8   g/dL   12.0 - 15.5",
        ]
    )
    r1 = client.post("/api/reports/upload", headers=headers, files={"file": ("h1.pdf", pdf1, "application/pdf")}, data={"title": "June CBC"}).json()
    r2 = client.post("/api/reports/upload", headers=headers, files={"file": ("h2.pdf", pdf2, "application/pdf")}, data={"title": "Sep CBC"}).json()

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
            elif "clientContent" in msg and msg["clientContent"].get("turnComplete"):
                await self.incoming.put(
                    json.dumps(
                        {
                            "serverContent": {
                                "inputTranscription": {"text": "Compare my latest report with earlier reports"},
                                "outputTranscription": {
                                    "text": "Your Hemoglobin moved numerically from 10.2 g/dL in June CBC to 11.8 g/dL in Sep CBC."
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
                await self.incoming.put(json.dumps({"serverContent": {"turnComplete": True}}))

        async def recv(self):
            return await self.incoming.get()

    app.dependency_overrides[get_live_upstream_connector] = lambda: (lambda _s: FakeUpstreamWS())

    # 1. Health Companion Gemini Live session
    sess_hc = client.post(
        "/api/voice/sessions",
        headers=headers,
        json={"language": "ur", "assistant_mode": "health_companion", "report_id": r1["id"]},
    ).json()
    assert sess_hc["assistant_mode"] == "health_companion"
    assert sess_hc["report_id"] is None  # Health Companion never binds to single report
    assert sess_hc["history_reports_count"] == 2
    assert sess_hc["history_verified_trends_count"] == 1

    with client.websocket_connect(f"/api/voice/live?session_token={sess_hc['session_token']}") as ws:
        ready = json.loads(ws.receive_text())
        assert ready["type"] == "ready"
        assert ready["assistant_mode"] == "health_companion"

        ws.send_text(json.dumps({"type": "text_turn", "text": "Compare my latest report with earlier reports"}))
        turn_done = None
        for _ in range(6):
            frame = json.loads(ws.receive_text())
            if frame["type"] == "turn_complete":
                turn_done = frame
                break
        assert turn_done is not None
        assert turn_done["assistant_mode"] == "health_companion"
        ev_refs = turn_done["evidence_references"]
        assert len(ev_refs) == 2
        assert {e["report_id"] for e in ev_refs} == {r1["id"], r2["id"]}
        assert all(e["original_unit"] == "g/dL" for e in ev_refs)
        assert all(e["reference_range"] == "12.0 - 15.5" for e in ev_refs)
        ws.send_text(json.dumps({"type": "end_session"}))

    setups = [m["setup"] for m in upstream_sent if "setup" in m]
    assert len(setups) == 1
    hc_sys_prompt = setups[0]["systemInstruction"]["parts"][0]["text"]
    assert "Personal Health Companion" in hc_sys_prompt
    assert "June CBC" in hc_sys_prompt
    assert "Sep CBC" in hc_sys_prompt
    assert "10.2" in hc_sys_prompt and "11.8" in hc_sys_prompt

    # 2. Report Assistant regression: binds strictly to selected report only
    sess_ra = client.post(
        "/api/voice/sessions",
        headers=headers,
        json={"language": "en", "assistant_mode": "report_assistant", "report_id": r1["id"]},
    ).json()
    assert sess_ra["assistant_mode"] == "report_assistant"
    assert sess_ra["report_id"] == r1["id"]

    with client.websocket_connect(f"/api/voice/live?session_token={sess_ra['session_token']}") as ws:
        ready = json.loads(ws.receive_text())
        assert ready["assistant_mode"] == "report_assistant"
        ws.send_text(json.dumps({"type": "end_session"}))

    setups = [m["setup"] for m in upstream_sent if "setup" in m]
    assert len(setups) == 2
    ra_sys_prompt = setups[1]["systemInstruction"]["parts"][0]["text"]
    assert "SELECTED REPORT: June CBC" in ra_sys_prompt
    assert "Sep CBC" not in ra_sys_prompt


def test_saved_conversation_evidence_persistence_reload_and_legacy_compatibility(test_env):
    client = test_env["client"]
    app = test_env["app"]
    _enable_live_settings(app, test_env["settings"])

    headers_a, _ = register_and_get_headers(client, email="persist_a@example.com")
    headers_b, _ = register_and_get_headers(client, email="persist_b@example.com")

    pdf1 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-06-10",
            "Hemoglobin   10.1   g/dL   12.0 - 15.5",
        ]
    )
    pdf2 = make_synthetic_report_pdf(
        [
            "Report Date: 2026-09-10",
            "Hemoglobin   11.9   g/dL   12.0 - 15.5",
        ]
    )
    r1 = client.post("/api/reports/upload", headers=headers_a, files={"file": ("p1.pdf", pdf1, "application/pdf")}, data={"title": "June Blood Panel"}).json()
    r2 = client.post("/api/reports/upload", headers=headers_a, files={"file": ("p2.pdf", pdf2, "application/pdf")}, data={"title": "September Blood Panel"}).json()

    # 1. Save a Health Companion text/fallback chat turn
    chat_res = client.post(
        "/api/chat/message",
        headers=headers_a,
        json={
            "message": "What changed in my hemoglobin?",
            "language": "en",
            "assistant_mode": "health_companion",
        },
    )
    assert chat_res.status_code == 200
    chat_conv_id = chat_res.json()["conversation_id"]

    # Reload via GET /api/chat/conversations/{id}
    reloaded = client.get(f"/api/chat/conversations/{chat_conv_id}", headers=headers_a)
    assert reloaded.status_code == 200
    reloaded_msgs = reloaded.json()["messages"]
    assert len(reloaded_msgs) == 2
    assert reloaded_msgs[0]["evidence_references"] == []
    reloaded_ev = reloaded_msgs[1]["evidence_references"]
    assert len(reloaded_ev) == 2
    assert {e["report_id"] for e in reloaded_ev} == {r1["id"], r2["id"]}
    assert {e["report_title"] for e in reloaded_ev} == {"June Blood Panel", "September Blood Panel"}
    assert {e["original_value"] for e in reloaded_ev} == {"10.1", "11.9"}
    assert all(e["original_unit"] == "g/dL" for e in reloaded_ev)
    assert all(e["reference_range"] == "12.0 - 15.5" for e in reloaded_ev)
    # Clean sources contain only MedicalSourceRef entries (never internal _kind envelopes)
    assert all("url" in s and "organization" in s for s in reloaded_msgs[1]["sources"])

    # 2. Save a Gemini Live Health Companion turn and verify reload retains evidence
    class FakeUpstreamWS:
        def __init__(self):
            self.incoming = asyncio.Queue()

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def send(self, raw_data: str):
            msg = json.loads(raw_data)
            if "setup" in msg:
                await self.incoming.put(json.dumps({"setupComplete": {}}))
            elif "clientContent" in msg and msg["clientContent"].get("turnComplete"):
                await self.incoming.put(
                    json.dumps(
                        {
                            "serverContent": {
                                "inputTranscription": {"text": "Compare my hemoglobin reports"},
                                "outputTranscription": {
                                    "text": "Hemoglobin rose numerically from 10.1 to 11.9 g/dL."
                                },
                            }
                        }
                    )
                )
                await self.incoming.put(json.dumps({"serverContent": {"turnComplete": True}}))

        async def recv(self):
            return await self.incoming.get()

    app.dependency_overrides[get_live_upstream_connector] = lambda: (lambda _s: FakeUpstreamWS())
    sess = client.post(
        "/api/voice/sessions",
        headers=headers_a,
        json={"language": "en", "assistant_mode": "health_companion"},
    ).json()

    live_conv_id = None
    with client.websocket_connect(f"/api/voice/live?session_token={sess['session_token']}") as ws:
        assert json.loads(ws.receive_text())["type"] == "ready"
        ws.send_text(json.dumps({"type": "text_turn", "text": "Compare my hemoglobin reports"}))
        for _ in range(6):
            frame = json.loads(ws.receive_text())
            if frame["type"] == "turn_complete":
                live_conv_id = frame["conversation_id"]
                break
        ws.send_text(json.dumps({"type": "end_session"}))

    assert live_conv_id is not None
    reloaded_live = client.get(f"/api/chat/conversations/{live_conv_id}", headers=headers_a)
    assert reloaded_live.status_code == 200
    live_ev = reloaded_live.json()["messages"][1]["evidence_references"]
    assert {e["report_id"] for e in live_ev} == {r1["id"], r2["id"]}

    # 3. Ownership isolation: User B cannot fetch User A's conversation
    assert client.get(f"/api/chat/conversations/{chat_conv_id}", headers=headers_b).status_code == 404

    # 4. If report r1 is deleted by User A, reloaded evidence filters out r1 cleanly
    del_resp = client.delete(f"/api/reports/{r1['id']}", headers=headers_a)
    assert del_resp.status_code == 200
    reloaded_after_del = client.get(f"/api/chat/conversations/{chat_conv_id}", headers=headers_a).json()
    ev_after_del = reloaded_after_del["messages"][1]["evidence_references"]
    assert [e["report_id"] for e in ev_after_del] == [r2["id"]]

    # 5. Legacy Report Assistant conversation without evidence references continues working
    legacy_chat = client.post(
        "/api/chat/message",
        headers=headers_a,
        json={
            "message": "What does hemoglobin mean?",
            "language": "en",
            "report_id": r2["id"],
            "assistant_mode": "report_assistant",
        },
    )
    assert legacy_chat.status_code == 200
    legacy_conv_id = legacy_chat.json()["conversation_id"]
    legacy_reloaded = client.get(f"/api/chat/conversations/{legacy_conv_id}", headers=headers_a).json()
    assert legacy_reloaded["messages"][1]["evidence_references"] == []
    assert len(legacy_reloaded["messages"][1]["sources"]) >= 1
