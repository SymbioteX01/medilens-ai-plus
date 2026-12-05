from fastapi import APIRouter, Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.base import get_db
from app.schemas.auth import (
    AuthSessionResponse,
    ForgotPasswordRequest,
    LoginRequest,
    MessageResponse,
    RefreshTokenRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.services.auth_service import (
    login_user,
    logout_supabase_session,
    refresh_user_session,
    register_user,
    request_password_reset,
    reset_password_with_token,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
_optional_bearer = HTTPBearer(auto_error=False)


@router.post("/register", response_model=AuthSessionResponse)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    return register_user(db, payload, settings)


@router.post("/login", response_model=AuthSessionResponse)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    return login_user(db, payload, settings)


@router.post("/refresh", response_model=AuthSessionResponse)
def refresh(
    payload: RefreshTokenRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    return refresh_user_session(db, payload, settings)


@router.post("/logout", response_model=MessageResponse)
def logout(
    credentials: HTTPAuthorizationCredentials | None = Depends(_optional_bearer),
    settings: Settings = Depends(get_settings),
):
    logout_supabase_session(credentials.credentials if credentials else None, settings)
    return MessageResponse(message="Signed out successfully.")


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    return request_password_reset(db, payload, settings)


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    return reset_password_with_token(db, payload, settings)
