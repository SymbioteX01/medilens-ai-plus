from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import SUPPORTED_LANGUAGES, Settings, get_settings
from app.core.rate_limit import rate_limiter
from app.db.base import get_db
from app.db.models import ExtractedMeasurement, Profile, Report, ReportExplanation, parse_uuid
from app.schemas.auth import MessageResponse
from app.schemas.evidence import (
    EvidenceClaim,
    EvidenceConceptDetailResponse,
    EvidenceExploreResponse,
    EvidenceQualityRulesResponse,
    ReportEvidenceResponse,
    SavedEvidenceCreateRequest,
    SavedEvidenceItem,
    SourceAuthorityTier,
)
from app.services.ai_engine import EDUCATIONAL_DISCLAIMER
from app.services.evidence_mapper import build_report_evidence
from app.services.evidence_quality import (
    EVIDENCE_QUALITY_METHODOLOGY_NOTE,
    describe_quality_classification_rules,
)
from app.services.evidence_registry import (
    lookup_sources_for_terms,
    search_registered_sources,
)
from app.services.evidence_service import (
    delete_saved_evidence,
    get_source_detail,
    list_saved_evidence,
    save_evidence_reference,
)
from app.services.evidence_sources import retrieve_medical_evidence_sources

router = APIRouter(prefix="/api/evidence", tags=["evidence"])


def _get_owned_report_with_details(
    db: Session, report_id: str, user_id, language: str
) -> tuple[Report, List[ExtractedMeasurement], Optional[ReportExplanation]]:
    rid = parse_uuid(report_id, "report_id")
    report = (
        db.query(Report)
        .filter(Report.id == rid, Report.user_id == user_id)
        .first()
    )
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medical report not found.",
        )

    measurements = (
        db.query(ExtractedMeasurement)
        .filter(ExtractedMeasurement.report_id == report.id)
        .all()
    )
    explanation = (
        db.query(ReportExplanation)
        .filter(
            ReportExplanation.report_id == report.id,
            ReportExplanation.language == language,
        )
        .first()
    )
    if not explanation:
        explanation = (
            db.query(ReportExplanation)
            .filter(ReportExplanation.report_id == report.id)
            .order_by(ReportExplanation.created_at.desc())
            .first()
        )
    return report, measurements, explanation


@router.get("/rules", response_model=EvidenceQualityRulesResponse)
def get_quality_rules(
    _current_user: Profile = Depends(get_current_user),
):
    return EvidenceQualityRulesResponse(
        rules=describe_quality_classification_rules(),
        methodology_note=EVIDENCE_QUALITY_METHODOLOGY_NOTE,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )


@router.get("/sources", response_model=EvidenceExploreResponse)
def list_evidence_sources(
    q: Optional[str] = Query(default=None, max_length=120),
    authority_tier: Optional[SourceAuthorityTier] = Query(default=None),
    _current_user: Profile = Depends(get_current_user),
):
    sources = search_registered_sources(query=q, authority_tier=authority_tier)
    return EvidenceExploreResponse(
        query=q,
        total_sources=len(sources),
        sources=sources,
        quality_rules=describe_quality_classification_rules(),
        fallback_active=False,
        availability_note=None,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )


@router.get("/search", response_model=EvidenceExploreResponse)
def search_evidence_sources(
    q: str = Query(min_length=1, max_length=120),
    authority_tier: Optional[SourceAuthorityTier] = Query(default=None),
    include_external: bool = Query(default=True),
    force_refresh: bool = Query(default=False),
    current_user: Profile = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    if include_external:
        rate_limiter.check(f"evidence:{current_user.id}", settings.rate_limit_evidence_per_hour)

    retrieval = retrieve_medical_evidence_sources(
        q,
        settings=settings,
        force_refresh=force_refresh,
        include_external=include_external,
    )
    results = retrieval.sources
    if authority_tier:
        results = [s for s in results if s.authority_tier == authority_tier]

    availability_note = " ".join(retrieval.provider_notes) if retrieval.provider_notes else None
    return EvidenceExploreResponse(
        query=q,
        total_sources=len(results),
        sources=results,
        quality_rules=describe_quality_classification_rules(),
        fallback_active=retrieval.fallback_active,
        availability_note=availability_note,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )


@router.get("/sources/{source_id}", response_model=EvidenceConceptDetailResponse)
def read_evidence_source(
    source_id: str,
    _current_user: Profile = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
):
    return get_source_detail(source_id, settings)


@router.get("/saved", response_model=List[SavedEvidenceItem])
def get_saved_evidence_references(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return list_saved_evidence(db, current_user.id)


@router.post("/saved", response_model=SavedEvidenceItem, status_code=status.HTTP_201_CREATED)
def create_saved_evidence_reference(
    payload: SavedEvidenceCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    # Resolve either from curated registry or fresh/cached external search if saving an external PMID/topic
    candidate_sources = lookup_sources_for_terms([payload.concept], include_general_fallback=True)
    matched = next((s for s in candidate_sources if s.source_id == payload.source_id), None)
    if matched is None and payload.source_id.startswith(("medlineplus-ext-", "pubmed-")):
        retrieval = retrieve_medical_evidence_sources(
            payload.concept,
            settings=settings,
            include_external=False,
        )
        matched = next((s for s in retrieval.sources if s.source_id == payload.source_id), None)
        if matched is None and settings.evidence_external_sources_enabled:
            retrieval = retrieve_medical_evidence_sources(
                payload.concept,
                settings=settings,
                include_external=True,
            )
            matched = next((s for s in retrieval.sources if s.source_id == payload.source_id), None)

    return save_evidence_reference(db, current_user.id, payload, resolved_source=matched)


@router.delete("/saved/{evidence_id}", response_model=MessageResponse)
def remove_saved_evidence_reference(
    evidence_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    delete_saved_evidence(db, current_user.id, evidence_id)
    return MessageResponse(message="Saved evidence reference removed.")


@router.get("/reports/{report_id}", response_model=ReportEvidenceResponse)
def get_report_evidence(
    report_id: str,
    language: str = Query(default="en"),
    include_external: bool = Query(default=False),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported language code.",
        )
    report, measurements, explanation = _get_owned_report_with_details(
        db, report_id, current_user.id, language
    )
    return build_report_evidence(
        report,
        measurements,
        explanation,
        language=language,
        settings=settings,
        include_external=include_external,
        force_refresh=False,
    )


@router.post("/reports/{report_id}/refresh", response_model=ReportEvidenceResponse)
def refresh_report_evidence(
    report_id: str,
    language: str = Query(default="en"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported language code.",
        )
    rate_limiter.check(f"evidence:{current_user.id}", settings.rate_limit_evidence_per_hour)
    report, measurements, explanation = _get_owned_report_with_details(
        db, report_id, current_user.id, language
    )
    return build_report_evidence(
        report,
        measurements,
        explanation,
        language=language,
        settings=settings,
        include_external=True,
        force_refresh=True,
    )


@router.get("/claims/{claim_id}", response_model=EvidenceClaim)
def get_claim_evidence_detail(
    claim_id: str,
    report_id: str = Query(min_length=1),
    language: str = Query(default="en"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
):
    if language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported language code.",
        )
    report, measurements, explanation = _get_owned_report_with_details(
        db, report_id, current_user.id, language
    )
    mapped = build_report_evidence(
        report,
        measurements,
        explanation,
        language=language,
        settings=settings,
        include_external=False,
    )
    claim = next((c for c in mapped.claims if c.claim_id == claim_id), None)
    if not claim:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evidence claim not found for this report.",
        )
    return claim
