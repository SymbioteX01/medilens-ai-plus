import uuid

from fastapi.testclient import TestClient
from sqlalchemy import Uuid, select
from sqlalchemy.dialects import postgresql

from app.core.config import Settings, get_settings
from app.db.models import (
    Conversation,
    ExtractedMeasurement,
    LanguagePreference,
    Message,
    Profile,
    Report,
    ReportExplanation,
    SavedEvidenceReference,
)
from app.main import create_app
from tests.conftest import make_synthetic_report_pdf


def test_all_uuid_columns_compile_to_postgresql_uuid_not_varchar():
    uuid_columns = [
        Profile.id,
        LanguagePreference.user_id,
        Report.id,
        Report.user_id,
        ExtractedMeasurement.id,
        ExtractedMeasurement.report_id,
        ExtractedMeasurement.user_id,
        ReportExplanation.id,
        ReportExplanation.report_id,
        ReportExplanation.user_id,
        Conversation.id,
        Conversation.user_id,
        Conversation.report_id,
        Message.id,
        Message.conversation_id,
        Message.user_id,
        SavedEvidenceReference.id,
        SavedEvidenceReference.user_id,
        SavedEvidenceReference.report_id,
    ]
    pg_dialect = postgresql.dialect()
    for col in uuid_columns:
        assert isinstance(col.type, Uuid), f"{col} must use sqlalchemy.Uuid"
        assert col.type.as_uuid is True
        assert col.type.compile(dialect=pg_dialect) == "UUID"

    uid = uuid.UUID("2e60e123-8bcb-4ce3-9193-e827b678ede0")
    compiled = select(Profile).where(Profile.id == uid).compile(dialect=pg_dialect)
    sql_text = str(compiled)
    assert "VARCHAR" not in sql_text.upper()
    assert "profiles.id = " in sql_text


def test_supabase_uuid_profile_lookup_and_report_ownership_regression(test_env, monkeypatch):
    client = test_env["client"]
    app = test_env["app"]
    base_settings = test_env["settings"]

    sb_settings = base_settings.model_copy(
        update={
            "auth_provider": "supabase",
            "supabase_url": "https://demo.supabase.co",
            "supabase_publishable_key": "sb_publishable_test_key",
        }
    )
    app.dependency_overrides[get_settings] = lambda: sb_settings

    supabase_uid = "2e60e123-8bcb-4ce3-9193-e827b678ede0"
    monkeypatch.setattr(
        "app.services.auth_service.decode_supabase_jwt",
        lambda token, settings: {
            "sub": supabase_uid,
            "email": "supabase.user@example.com",
            "user_metadata": {"full_name": "Meera Joshi", "preferred_language": "mr"},
        },
    )

    headers = {"Authorization": "Bearer fake-supabase-jwt"}
    me = client.get("/api/profile/me", headers=headers)
    assert me.status_code == 200, me.text
    assert me.json()["id"] == supabase_uid
    assert me.json()["email"] == "supabase.user@example.com"
    assert me.json()["preferred_language"] == "mr"

    # Upload report & verify ownership queries with UUID user_id
    pdf_bytes = make_synthetic_report_pdf()
    up = client.post(
        "/api/reports/upload",
        headers=headers,
        files={"file": ("sb_cbc.pdf", pdf_bytes, "application/pdf")},
    )
    assert up.status_code == 200, up.text
    rep_id = up.json()["id"]
    assert uuid.UUID(rep_id)

    listed = client.get("/api/reports", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["id"] == rep_id

    fetched = client.get(f"/api/reports/{rep_id}", headers=headers)
    assert fetched.status_code == 200

    # Malformed UUID path returns 404 cleanly rather than DB DataError 500
    assert client.get("/api/reports/not-a-uuid", headers=headers).status_code == 404
    assert client.get("/api/chat/conversations/not-a-uuid", headers=headers).status_code == 404

    # Malformed UUID in JWT sub returns 401 cleanly
    monkeypatch.setattr(
        "app.services.auth_service.decode_supabase_jwt",
        lambda token, settings: {"sub": "not-a-valid-uuid", "email": "bad@example.com"},
    )
    assert client.get("/api/profile/me", headers=headers).status_code == 401


def test_cors_headers_on_401_and_500_errors_with_exact_origin(monkeypatch):
    prod_origin = "https://arya-hazel-tau.vercel.app"
    cors_settings = Settings(
        app_env="test",
        auth_provider="local",
        cors_origins=prod_origin,
        database_url="sqlite:///:memory:",
    )
    monkeypatch.setattr("app.main.get_settings", lambda: cors_settings)
    app = create_app()

    @app.get("/api/_test_crash")
    def crash_route():
        raise RuntimeError("Simulated database failure")

    with TestClient(app, raise_server_exceptions=False) as client:
        # 401 error response preserves exact origin header (never *)
        r401 = client.get("/api/reports", headers={"Origin": prod_origin})
        assert r401.status_code == 401
        assert r401.headers.get("access-control-allow-origin") == prod_origin
        assert r401.headers.get("access-control-allow-credentials") == "true"

        # 500 error response also preserves exact origin header
        r500 = client.get("/api/_test_crash", headers={"Origin": prod_origin})
        assert r500.status_code == 500
        assert r500.headers.get("access-control-allow-origin") == prod_origin
        assert r500.headers.get("access-control-allow-credentials") == "true"

        # Disallowed origin never receives CORS allow-origin header
        r_bad = client.get("/api/_test_crash", headers={"Origin": "https://evil.example.com"})
        assert r_bad.status_code == 500
        assert "access-control-allow-origin" not in r_bad.headers
