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


def decode_supabase_jwt(token: str, settings: Settings) -> Dict[str, Any]:
    # Support HS256 via SUPABASE_JWT_SECRET or asymmetric JWKS from Supabase Auth
    header = jwt.get_unverified_header(token)
    alg = header.get("alg", "HS256")

    try:
        if alg == "HS256" and settings.supabase_jwt_secret:
            return jwt.decode(
                token,
                settings.supabase_jwt_secret,
                algorithms=["HS256"],
                audience="authenticated",
            )
        jwks_url = f"{settings.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        if jwks_url not in _jwks_client_cache:
            _jwks_client_cache[jwks_url] = PyJWKClient(jwks_url)
        signing_key = _jwks_client_cache[jwks_url].get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=[alg],
            audience="authenticated",
        )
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
