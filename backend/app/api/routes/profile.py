from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_storage
from app.core.config import SUPPORTED_LANGUAGES, Settings, get_settings
from app.db.base import get_db
from app.db.models import LanguagePreference, Profile, Report
from app.db.storage import StorageBackend
from app.schemas.auth import MessageResponse, UserProfileResponse
from app.schemas.profile import LanguageUpdateRequest, ProfileUpdateRequest
from app.services.auth_service import delete_supabase_auth_user

router = APIRouter(prefix="/api/profile", tags=["profile"])


def _to_response(user: Profile) -> UserProfileResponse:
    return UserProfileResponse(
        id=str(user.id),
        email=user.email,
        full_name=user.full_name,
        preferred_language=user.preferred_language,
        onboarding_completed=user.onboarding_completed,
        created_at=user.created_at.isoformat(),
    )


@router.get("/me", response_model=UserProfileResponse)
def get_me(current_user: Profile = Depends(get_current_user)):
    return _to_response(current_user)


@router.patch("/me", response_model=UserProfileResponse)
def update_me(
    payload: ProfileUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.preferred_language is not None:
        if payload.preferred_language not in SUPPORTED_LANGUAGES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Unsupported language code.",
            )
        current_user.preferred_language = payload.preferred_language
        pref = db.query(LanguagePreference).filter(LanguagePreference.user_id == current_user.id).first()
        if pref:
            pref.preferred_language = payload.preferred_language
        else:
            db.add(LanguagePreference(user_id=current_user.id, preferred_language=payload.preferred_language))

    db.commit()
    db.refresh(current_user)
    return _to_response(current_user)


@router.patch("/language", response_model=UserProfileResponse)
def update_language(
    payload: LanguageUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.preferred_language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported language code.",
        )
    current_user.preferred_language = payload.preferred_language
    if payload.onboarding_completed is not None:
        current_user.onboarding_completed = payload.onboarding_completed

    pref = db.query(LanguagePreference).filter(LanguagePreference.user_id == current_user.id).first()
    if pref:
        pref.preferred_language = payload.preferred_language
    else:
        db.add(LanguagePreference(user_id=current_user.id, preferred_language=payload.preferred_language))

    db.commit()
    db.refresh(current_user)
    return _to_response(current_user)


@router.delete("/me", response_model=MessageResponse)
def delete_my_account(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
    settings: Settings = Depends(get_settings),
):
    # Delete stored report files first
    reports = db.query(Report).filter(Report.user_id == current_user.id).all()
    for rep in reports:
        try:
            storage.delete_object(rep.storage_path)
        except Exception:
            pass

    user_id = current_user.id
    db.delete(current_user)
    db.commit()
    delete_supabase_auth_user(user_id, settings)
    return MessageResponse(message="Your account and all medical records have been permanently deleted.")
