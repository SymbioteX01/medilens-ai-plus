from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import httpx
import jwt
from fastapi import HTTPException, status
from jwt import PyJWKClient
from passlib.context import CryptContext

from app.core.config import Settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
_jwks_client_cache: Dict[str, PyJWKClient] = {}


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def validate_password_strength(password: str) -> None:
    if len(password) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Password must be at least 8 characters long.",
        )


def create_local_jwt(
    subject: str,
    email: str,
    settings: Settings,
    purpose: str = "access",
    expires_minutes: Optional[int] = None,
) -> str:
    expire_delta = timedelta(
        minutes=expires_minutes or settings.access_token_expire_minutes
    )
    now = datetime.now(timezone.utc)
    payload: Dict[str, Any] = {
        "sub": subject,
        "email": email,
        "purpose": purpose,
        "iat": int(now.timestamp()),
        "exp": int((now + expire_delta).timestamp()),
    }
    return jwt.encode(payload, settings.local_jwt_secret, algorithm=settings.jwt_algorithm)


def decode_local_jwt(token: str, settings: Settings, expected_purpose: str = "access") -> Dict[str, Any]:
    try:
        payload = jwt.decode(
            token,
            settings.local_jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
        if payload.get("purpose") != expected_purpose:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token purpose.",
            )
        return payload
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )


def is_legacy_jwt_key(key: str) -> bool:
    """Return True for legacy JWT-formatted anon/service_role keys, False for sb_publishable_/sb_secret_ keys."""
    stripped = key.strip()
    return stripped.startswith("eyJ") and stripped.count(".") == 2


def build_supabase_secret_headers(
    secret_key: str, content_type: Optional[str] = None
) -> Dict[str, str]:
    """
    Build headers for server-to-server Supabase requests.
    - New sb_secret_ keys are opaque tokens (not JWTs) and MUST be sent via `apikey` only.
    - Legacy service_role JWT keys are sent via both `apikey` and `Authorization: Bearer`.
    """
    headers: Dict[str, str] = {"apikey": secret_key}
    if is_legacy_jwt_key(secret_key):
        headers["Authorization"] = f"Bearer {secret_key}"
    if content_type:
        headers["Content-Type"] = content_type
    return headers


def decode_supabase_jwt(token: str, settings: Settings) -> Dict[str, Any]:
    # Support HS256 via SUPABASE_JWT_SECRET, asymmetric JWKS (ES256/RS256), or /auth/v1/user introspection fallback
    try:
        header = jwt.get_unverified_header(token)
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )

    alg = header.get("alg", "HS256")

    try:
        if alg == "HS256":
            if settings.supabase_jwt_secret and not settings.supabase_jwt_secret.startswith("YOUR_"):
                return jwt.decode(
                    token,
                    settings.supabase_jwt_secret,
                    algorithms=["HS256"],
                    audience="authenticated",
                )
            # If legacy JWT secret is omitted, verify token directly with Supabase Auth
            public_key = settings.effective_supabase_public_key
            if not public_key or not settings.supabase_url:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase authentication is not configured.",
                )
            with httpx.Client(timeout=15.0) as client:
                resp = client.get(
                    f"{settings.supabase_url.rstrip('/')}/auth/v1/user",
                    headers={
                        "apikey": public_key,
                        "Authorization": f"Bearer {token}",
                    },
                )
            if resp.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Could not verify authentication credentials.",
                )
            user_data = resp.json()
            return {
                "sub": user_data.get("id"),
                "email": user_data.get("email"),
                "user_metadata": user_data.get("user_metadata") or {},
            }

        jwks_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        if jwks_url not in _jwks_client_cache:
            jwks_headers = (
                {"apikey": settings.effective_supabase_public_key}
                if settings.effective_supabase_public_key
                else None
            )
            _jwks_client_cache[jwks_url] = PyJWKClient(jwks_url, headers=jwks_headers)
        signing_key = _jwks_client_cache[jwks_url].get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=[alg],
            audience="authenticated",
        )
    except HTTPException:
        raise
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except (jwt.InvalidTokenError, httpx.HTTPError, Exception):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not verify authentication credentials.",
        )
