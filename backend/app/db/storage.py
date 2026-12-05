from pathlib import Path
from typing import Protocol

import httpx
from fastapi import HTTPException, status

from app.core.config import Settings
from app.core.security import build_supabase_secret_headers


class StorageBackend(Protocol):
    def upload_bytes(self, storage_path: str, data: bytes, content_type: str) -> None: ...
    def download_bytes(self, storage_path: str) -> bytes: ...
    def delete_object(self, storage_path: str) -> None: ...


class LocalStorageBackend:
    def __init__(self, base_dir: str) -> None:
        self.base_path = Path(base_dir).resolve()
        self.base_path.mkdir(parents=True, exist_ok=True)

    def _safe_resolve(self, storage_path: str) -> Path:
        target = (self.base_path / storage_path).resolve()
        if not str(target).startswith(str(self.base_path)):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid storage path.")
        return target

    def upload_bytes(self, storage_path: str, data: bytes, content_type: str) -> None:
        target = self._safe_resolve(storage_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def download_bytes(self, storage_path: str) -> bytes:
        target = self._safe_resolve(storage_path)
        if not target.exists():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report file not found.")
        return target.read_bytes()

    def delete_object(self, storage_path: str) -> None:
        target = self._safe_resolve(storage_path)
        if target.exists():
            target.unlink()


class SupabaseStorageBackend:
    def __init__(self, settings: Settings) -> None:
        self.base_url = settings.supabase_url.rstrip("/")
        self.bucket = settings.supabase_storage_bucket
        self.secret_key = settings.effective_supabase_secret_key

    def _headers(self, content_type: str | None = None) -> dict[str, str]:
        if not self.secret_key:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase storage secret key is not configured.",
            )
        return build_supabase_secret_headers(self.secret_key, content_type=content_type)

    def upload_bytes(self, storage_path: str, data: bytes, content_type: str) -> None:
        url = f"{self.base_url}/storage/v1/object/{self.bucket}/{storage_path}"
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(url, headers=self._headers(content_type), content=data)
        if resp.status_code not in (200, 201):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to store document in private storage.",
            )

    def download_bytes(self, storage_path: str) -> bytes:
        url = f"{self.base_url}/storage/v1/object/authenticated/{self.bucket}/{storage_path}"
        with httpx.Client(timeout=30.0) as client:
            resp = client.get(url, headers=self._headers())
        if resp.status_code == 404:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report file not found.")
        if resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not retrieve report file from private storage.",
            )
        return resp.content

    def delete_object(self, storage_path: str) -> None:
        url = f"{self.base_url}/storage/v1/object/{self.bucket}"
        with httpx.Client(timeout=20.0) as client:
            client.request(
                "DELETE",
                url,
                headers=self._headers("application/json"),
                json={"prefixes": [storage_path]},
            )


def get_storage_backend(settings: Settings) -> StorageBackend:
    if settings.storage_backend == "supabase" and settings.is_supabase_configured:
        return SupabaseStorageBackend(settings)
    return LocalStorageBackend(settings.local_storage_dir)
