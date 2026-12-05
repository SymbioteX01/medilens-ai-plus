def register_and_get_headers(client, email="user1@example.com", password="StrongPass!123", lang="en"):
    resp = client.post(
        "/api/auth/register",
        json={
            "full_name": "Aarav Test",
            "email": email,
            "password": password,
            "preferred_language": lang,
        },
    )
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, resp.json()


def test_registration_login_and_invalid_credentials(test_env):
    client = test_env["client"]

    # Weak password rejected
    weak = client.post(
        "/api/auth/register",
        json={"full_name": "Test", "email": "weak@example.com", "password": "short"},
    )
    assert weak.status_code == 422

    # Register succeeds
    headers, session = register_and_get_headers(client, email="ananya@example.com", lang="mr")
    assert session["user"]["preferred_language"] == "mr"

    # Duplicate email fails cleanly
    dup = client.post(
        "/api/auth/register",
        json={
            "full_name": "Ananya Again",
            "email": "ananya@example.com",
            "password": "StrongPass!123",
        },
    )
    assert dup.status_code == 409

    # Invalid login rejected
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "ananya@example.com", "password": "WrongPassword123"},
    )
    assert bad_login.status_code == 401

    # Valid login succeeds
    good_login = client.post(
        "/api/auth/login",
        json={"email": "ananya@example.com", "password": "StrongPass!123"},
    )
    assert good_login.status_code == 200
    assert good_login.json()["user"]["email"] == "ananya@example.com"


def test_protected_routes_and_password_recovery_and_account_delete(test_env):
    client = test_env["client"]

    # Unauthenticated access blocked
    assert client.get("/api/profile/me").status_code == 401
    assert client.get("/api/reports").status_code == 401

    headers, _ = register_and_get_headers(client, email="recover@example.com")

    # Forgot password issues recovery token in test mode
    forgot = client.post("/api/auth/forgot-password", json={"email": "recover@example.com"})
    assert forgot.status_code == 200
    reset_token = forgot.json().get("reset_token")
    assert reset_token

    # Reset password works and invalidates old password
    reset = client.post(
        "/api/auth/reset-password",
        json={"token": reset_token, "new_password": "NewStrongPass!456"},
    )
    assert reset.status_code == 200

    assert (
        client.post(
            "/api/auth/login",
            json={"email": "recover@example.com", "password": "StrongPass!123"},
        ).status_code
        == 401
    )
    new_login = client.post(
        "/api/auth/login",
        json={"email": "recover@example.com", "password": "NewStrongPass!456"},
    )
    assert new_login.status_code == 200
    new_headers = {"Authorization": f"Bearer {new_login.json()['access_token']}"}

    # Logout endpoint responds cleanly
    assert client.post("/api/auth/logout", headers=new_headers).status_code == 200

    # Refresh token endpoint returns a valid new session
    old_token = new_login.json()["access_token"]
    ref_resp = client.post("/api/auth/refresh", json={"refresh_token": old_token})
    assert ref_resp.status_code == 200
    assert ref_resp.json()["access_token"]

    # Delete account removes profile completely
    del_resp = client.delete("/api/profile/me", headers=new_headers)
    assert del_resp.status_code == 200
    assert client.get("/api/profile/me", headers=new_headers).status_code == 401


def test_supabase_email_confirmation_registration_and_unconfirmed_login(test_env, monkeypatch):
    from app.core.config import Settings
    from app.core.security import decode_supabase_jwt
    from app.services.auth_service import login_user, register_user
    from app.schemas.auth import LoginRequest, RegisterRequest
    from fastapi import HTTPException
    import pytest

    sb_settings = Settings(
        auth_provider="supabase",
        supabase_url="https://demo.supabase.co",
        supabase_publishable_key="sb_publishable_test_123",
    )

    class MockResp:
        def __init__(self, status_code, data):
            self.status_code = status_code
            self._data = data
            self.content = b"{}"

        def json(self):
            return self._data

    class MockClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, **kwargs):
            if "/signup" in url:
                return MockResp(
                    200,
                    {"id": "user-uuid-1", "identities": [{"id": "id-1"}], "access_token": None},
                )
            return MockResp(400, {"error_description": "Email not confirmed"})

    monkeypatch.setattr("app.services.auth_service.httpx.Client", MockClient)
    db = next(test_env["app"].dependency_overrides[
        __import__("app.db.base", fromlist=["get_db"]).get_db
    ]())

    reg_res = register_user(
        db,
        RegisterRequest(
            full_name="Priya Nair",
            email="priya@example.com",
            password="StrongPass!123",
            preferred_language="ml",
        ),
        sb_settings,
    )
    assert reg_res.requires_email_verification is True
    assert reg_res.access_token is None

    with pytest.raises(HTTPException) as exc:
        login_user(db, LoginRequest(email="priya@example.com", password="StrongPass!123"), sb_settings)
    assert exc.value.status_code == 403
