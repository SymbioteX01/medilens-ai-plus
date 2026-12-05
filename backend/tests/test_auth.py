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

    # Delete account removes profile completely
    del_resp = client.delete("/api/profile/me", headers=new_headers)
    assert del_resp.status_code == 200
    assert client.get("/api/profile/me", headers=new_headers).status_code == 401
