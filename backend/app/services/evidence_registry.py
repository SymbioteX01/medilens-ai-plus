"""Authoritative Evidence Source Registry wrapping the curated MediLens knowledge base."""

from typing import Dict, Iterable, List, Optional
from urllib.parse import urlparse

from app.schemas.evidence import (
    EvidenceSourceMetadata,
    SourceAuthorityTier,
)
from app.schemas.report import MedicalSourceRef
from app.services.knowledge_base import (
    GENERAL_HEALTH_SOURCE,
    MEDICAL_KNOWLEDGE_STORE,
    MedicalKnowledgeEntry,
    retrieve_knowledge_for_terms,
)

# Official health & government institution domains allowed in MediLens Evidence Explorer.
APPROVED_INSTITUTION_DOMAINS: tuple[str, ...] = (
    "medlineplus.gov",
    "wsearch.nlm.nih.gov",
    "nih.gov",
    "ncbi.nlm.nih.gov",
    "niddk.nih.gov",
    "cdc.gov",
    "who.int",
    "nhs.uk",
    "icmr.gov.in",
    "mohfw.gov.in",
)


def is_approved_source_url(url: str) -> bool:
    """Return True only if URL uses HTTPS and belongs to an approved medical institution domain."""
    if not url or not url.strip():
        return False
    parsed = urlparse(url.strip())
    if parsed.scheme != "https" or not parsed.netloc:
        return False
    host = parsed.netloc.split(":")[0].lower()
    return any(host == domain or host.endswith(f".{domain}") for domain in APPROVED_INSTITUTION_DOMAINS)


def classify_authority_tier(organization: str, url: str) -> SourceAuthorityTier:
    """Classify the institutional authority tier of an evidence source without inventing weights."""
    host = urlparse(url.strip()).netloc.split(":")[0].lower()
    org_l = organization.lower()
    if host.startswith("pubmed.ncbi.nlm.nih.gov") or "pubmed" in org_l:
        return "peer_reviewed_reference"
    if (
        "nih" in org_l
        or "medlineplus" in org_l
        or "niddk" in org_l
        or "cdc" in org_l
        or host.endswith("nih.gov")
        or host.endswith("medlineplus.gov")
        or host.endswith("cdc.gov")
    ):
        return "government_nih_nlm"
    if (
        "who" in org_l
        or "nhs" in org_l
        or "icmr" in org_l
        or "mohfw" in org_l
        or host.endswith("who.int")
        or host.endswith("nhs.uk")
        or host.endswith(".gov.in")
    ):
        return "national_clinical_guideline"
    return "curated_fallback"


def _merge_entry_into_source(
    grouped: Dict[str, Dict[str, object]], entry: MedicalKnowledgeEntry
) -> None:
    src = entry.source
    summary_parts = [entry.what_it_is, entry.body_role, entry.why_measured]
    summary = " ".join(part.strip() for part in summary_parts if part and part.strip())

    if src.id not in grouped:
        grouped[src.id] = {
            "source_id": src.id,
            "title": src.title,
            "organization": src.organization,
            "authority_tier": classify_authority_tier(src.organization, src.url),
            "url": src.url,
            "concept": src.concept,
            "canonical_terms": [entry.canonical_name],
            "summary": summary or src.title,
            "what_it_is": entry.what_it_is,
            "body_role": entry.body_role,
            "why_measured": entry.why_measured,
            "interpretation_caution": entry.interpretation_caution,
            # Official page revision dates are left None until fetched/verified rather than fabricated.
            "publication_date": None,
            "last_reviewed_date": None,
            "retrieved_at": None,
            "availability_status": "available",
            "is_fallback": False,
            "limitations": entry.interpretation_caution,
        }
    else:
        existing = grouped[src.id]
        terms = existing["canonical_terms"]
        if isinstance(terms, list) and entry.canonical_name not in terms:
            terms.append(entry.canonical_name)


def build_registry_sources() -> List[EvidenceSourceMetadata]:
    """
    Build deduplicated institutional EvidenceSourceMetadata records directly from
    `knowledge_base.py` without duplicating clinical monograph prose.
    """
    grouped: Dict[str, Dict[str, object]] = {}
    for entry in MEDICAL_KNOWLEDGE_STORE.values():
        if not is_approved_source_url(entry.source.url):
            continue
        _merge_entry_into_source(grouped, entry)

    sources = [EvidenceSourceMetadata(**payload) for payload in grouped.values()]

    # Always include the official general lab interpretation source as transparent baseline context.
    if GENERAL_HEALTH_SOURCE.id not in grouped and is_approved_source_url(GENERAL_HEALTH_SOURCE.url):
        sources.append(
            EvidenceSourceMetadata(
                source_id=GENERAL_HEALTH_SOURCE.id,
                title=GENERAL_HEALTH_SOURCE.title,
                organization=GENERAL_HEALTH_SOURCE.organization,
                authority_tier=classify_authority_tier(
                    GENERAL_HEALTH_SOURCE.organization, GENERAL_HEALTH_SOURCE.url
                ),
                url=GENERAL_HEALTH_SOURCE.url,
                concept=GENERAL_HEALTH_SOURCE.concept,
                canonical_terms=[GENERAL_HEALTH_SOURCE.concept],
                summary=(
                    "General guidance on reading reference ranges, laboratory variability, "
                    "and why results require clinician correlation."
                ),
                publication_date=None,
                last_reviewed_date=None,
                retrieved_at=None,
                availability_status="available",
                is_fallback=True,
                limitations="General laboratory literacy resource; does not address a specific analyte or procedure alone.",
            )
        )
    return sources


def get_all_registered_sources() -> List[EvidenceSourceMetadata]:
    """Return all deduplicated institutional sources bundled in the curated fallback registry."""
    return build_registry_sources()


def get_source_by_id(source_id: str) -> Optional[EvidenceSourceMetadata]:
    """Look up a single registered institutional source by its canonical source_id."""
    cleaned = (source_id or "").strip()
    if not cleaned:
        return None
    for src in build_registry_sources():
        if src.source_id == cleaned:
            return src
    return None


def lookup_sources_for_terms(
    terms: Iterable[str], include_general_fallback: bool = True
) -> List[EvidenceSourceMetadata]:
    """
    Resolve concept-specific institutional sources via the existing knowledge base matcher,
    preserving deduplication and official attribution.
    """
    entries = retrieve_knowledge_for_terms([t for t in terms if t and t.strip()])
    by_id = {src.source_id: src for src in build_registry_sources()}
    matched: List[EvidenceSourceMetadata] = []
    seen_ids: set[str] = set()

    for entry in entries:
        meta = by_id.get(entry.source.id)
        if meta and meta.source_id not in seen_ids:
            seen_ids.add(meta.source_id)
            matched.append(meta)

    if include_general_fallback and not matched and GENERAL_HEALTH_SOURCE.id in by_id:
        matched.append(by_id[GENERAL_HEALTH_SOURCE.id])

    return matched


def search_registered_sources(
    query: Optional[str] = None,
    authority_tier: Optional[SourceAuthorityTier] = None,
) -> List[EvidenceSourceMetadata]:
    """Filter registered sources safely across title, organization, concepts, and summaries."""
    sources = build_registry_sources()
    if authority_tier:
        sources = [s for s in sources if s.authority_tier == authority_tier]
    q = (query or "").strip().lower()
    if not q:
        return sources

    filtered: List[EvidenceSourceMetadata] = []
    for src in sources:
        haystack = " ".join(
            [
                src.title,
                src.organization,
                src.concept,
                " ".join(src.canonical_terms),
                src.summary,
            ]
        ).lower()
        if q in haystack:
            filtered.append(src)
    return filtered


def to_legacy_source_ref(meta: EvidenceSourceMetadata) -> MedicalSourceRef:
    """Convert an EvidenceSourceMetadata object back to legacy MedicalSourceRef for compatibility."""
    return MedicalSourceRef(
        id=meta.source_id,
        title=meta.title,
        organization=meta.organization,
        url=meta.url,
        concept=meta.concept,
    )
