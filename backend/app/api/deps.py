from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.base import get_db
from app.db.models import Profile
from app.db.storage import StorageBackend, get_storage_backend
from app.services.ai_engine import ConfiguredLLMClient, LLMClient
from app.services.auth_service import resolve_user_from_token

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> Profile:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    return resolve_user_from_token(db, credentials.credentials, settings)


def get_llm_client(settings: Settings = Depends(get_settings)) -> LLMClient:
    return ConfiguredLLMClient(settings)


def get_storage(settings: Settings = Depends(get_settings)) -> StorageBackend:
    return get_storage_backend(settings)
