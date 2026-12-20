"""External trusted medical source retrieval, normalization, and deduplication adapters."""

from dataclasses import dataclass, field
from datetime import datetime, timezone
import html
import re
from typing import Any, Dict, List, Optional, Sequence
from urllib.parse import urlparse
import xml.etree.ElementTree as ET

import httpx

from app.core.config import Settings
from app.services.evidence_cache import evidence_cache
from app.services.evidence_errors import (
    EvidenceRateLimitError,
    EvidenceSourceUnavailableError,
)
from app.services.evidence_registry import (
    classify_authority_tier,
    is_approved_source_url,
    lookup_sources_for_terms,
)
from app.schemas.evidence import EvidenceSourceMetadata
from app.services.knowledge_base import GENERAL_HEALTH_SOURCE
from app.services.medical_extractor import canonicalize_test_name

MEDLINEPLUS_SEARCH_URL = "https://wsearch.nlm.nih.gov/ws/query"
USER_AGENT_HEADER = "MediLens-AI-Plus/1.0 (+https://medilens-ai-backend-sgpo.onrender.com)"

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_PHI_NUMBER_UNIT_RE = re.compile(
    r"\b\d+(?:[.,]\d+)?\s*(?:g/dl|gm/dl|mg/dl|mmol/l|iu/l|u/l|ng/ml|pg/ml|u?g/l|/cumm|%|mmhg)\b",
    flags=re.IGNORECASE,
)


@dataclass
class SourceRetrievalResult:
    sources: List[EvidenceSourceMetadata]
    fallback_active: bool = False
    external_failed: bool = False
    provider_notes: List[str] = field(default_factory=list)
    retrieved_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


def sanitize_public_medical_query(raw_term: str) -> str:
    """
    Strip numeric measurements, units, and excess punctuation before sending a clinical concept
    to public external medical APIs so patient-specific values are never leaked externally.
    """
    cleaned = _PHI_NUMBER_UNIT_RE.sub(" ", raw_term or "")
    cleaned = re.sub(r"\([^)]*\)", " ", cleaned)
    cleaned = re.sub(r"[^A-Za-z0-9\s\-/]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:90]


def _clean_xml_text(value: Optional[str], max_len: int = 420) -> str:
    if not value:
        return ""
    unescaped = html.unescape(value)
    plain = _HTML_TAG_RE.sub(" ", unescaped)
    plain = re.sub(r"\s+", " ", plain).strip()
    if len(plain) > max_len:
        plain = plain[: max_len - 3].rstrip() + "..."
    return plain


def _normalize_url_key(url: str) -> str:
    parsed = urlparse(url.strip())
    host = parsed.netloc.lower()
    path = parsed.path.rstrip("/").lower()
    return f"{host}{path}"


def parse_medlineplus_xml(
    xml_text: str, *, query: str, retrieved_at: str
) -> List[EvidenceSourceMetadata]:
    """Parse MedlinePlus Health Topics XML safely without fabricating missing fields."""
    upper_head = (xml_text or "")[:1000].upper()
    if "<!DOCTYPE" in upper_head or "<!ENTITY" in upper_head:
        raise EvidenceSourceUnavailableError(
            "MedlinePlus XML response contained disallowed DTD declarations.",
            source_id="medlineplus",
        )
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        raise EvidenceSourceUnavailableError(
            f"Malformed MedlinePlus XML response: {exc}", source_id="medlineplus"
        ) from exc

    canon = canonicalize_test_name(query) or query.lower().replace(" ", "_")
    results: List[EvidenceSourceMetadata] = []
    for doc in root.findall(".//document"):
        raw_url = (doc.attrib.get("url") or "").strip()
        if not is_approved_source_url(raw_url):
            continue

        fields_map: Dict[str, str] = {}
        for content_el in doc.findall("content"):
            name = (content_el.attrib.get("name") or "").strip()
            text_val = "".join(content_el.itertext())
            if name and text_val.strip():
                fields_map[name] = text_val.strip()

        title = _clean_xml_text(fields_map.get("title"), max_len=240)
        summary = _clean_xml_text(fields_map.get("FullSummary"), max_len=500)
        if not title:
            continue
        if not summary:
            summary = f"Official MedlinePlus health topic page for {title}."

        org = _clean_xml_text(fields_map.get("organizationName"), max_len=160) or "MedlinePlus (NLM / NIH)"
        pub_date = _clean_xml_text(fields_map.get("dateCreated"), max_len=40) or None
        reviewed_date = _clean_xml_text(fields_map.get("dateRevised"), max_len=40) or None

        slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:55] or "topic"
        results.append(
            EvidenceSourceMetadata(
                source_id=f"medlineplus-ext-{slug}",
                title=title,
                organization=org,
                authority_tier=classify_authority_tier(org, raw_url),
                url=raw_url,
                concept=canon,
                canonical_terms=[canon] if canon else [],
                summary=summary,
                publication_date=pub_date,
                last_reviewed_date=reviewed_date,
                retrieved_at=retrieved_at,
                source_language="en",
                availability_status="available",
                is_fallback=False,
                limitations=(
                    "External MedlinePlus reference provided in English; apply directly to documented clinical context with your doctor."
                ),
            )
        )
    return results


def fetch_medlineplus_topics(
    query: str,
    *,
    settings: Settings,
    http_client: Optional[httpx.Client] = None,
    max_results: int = 3,
) -> List[EvidenceSourceMetadata]:
    """Query the official MedlinePlus Health Topics Web Service using sanitized concepts."""
    clean_q = sanitize_public_medical_query(query)
    if not clean_q:
        return []

    timeout = max(1.0, float(settings.evidence_request_timeout_seconds))
    params = {"db": "healthTopics", "term": clean_q, "retmax": str(max_results)}
    headers = {"User-Agent": USER_AGENT_HEADER}

    try:
        if http_client is not None:
            resp = http_client.get(MEDLINEPLUS_SEARCH_URL, params=params, headers=headers, timeout=timeout)
        else:
            with httpx.Client(timeout=timeout) as client:
                resp = client.get(MEDLINEPLUS_SEARCH_URL, params=params, headers=headers)
    except httpx.TimeoutException as exc:
        raise EvidenceSourceUnavailableError("MedlinePlus Web Service request timed out.", source_id="medlineplus") from exc
    except httpx.RequestError as exc:
        raise EvidenceSourceUnavailableError("MedlinePlus Web Service could not be reached.", source_id="medlineplus") from exc

    if resp.status_code == 429:
        raise EvidenceRateLimitError("MedlinePlus Web Service rate limit exceeded.", source_id="medlineplus")
    if resp.status_code != 200:
        raise EvidenceSourceUnavailableError(
            f"MedlinePlus Web Service returned HTTP {resp.status_code}.", source_id="medlineplus"
        )

    retrieved_at = datetime.now(timezone.utc).isoformat()
    return parse_medlineplus_xml(resp.text, query=clean_q, retrieved_at=retrieved_at)


def fetch_pubmed_reviews(
    query: str,
    *,
    settings: Settings,
    http_client: Optional[httpx.Client] = None,
    max_results: int = 2,
) -> List[EvidenceSourceMetadata]:
    """Query NCBI E-utilities for peer-reviewed review articles without inventing metadata."""
    clean_q = sanitize_public_medical_query(query)
    if not clean_q:
        return []

    base_url = settings.ncbi_eutils_base_url.rstrip("/")
    timeout = max(1.0, float(settings.evidence_request_timeout_seconds))
    headers = {"User-Agent": USER_AGENT_HEADER}

    def _get(url: str, params: Dict[str, Any]) -> httpx.Response:
        try:
            if http_client is not None:
                return http_client.get(url, params=params, headers=headers, timeout=timeout)
            with httpx.Client(timeout=timeout) as client:
                return client.get(url, params=params, headers=headers)
        except httpx.TimeoutException as exc:
            raise EvidenceSourceUnavailableError("NCBI PubMed request timed out.", source_id="pubmed") from exc
        except httpx.RequestError as exc:
            raise EvidenceSourceUnavailableError("NCBI PubMed could not be reached.", source_id="pubmed") from exc

    search_resp = _get(
        f"{base_url}/esearch.fcgi",
        {
            "db": "pubmed",
            "term": f"({clean_q}[Title]) AND (Review[Publication Type] OR Guideline[Publication Type])",
            "retmode": "json",
            "retmax": str(max_results),
            "sort": "relevance",
        },
    )
    if search_resp.status_code == 429:
        raise EvidenceRateLimitError("NCBI E-utilities rate limit exceeded.", source_id="pubmed")
    if search_resp.status_code != 200:
        raise EvidenceSourceUnavailableError(
            f"NCBI E-utilities esearch returned HTTP {search_resp.status_code}.", source_id="pubmed"
        )

    try:
        id_list = search_resp.json().get("esearchresult", {}).get("idlist", [])
    except ValueError as exc:
        raise EvidenceSourceUnavailableError("Malformed PubMed search response.", source_id="pubmed") from exc

    pmids = [str(pid).strip() for pid in id_list if str(pid).strip().isdigit()][:max_results]
    if not pmids:
        return []

    sum_resp = _get(
        f"{base_url}/esummary.fcgi",
        {"db": "pubmed", "id": ",".join(pmids), "retmode": "json"},
    )
    if sum_resp.status_code == 429:
        raise EvidenceRateLimitError("NCBI E-utilities summary rate limit exceeded.", source_id="pubmed")
    if sum_resp.status_code != 200:
        raise EvidenceSourceUnavailableError(
            f"NCBI E-utilities esummary returned HTTP {sum_resp.status_code}.", source_id="pubmed"
        )

    try:
        summary_root = sum_resp.json().get("result", {})
    except ValueError as exc:
        raise EvidenceSourceUnavailableError("Malformed PubMed summary JSON.", source_id="pubmed") from exc

    retrieved_at = datetime.now(timezone.utc).isoformat()
    canon = canonicalize_test_name(clean_q) or clean_q.lower().replace(" ", "_")
    sources: List[EvidenceSourceMetadata] = []
    for pmid in pmids:
        item = summary_root.get(pmid)
        if not isinstance(item, dict):
            continue
        title = _clean_xml_text(str(item.get("title", "")), max_len=260).rstrip(".")
        if not title:
            continue
        journal = _clean_xml_text(str(item.get("fulljournalname") or item.get("source") or "PubMed (NLM)"), max_len=140)
        pub_date = _clean_xml_text(str(item.get("pubdate") or ""), max_len=40) or None
        url = f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/"
        if not is_approved_source_url(url):
            continue

        date_note = f" Published {pub_date}." if pub_date else ""
        sources.append(
            EvidenceSourceMetadata(
                source_id=f"pubmed-{pmid}",
                title=title,
                organization=f"PubMed / {journal}",
                authority_tier="peer_reviewed_reference",
                url=url,
                concept=canon,
                canonical_terms=[canon] if canon else [],
                summary=f"Peer-reviewed literature summary indexed in PubMed ({journal}).{date_note}",
                publication_date=pub_date,
                last_reviewed_date=None,
                retrieved_at=retrieved_at,
                source_language="en",
                availability_status="available",
                is_fallback=False,
                limitations=(
                    "Research literature summary (English abstract/index); apply only under clinician supervision."
                ),
            )
        )
    return sources


def deduplicate_and_normalize_sources(
    sources: Sequence[EvidenceSourceMetadata],
) -> List[EvidenceSourceMetadata]:
    """Deduplicate sources by normalized URL / source_id, preferring non-fallback primary entries."""
    by_url: Dict[str, EvidenceSourceMetadata] = {}
    seen_ids: Dict[str, str] = {}

    for src in sources:
        if not is_approved_source_url(src.url):
            continue
        url_key = _normalize_url_key(src.url)
        existing_url_key = seen_ids.get(src.source_id)
        target_key = existing_url_key or url_key

        if target_key not in by_url:
            by_url[target_key] = src.model_copy(deep=True)
            seen_ids[src.source_id] = target_key
        else:
            current = by_url[target_key]
            merged_terms = list(dict.fromkeys([*current.canonical_terms, *src.canonical_terms]))
            # Prefer non-fallback primary record or enriched dates when merging
            if current.is_fallback and not src.is_fallback:
                updated = src.model_copy(update={"canonical_terms": merged_terms})
            else:
                updated = current.model_copy(
                    update={
                        "canonical_terms": merged_terms,
                        "publication_date": current.publication_date or src.publication_date,
                        "last_reviewed_date": current.last_reviewed_date or src.last_reviewed_date,
                        "retrieved_at": current.retrieved_at or src.retrieved_at,
                    }
                )
            by_url[target_key] = updated

    return list(by_url.values())


def retrieve_medical_evidence_sources(
    query: str,
    *,
    settings: Settings,
    force_refresh: bool = False,
    include_external: bool = True,
    http_client: Optional[httpx.Client] = None,
) -> SourceRetrievalResult:
    """
    Retrieve authoritative sources combining local curated NIH/MedlinePlus monographs
    and live external adapters with TTL caching and graceful offline fallback.
    """
    clean_q = sanitize_public_medical_query(query)
    local_matches = lookup_sources_for_terms([query, clean_q], include_general_fallback=False)
    external_sources: List[EvidenceSourceMetadata] = []
    provider_notes: List[str] = []
    fallback_active = False
    external_failed = False

    if clean_q and include_external and settings.evidence_external_sources_enabled:
        cache_key = f"ext:{clean_q.lower()}"
        if force_refresh:
            evidence_cache.invalidate(cache_key)
        cached_val, is_stale = evidence_cache.get(cache_key, allow_stale=False)
        if cached_val is not None and not is_stale:
            external_sources = list(cached_val)
        else:
            fetched: List[EvidenceSourceMetadata] = []
            try:
                fetched.extend(
                    fetch_medlineplus_topics(clean_q, settings=settings, http_client=http_client)
                )
            except (EvidenceSourceUnavailableError, EvidenceRateLimitError) as exc:
                external_failed = True
                provider_notes.append(exc.message)

            try:
                fetched.extend(
                    fetch_pubmed_reviews(clean_q, settings=settings, http_client=http_client)
                )
            except (EvidenceSourceUnavailableError, EvidenceRateLimitError) as exc:
                external_failed = True
                provider_notes.append(exc.message)

            if fetched:
                external_sources = deduplicate_and_normalize_sources(fetched)
                evidence_cache.set(cache_key, external_sources, settings.evidence_cache_ttl_seconds)
                for src in external_sources:
                    evidence_cache.set(f"src:{src.source_id}", src, settings.evidence_cache_ttl_seconds)
            elif external_failed:
                stale_val, _ = evidence_cache.get(cache_key, allow_stale=True)
                if stale_val:
                    external_sources = [
                        s.model_copy(update={"availability_status": "cached_fallback", "is_fallback": True})
                        for s in stale_val
                    ]
                    fallback_active = True
                    provider_notes.append("Using cached fallback references while external providers are unreachable.")
                elif local_matches:
                    fallback_active = True
                    provider_notes.append(
                        "External source lookup unavailable; using curated local NIH/MedlinePlus registry."
                    )

    combined = deduplicate_and_normalize_sources([*local_matches, *external_sources])
    if not combined and not external_failed and clean_q:
        # Check general fallback only if query explicitly had no external failure
        general_only = lookup_sources_for_terms([GENERAL_HEALTH_SOURCE.concept], include_general_fallback=True)
        combined = [
            s.model_copy(update={"is_fallback": True})
            for s in general_only
            if s.source_id == GENERAL_HEALTH_SOURCE.id
        ]
        if combined:
            fallback_active = True

    return SourceRetrievalResult(
        sources=combined,
        fallback_active=fallback_active,
        external_failed=external_failed,
        provider_notes=provider_notes,
    )


def get_cached_source_by_id(source_id: str) -> Optional[EvidenceSourceMetadata]:
    cached, _ = evidence_cache.get(f"src:{(source_id or '').strip()}", allow_stale=True)
    if isinstance(cached, EvidenceSourceMetadata):
        return cached
    return None
