from app.api.deps import get_llm_client
from app.services.ai_engine import ConfiguredLLMClient
from tests.conftest import make_synthetic_report_pdf
from tests.test_auth import register_and_get_headers


def test_missing_llm_api_key_returns_configuration_error(test_env):
    client = test_env["client"]
    app = test_env["app"]
    settings = test_env["settings"]

    headers, _ = register_and_get_headers(client, email="nokey@example.com")
    pdf_bytes = make_synthetic_report_pdf()
    rep = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc.pdf", pdf_bytes, "application/pdf")},
    ).json()

    # Restore real ConfiguredLLMClient with empty API keys
    app.dependency_overrides[get_llm_client] = lambda: ConfiguredLLMClient(settings)
    resp = client.post(
        f"/api/reports/{rep['id']}/explain",
        headers=headers,
        json={"language": "mr"},
    )
    assert resp.status_code == 503
    assert "not configured" in resp.json()["detail"].lower()


def test_multilingual_explanations_explain_anything_and_language_switch(test_env):
    client = test_env["client"]
    fake_llm = test_env["fake_llm"]
    headers, _ = register_and_get_headers(client, email="polyglot@example.com", lang="mr")

    pdf_bytes = make_synthetic_report_pdf()
    rep = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc.pdf", pdf_bytes, "application/pdf")},
    ).json()
    report_id = rep["id"]
    hb_id = next(m["id"] for m in rep["measurements"] if m["canonical_name"] == "hemoglobin")

    # Test explanation across key Indian languages without re-uploading
    for lang in ["mr", "hi", "bn", "ta", "te", "gu", "ur"]:
        exp_resp = client.post(
            f"/api/reports/{report_id}/explain",
            headers=headers,
            json={"language": lang},
        )
        assert exp_resp.status_code == 200, exp_resp.text
        assert exp_resp.json()["language"] == lang
        assert len(exp_resp.json()["sources"]) >= 1

    # Verify prompts instructed the AI to preserve original values and respond in target language
    assert any("Marathi" in c["system"] for c in fake_llm.calls)
    assert any("Urdu" in c["system"] for c in fake_llm.calls)

    # Test Explain Anything on Hemoglobin
    term_resp = client.post(
        f"/api/reports/{report_id}/explain-term",
        headers=headers,
        json={"term": "Hemoglobin", "measurement_id": hb_id, "language": "mr"},
    )
    assert term_resp.status_code == 200
    term_data = term_resp.json()
    assert term_data["what_it_means"]
    assert term_data["body_role"]
    assert term_data["why_measured"]
    assert term_data["what_report_says"]
    assert term_data["range_relationship"]
    assert len(term_data["doctor_clarifications"]) >= 1


def test_chat_grounding_mixed_language_and_emergency_safety(test_env):
    client = test_env["client"]
    headers, _ = register_and_get_headers(client, email="chat@example.com")

    pdf_bytes = make_synthetic_report_pdf()
    rep = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("cbc.pdf", pdf_bytes, "application/pdf")},
    ).json()

    # Mixed-language question grounded in report
    q1 = client.post(
        "/api/chat/message",
        headers=headers,
        json={
            "report_id": rep["id"],
            "language": "hi",
            "message": "Mera hemoglobin 10 kyun hai aur iska matlab kya hai?",
        },
    )
    assert q1.status_code == 200
    conv_id = q1.json()["conversation_id"]
    assert q1.json()["assistant_message"]["emergency_triggered"] is False

    # Emergency symptom triggers urgent care safety banner
    q2 = client.post(
        "/api/chat/message",
        headers=headers,
        json={
            "conversation_id": conv_id,
            "report_id": rep["id"],
            "language": "en",
            "message": "I am having severe chest pain and difficulty breathing right now.",
        },
    )
    assert q2.status_code == 200
    assert q2.json()["assistant_message"]["emergency_triggered"] is True
    assert "112" in q2.json()["assistant_message"]["content"]
