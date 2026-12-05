import uuid
from typing import Optional

import httpx
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import SUPPORTED_LANGUAGES, Settings
from app.core.security import (
    build_supabase_secret_headers,
    create_local_jwt,
    decode_local_jwt,
    decode_supabase_jwt,
    hash_password,
    validate_password_strength,
    verify_password,
)
from app.db.models import LanguagePreference, Profile, parse_uuid
from app.schemas.auth import (
    AuthSessionResponse,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RefreshTokenRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserProfileResponse,
)


def _profile_to_response(profile: Profile) -> UserProfileResponse:
    return UserProfileResponse(
        id=str(profile.id),
        email=profile.email,
        full_name=profile.full_name,
        preferred_language=profile.preferred_language,
        onboarding_completed=profile.onboarding_completed,
        created_at=profile.created_at.isoformat(),
    )


def _normalize_lang(lang: str) -> str:
    return lang if lang in SUPPORTED_LANGUAGES else "en"


def _upsert_profile(
    db: Session,
    user_id: str | uuid.UUID,
    email: str,
    full_name: str,
    preferred_language: str = "en",
    password_hash: Optional[str] = None,
) -> Profile:
    uid = parse_uuid(user_id, "user_id", status_code=status.HTTP_401_UNAUTHORIZED)
    lang = _normalize_lang(preferred_language)
    profile = db.query(Profile).filter(Profile.id == uid).first()
    if not profile:
        profile = Profile(
            id=uid,
            email=email.lower(),
            full_name=full_name.strip(),
            password_hash=password_hash,
            preferred_language=lang,
            onboarding_completed=False,
        )
        db.add(profile)
        db.flush()
        db.add(LanguagePreference(user_id=uid, preferred_language=lang))
    else:
        profile.email = email.lower()
        if full_name:
            profile.full_name = full_name.strip()
    db.commit()
    db.refresh(profile)
    return profile


def register_user(db: Session, payload: RegisterRequest, settings: Settings) -> AuthSessionResponse:
    validate_password_strength(payload.password)
    email = payload.email.lower().strip()
    lang = _normalize_lang(payload.preferred_language)

    if settings.auth_provider == "supabase":
        if not settings.is_supabase_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication provider (Supabase) is not configured.",
            )
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/signup",
                params={"redirect_to": f"{settings.frontend_url.rstrip('/')}/login"},
                headers={
                    "apikey": settings.effective_supabase_public_key,
                    "Content-Type": "application/json",
                },
                json={
                    "email": email,
                    "password": payload.password,
                    "data": {"full_name": payload.full_name.strip(), "preferred_language": lang},
                },
            )
        data = resp.json() if resp.content else {}
        if resp.status_code not in (200, 201):
            msg = data.get("msg") or data.get("error_description") or "Registration failed."
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

        user_obj = data.get("user") or data
        user_id = user_obj.get("id")
        access_token = data.get("access_token")
        refresh_token = data.get("refresh_token")

        if not user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Registration did not return a valid user record.",
            )

        # Supabase returns identities: [] when an already-registered email is signed up again
        identities = user_obj.get("identities")
        if isinstance(identities, list) and len(identities) == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists. Please sign in or reset your password.",
            )

        if not access_token:
            return AuthSessionResponse(
                access_token=None,
                refresh_token=None,
                requires_email_verification=True,
                message="Account created! Please check your email and click the verification link before signing in.",
                user=None,
            )

        profile = _upsert_profile(db, user_id, email, payload.full_name, lang)
        return AuthSessionResponse(
            access_token=access_token,
            refresh_token=refresh_token,
            requires_email_verification=False,
            user=_profile_to_response(profile),
        )

    # Local provider (for self-contained dev & automated test suite)
    existing = db.query(Profile).filter(Profile.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user_id = uuid.uuid4()
    pw_hash = hash_password(payload.password)
    profile = _upsert_profile(db, user_id, email, payload.full_name, lang, password_hash=pw_hash)
    token = create_local_jwt(str(profile.id), profile.email, settings, purpose="access")
    return AuthSessionResponse(access_token=token, user=_profile_to_response(profile))


def login_user(db: Session, payload: LoginRequest, settings: Settings) -> AuthSessionResponse:
    email = payload.email.lower().strip()

    if settings.auth_provider == "supabase":
        if not settings.is_supabase_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication provider (Supabase) is not configured.",
            )
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/token?grant_type=password",
                headers={
                    "apikey": settings.effective_supabase_public_key,
                    "Content-Type": "application/json",
                },
                json={"email": email, "password": payload.password},
            )
        data = resp.json() if resp.content else {}
        if resp.status_code != 200:
            err_msg = (data.get("error_description") or data.get("msg") or "").lower()
            if "email not confirmed" in err_msg:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Please verify your email address using the confirmation link sent to your inbox before signing in.",
                )
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password.",
            )
        user_obj = data.get("user", {})
        user_id = user_obj.get("id")
        meta = user_obj.get("user_metadata") or {}
        profile = _upsert_profile(
            db,
            user_id,
            email,
            meta.get("full_name") or email.split("@")[0],
            meta.get("preferred_language") or "en",
        )
        return AuthSessionResponse(
            access_token=data["access_token"],
            refresh_token=data.get("refresh_token"),
            user=_profile_to_response(profile),
        )

    profile = db.query(Profile).filter(Profile.email == email).first()
    if not profile or not profile.password_hash or not verify_password(payload.password, profile.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_local_jwt(str(profile.id), profile.email, settings, purpose="access")
    return AuthSessionResponse(access_token=token, user=_profile_to_response(profile))


def request_password_reset(
    db: Session, payload: ForgotPasswordRequest, settings: Settings
) -> MessageResponse:
    email = payload.email.lower().strip()
    generic_msg = "If an account matches this email, recovery instructions have been sent."

    if settings.auth_provider == "supabase":
        if not settings.is_supabase_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication provider (Supabase) is not configured.",
            )
        with httpx.Client(timeout=20.0) as client:
            client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/recover",
                headers={
                    "apikey": settings.effective_supabase_public_key,
                    "Content-Type": "application/json",
                },
                json={
                    "email": email,
                    "redirect_to": f"{settings.frontend_url.rstrip('/')}/reset-password",
                },
            )
        return MessageResponse(message=generic_msg)

    profile = db.query(Profile).filter(Profile.email == email).first()
    if not profile:
        return MessageResponse(message=generic_msg)

    reset_token = create_local_jwt(
        str(profile.id),
        profile.email,
        settings,
        purpose="password_reset",
        expires_minutes=30,
    )
    # In non-production local test mode, expose reset_token only for automated integration tests
    if settings.app_env == "test":
        return MessageResponse(message=generic_msg, reset_token=reset_token)
    return MessageResponse(message=generic_msg)


def reset_password_with_token(
    db: Session, payload: ResetPasswordRequest, settings: Settings
) -> MessageResponse:
    validate_password_strength(payload.new_password)

    if settings.auth_provider == "supabase":
        if not settings.is_supabase_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication provider (Supabase) is not configured.",
            )
        with httpx.Client(timeout=20.0) as client:
            resp = client.put(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
                headers={
                    "apikey": settings.effective_supabase_public_key,
                    "Authorization": f"Bearer {payload.token}",
                    "Content-Type": "application/json",
                },
                json={"password": payload.new_password},
            )
        if resp.status_code not in (200, 204):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid or expired password recovery token.",
            )
        return MessageResponse(message="Password updated successfully.")

    decoded = decode_local_jwt(payload.token, settings, expected_purpose="password_reset")
    uid = parse_uuid(decoded.get("sub"), "user_id", status_code=status.HTTP_401_UNAUTHORIZED)
    profile = db.query(Profile).filter(Profile.id == uid).first()
    if not profile:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
    profile.password_hash = hash_password(payload.new_password)
    db.commit()
    return MessageResponse(message="Password updated successfully.")


def resolve_user_from_token(db: Session, token: str, settings: Settings) -> Profile:
    if settings.auth_provider == "supabase":
        claims = decode_supabase_jwt(token, settings)
        raw_sub = claims.get("sub")
        email = (claims.get("email") or "").lower()
        if not raw_sub:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token.")
        uid = parse_uuid(raw_sub, "user_id", status_code=status.HTTP_401_UNAUTHORIZED)
        profile = db.query(Profile).filter(Profile.id == uid).first()
        if not profile:
            meta = claims.get("user_metadata") or {}
            profile = _upsert_profile(
                db,
                uid,
                email or f"{uid}@medilens.local",
                meta.get("full_name") or (email.split("@")[0] if email else "Member"),
                meta.get("preferred_language") or "en",
            )
        return profile

    claims = decode_local_jwt(token, settings, expected_purpose="access")
    uid = parse_uuid(claims.get("sub"), "user_id", status_code=status.HTTP_401_UNAUTHORIZED)
    profile = db.query(Profile).filter(Profile.id == uid).first()
    if not profile:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found.")
    return profile


def refresh_user_session(
    db: Session, payload: RefreshTokenRequest, settings: Settings
) -> AuthSessionResponse:
    if settings.auth_provider == "supabase":
        if not settings.is_supabase_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication provider (Supabase) is not configured.",
            )
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/token?grant_type=refresh_token",
                headers={
                    "apikey": settings.effective_supabase_public_key,
                    "Content-Type": "application/json",
                },
                json={"refresh_token": payload.refresh_token},
            )
        data = resp.json() if resp.content else {}
        if resp.status_code != 200 or not data.get("access_token"):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session expired. Please sign in again.",
            )
        user_obj = data.get("user") or {}
        raw_uid = user_obj.get("id")
        if not raw_uid:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session refresh did not return a valid user ID.",
            )
        uid = parse_uuid(raw_uid, "user_id", status_code=status.HTTP_401_UNAUTHORIZED)
        email = (user_obj.get("email") or "").lower()
        meta = user_obj.get("user_metadata") or {}
        profile = _upsert_profile(
            db,
            uid,
            email or f"{uid}@medilens.local",
            meta.get("full_name") or (email.split("@")[0] if email else "Member"),
            meta.get("preferred_language") or "en",
        )
        return AuthSessionResponse(
            access_token=data["access_token"],
            refresh_token=data.get("refresh_token") or payload.refresh_token,
            user=_profile_to_response(profile),
        )

    claims = decode_local_jwt(payload.refresh_token, settings, expected_purpose="access")
    uid = parse_uuid(claims.get("sub"), "user_id", status_code=status.HTTP_401_UNAUTHORIZED)
    profile = db.query(Profile).filter(Profile.id == uid).first()
    if not profile:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account not found.")
    token = create_local_jwt(str(profile.id), profile.email, settings, purpose="access")
    return AuthSessionResponse(access_token=token, refresh_token=token, user=_profile_to_response(profile))


def logout_supabase_session(access_token: Optional[str], settings: Settings) -> None:
    if (
        settings.auth_provider == "supabase"
        and settings.is_supabase_configured
        and access_token
    ):
        try:
            with httpx.Client(timeout=10.0) as client:
                client.post(
                    f"{settings.supabase_url.rstrip('/')}/auth/v1/logout",
                    headers={
                        "apikey": settings.effective_supabase_public_key,
                        "Authorization": f"Bearer {access_token}",
                    },
                )
        except Exception:
            pass


def delete_supabase_auth_user(user_id: str | uuid.UUID, settings: Settings) -> None:
    secret_key = settings.effective_supabase_secret_key
    if settings.auth_provider == "supabase" and secret_key and settings.supabase_url:
        with httpx.Client(timeout=20.0) as client:
            client.delete(
                f"{settings.supabase_url.rstrip('/')}/auth/v1/admin/users/{user_id}",
                headers=build_supabase_secret_headers(secret_key),
            )
