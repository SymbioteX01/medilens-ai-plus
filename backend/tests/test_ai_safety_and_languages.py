import httpx
import pytest
from fastapi import HTTPException

from app.api.deps import get_llm_client
from app.core.config import Settings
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


def test_default_gemini_model_and_header_auth(monkeypatch):
    default_settings = Settings()
    assert default_settings.gemini_model == "gemini-3.5-flash-lite"

    captured = {}
    fake_secret = "AIzaFakeSecretKeyForUnitTestOnly12345"

    class FakeResponse:
        status_code = 200

        @staticmethod
        def json():
            return {"candidates": [{"content": {"parts": [{"text": "OK"}]}}]}

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["headers"] = headers or {}
            captured["json"] = json
            return FakeResponse()

    monkeypatch.setattr(httpx, "Client", FakeClient)

    client = ConfiguredLLMClient(
        Settings(
            llm_provider="gemini",
            gemini_api_key=fake_secret,
            gemini_model="models/gemini-3.5-flash-lite",
        )
    )
    out = client.generate_text("sys", "user", json_mode=True)
    assert out == "OK"
    assert captured["url"] == (
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
    )
    assert fake_secret not in captured["url"]
    assert captured["headers"].get("x-goog-api-key") == fake_secret
    assert captured["json"]["generationConfig"]["responseMimeType"] == "application/json"


@pytest.mark.parametrize(
    ("upstream_status", "expected_status", "expected_phrase"),
    [
        (404, 502, "404"),
        (401, 502, "authentication failed"),
        (403, 502, "authentication failed"),
        (429, 429, "quota"),
        (500, 502, "server error"),
        (503, 502, "server error"),
    ],
)
def test_gemini_error_status_distinction_and_no_secret_leak(
    monkeypatch, upstream_status, expected_status, expected_phrase
):
    fake_secret = "AIzaDoNotLeakThisSecret999"
    patient_marker = "Patient: Synthetic Test Name Hemoglobin 9.8"

    class FakeErrorResponse:
        status_code = upstream_status

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            return FakeErrorResponse()

    monkeypatch.setattr(httpx, "Client", FakeClient)

    client = ConfiguredLLMClient(
        Settings(
            llm_provider="gemini",
            gemini_api_key=fake_secret,
            gemini_model="gemini-3.5-flash-lite",
        )
    )
    with pytest.raises(HTTPException) as exc_info:
        client.generate_text("system", patient_marker)

    exc = exc_info.value
    assert exc.status_code == expected_status
    detail_lower = str(exc.detail).lower()
    assert expected_phrase in detail_lower
    assert fake_secret not in str(exc.detail)
    assert patient_marker not in str(exc.detail)


def test_gemini_timeout_handled_cleanly(monkeypatch):
    fake_secret = "AIzaTimeoutSecretCheck123"

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, headers=None, json=None):
            raise httpx.ReadTimeout(f"timeout calling {url}?key={fake_secret}")

    monkeypatch.setattr(httpx, "Client", FakeClient)

    client = ConfiguredLLMClient(
        Settings(
            llm_provider="gemini",
            gemini_api_key=fake_secret,
            gemini_model="gemini-3.5-flash-lite",
        )
    )
    with pytest.raises(HTTPException) as exc_info:
        client.generate_text("system", "hello")

    assert exc_info.value.status_code == 504
    assert "timed out" in str(exc_info.value.detail).lower()
    assert fake_secret not in str(exc_info.value.detail)
