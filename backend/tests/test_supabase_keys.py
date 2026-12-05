import jwt

from app.core.config import Settings
from app.core.security import (
    build_supabase_secret_headers,
    decode_supabase_jwt,
    is_legacy_jwt_key,
)


def test_supabase_key_resolution_supports_modern_and_legacy_env_vars():
    modern = Settings(
        supabase_url="https://demo.supabase.co",
        supabase_publishable_key="sb_publishable_demo_123",
        supabase_secret_key="sb_secret_demo_456",
    )
    assert modern.is_supabase_configured is True
    assert modern.effective_supabase_public_key == "sb_publishable_demo_123"
    assert modern.effective_supabase_secret_key == "sb_secret_demo_456"

    legacy = Settings(
        supabase_url="https://demo.supabase.co",
        supabase_anon_key="eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.sig",
        supabase_service_role_key="eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig",
    )
    assert legacy.is_supabase_configured is True
    assert legacy.effective_supabase_public_key.startswith("eyJ")
    assert legacy.effective_supabase_secret_key.startswith("eyJ")


def test_secret_headers_omit_bearer_for_sb_secret_and_include_for_legacy_jwt():
    sb_secret = "sb_secret_abc123xyz"
    assert is_legacy_jwt_key(sb_secret) is False
    modern_headers = build_supabase_secret_headers(sb_secret, content_type="application/pdf")
    assert modern_headers == {
        "apikey": sb_secret,
        "Content-Type": "application/pdf",
    }
    assert "Authorization" not in modern_headers

    legacy_jwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig"
    assert is_legacy_jwt_key(legacy_jwt) is True
    legacy_headers = build_supabase_secret_headers(legacy_jwt)
    assert legacy_headers == {
        "apikey": legacy_jwt,
        "Authorization": f"Bearer {legacy_jwt}",
    }


def test_decode_supabase_jwt_hs256_introspection_fallback_without_jwt_secret(monkeypatch):
    # Create an HS256 token while SUPABASE_JWT_SECRET is omitted (new Supabase projects)
    token = jwt.encode(
        {"sub": "user-123", "email": "patient@example.com", "aud": "authenticated"},
        "remote-supabase-secret",
        algorithm="HS256",
    )
    settings = Settings(
        auth_provider="supabase",
        supabase_url="https://demo.supabase.co",
        supabase_publishable_key="sb_publishable_demo_123",
        supabase_jwt_secret="",
    )

    class MockResponse:
        status_code = 200

        @staticmethod
        def json():
            return {
                "id": "user-123",
                "email": "patient@example.com",
                "user_metadata": {"full_name": "Aarav"},
            }

    captured = {}

    class MockClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, headers=None):
            captured["url"] = url
            captured["headers"] = headers
            return MockResponse()

    monkeypatch.setattr("app.core.security.httpx.Client", MockClient)
    claims = decode_supabase_jwt(token, settings)
    assert claims["sub"] == "user-123"
    assert claims["email"] == "patient@example.com"
    assert captured["url"] == "https://demo.supabase.co/auth/v1/user"
    assert captured["headers"] == {
        "apikey": "sb_publishable_demo_123",
        "Authorization": f"Bearer {token}",
    }
