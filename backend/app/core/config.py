from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


SUPPORTED_LANGUAGES = {
    "en", "hi", "mr", "bn", "gu", "kn", "ml", "or", "pa", "ta", "te", "ur", "as"
}

LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi (हिन्दी)",
    "mr": "Marathi (मराठी)",
    "bn": "Bengali (বাংলা)",
    "gu": "Gujarati (ગુજરાતી)",
    "kn": "Kannada (ಕನ್ನಡ)",
    "ml": "Malayalam (മലയാളം)",
    "or": "Odia (ଓଡ଼ିଆ)",
    "pa": "Punjabi (ਪੰਜਾਬੀ)",
    "ta": "Tamil (தமிழ்)",
    "te": "Telugu (తెలుగు)",
    "ur": "Urdu (اردو)",
    "as": "Assamese (অসমীয়া)",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "MediLens AI+"
    cors_origins: str = "http://localhost:5173"
    frontend_url: str = "http://localhost:5173"

    max_upload_mb: int = 10
    rate_limit_uploads_per_hour: int = 20
    rate_limit_ai_per_hour: int = 60

    # Auth & Database: 'supabase' for production, 'local' for self-contained testing
    auth_provider: str = "local"
    database_url: str = "sqlite:///./medilens_local.db"

    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_secret_key: str = ""
    # Legacy aliases retained for full backward compatibility
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwt_secret: str = ""
    supabase_storage_bucket: str = "medical-reports"

    storage_backend: str = "local"  # 'supabase' or 'local'
    local_storage_dir: str = "./local_storage"
    local_jwt_secret: str = "dev-only-change-before-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24

    # AI Provider
    llm_provider: str = "gemini"  # 'gemini' or 'openai_compatible'
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_live_model: str = "gemini-3.1-flash-live-preview"
    gemini_live_voice: str = "Aoede"
    voice_session_ttl_seconds: int = 300

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    openai_model: str = "gpt-4o-mini"

    # Medical Evidence Explorer (non-secret external source integration & caching defaults)
    evidence_external_sources_enabled: bool = True
    evidence_request_timeout_seconds: float = 6.0
    evidence_cache_ttl_seconds: int = 3600
    evidence_max_external_queries_per_request: int = 3
    rate_limit_evidence_per_hour: int = 120
    medlineplus_connect_base_url: str = "https://connect.medlineplus.gov/service"
    ncbi_eutils_base_url: str = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]

    @property
    def normalized_database_url(self) -> str:
        url = self.database_url.strip()
        if url.startswith("postgres://"):
            url = "postgresql+psycopg://" + url[len("postgres://") :]
        elif url.startswith("postgresql://"):
            url = "postgresql+psycopg://" + url[len("postgresql://") :]
        return url

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def is_llm_configured(self) -> bool:
        if self.llm_provider == "gemini":
            return bool(self.gemini_api_key and not self.gemini_api_key.startswith("YOUR_"))
        if self.llm_provider == "openai_compatible":
            return bool(self.openai_api_key and not self.openai_api_key.startswith("YOUR_"))
        return False

    @property
    def is_gemini_live_configured(self) -> bool:
        return (
            self.llm_provider == "gemini"
            and self.is_llm_configured
            and bool(self.gemini_live_model.strip())
        )

    @property
    def effective_supabase_public_key(self) -> str:
        for candidate in (self.supabase_publishable_key, self.supabase_anon_key):
            if candidate and not candidate.startswith("YOUR_"):
                return candidate.strip()
        return ""

    @property
    def effective_supabase_secret_key(self) -> str:
        for candidate in (self.supabase_secret_key, self.supabase_service_role_key):
            if candidate and not candidate.startswith("YOUR_"):
                return candidate.strip()
        return ""

    @property
    def is_supabase_configured(self) -> bool:
        return bool(
            self.supabase_url
            and self.effective_supabase_public_key
            and not self.supabase_url.startswith("https://YOUR_")
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
