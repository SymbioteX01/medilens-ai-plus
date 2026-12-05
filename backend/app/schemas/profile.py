from typing import Optional
from pydantic import BaseModel, Field


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    preferred_language: Optional[str] = None


class LanguageUpdateRequest(BaseModel):
    preferred_language: str
    onboarding_completed: Optional[bool] = None
