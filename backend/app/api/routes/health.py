from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import SUPPORTED_LANGUAGES, Settings, get_settings
from app.db.base import get_db
from app.services.document_processor import is_ocr_ready

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def health_check(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    return {
        "status": "ok" if db_ok else "degraded",
        "app_name": settings.app_name,
        "auth_provider": settings.auth_provider,
        "database_connected": db_ok,
        "ocr_ready": is_ocr_ready(),
        "llm_configured": settings.is_llm_configured,
        "llm_provider": settings.llm_provider,
        "supported_languages_count": len(SUPPORTED_LANGUAGES),
    }
