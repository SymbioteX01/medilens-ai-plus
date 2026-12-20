"""Thread-safe TTL cache for Medical Evidence Explorer external source lookups."""

import time
from dataclasses import dataclass
from threading import Lock
from typing import Any, Dict, Optional, Tuple


@dataclass
class _CacheEntry:
    value: Any
    expires_at: float
    stored_at: float


class EvidenceTTLCache:
    """In-memory TTL cache storing sanitized public medical source lookups (no PHI)."""

    def __init__(self, max_entries: int = 256) -> None:
        self._entries: Dict[str, _CacheEntry] = {}
        self._lock = Lock()
        self._max_entries = max(16, max_entries)

    def get(self, key: str, *, allow_stale: bool = False) -> Tuple[Optional[Any], bool]:
        """Return (cached_value, is_stale). Returns (None, False) on miss."""
        now = time.monotonic()
        with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                return None, False
            if now <= entry.expires_at:
                return entry.value, False
            if allow_stale:
                return entry.value, True
            del self._entries[key]
            return None, False

    def set(self, key: str, value: Any, ttl_seconds: int) -> None:
        if ttl_seconds <= 0:
            return
        now = time.monotonic()
        with self._lock:
            if len(self._entries) >= self._max_entries and key not in self._entries:
                # Evict oldest entry deterministically
                oldest_key = min(self._entries.items(), key=lambda item: item[1].stored_at)[0]
                del self._entries[oldest_key]
            self._entries[key] = _CacheEntry(
                value=value,
                expires_at=now + ttl_seconds,
                stored_at=now,
            )

    def invalidate(self, key: str) -> None:
        with self._lock:
            self._entries.pop(key, None)

    def invalidate_prefix(self, prefix: str) -> int:
        with self._lock:
            targets = [k for k in self._entries if k.startswith(prefix)]
            for k in targets:
                del self._entries[k]
            return len(targets)

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()


evidence_cache = EvidenceTTLCache()
