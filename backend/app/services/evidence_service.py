"""Service orchestration and ownership-enforced persistence for Medical Evidence Explorer."""

from typing import List, Optional
import uuid

from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.models import Report, SavedEvidenceReference, parse_uuid
from app.schemas.evidence import (
    EvidenceConceptDetailResponse,
    EvidenceSourceMetadata,
    SavedEvidenceCreateRequest,
    SavedEvidenceItem,
)
from app.services.ai_engine import EDUCATIONAL_DISCLAIMER
from app.services.evidence_quality import classify_evidence_quality
from app.services.evidence_registry import (
    get_source_by_id,
    lookup_sources_for_terms,
)
from app.services.evidence_sources import get_cached_source_by_id


def _snapshot_to_source(snapshot: object) -> Optional[EvidenceSourceMetadata]:
    if not isinstance(snapshot, dict) or not snapshot:
        return None
    try:
        return EvidenceSourceMetadata.model_validate(snapshot)
    except ValidationError:
        return None


def saved_row_to_item(row: SavedEvidenceReference) -> SavedEvidenceItem:
    """Serialize a SavedEvidenceReference ORM row into a validated response item."""
    source_meta = _snapshot_to_source(row.source_snapshot) or get_source_by_id(row.source_id)
    return SavedEvidenceItem(
        id=str(row.id),
        report_id=str(row.report_id) if row.report_id else None,
        source_id=row.source_id,
        concept=row.concept,
        claim_text=row.claim_text,
        evidence_quality=row.evidence_quality,  # type: ignore[arg-type]
        notes=row.notes,
        source=source_meta,
        created_at=row.created_at.isoformat(),
    )


def list_saved_evidence(db: Session, user_id: uuid.UUID) -> List[SavedEvidenceItem]:
    """Return all saved evidence references owned by the authenticated user."""
    rows = (
        db.query(SavedEvidenceReference)
        .filter(SavedEvidenceReference.user_id == user_id)
        .order_by(SavedEvidenceReference.created_at.desc())
        .all()
    )
    return [saved_row_to_item(row) for row in rows]


def save_evidence_reference(
    db: Session,
    user_id: uuid.UUID,
    payload: SavedEvidenceCreateRequest,
    *,
    resolved_source: Optional[EvidenceSourceMetadata] = None,
) -> SavedEvidenceItem:
    """
    Persist a user-bookmarked evidence reference after verifying optional report ownership
    and ensuring only verified institutional source metadata is stored.
    """
    report_uuid: Optional[uuid.UUID] = None
    if payload.report_id:
        report_uuid = parse_uuid(payload.report_id, "report_id")
        owned_report = (
            db.query(Report)
            .filter(Report.id == report_uuid, Report.user_id == user_id)
            .first()
        )
        if not owned_report:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Referenced report not found.",
            )

    source_meta = resolved_source or get_source_by_id(payload.source_id)
    if source_meta is None:
        # Look up matching concept source in registry so saved references never hold fabricated links
        concept_matches = lookup_sources_for_terms([payload.concept], include_general_fallback=False)
        source_meta = next((s for s in concept_matches if s.source_id == payload.source_id), None)
    if source_meta is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evidence source could not be verified in the institutional registry.",
        )

    existing = (
        db.query(SavedEvidenceReference)
        .filter(
            SavedEvidenceReference.user_id == user_id,
            SavedEvidenceReference.source_id == payload.source_id,
            SavedEvidenceReference.concept == payload.concept,
            SavedEvidenceReference.report_id == report_uuid,
        )
        .first()
    )
    if existing:
        if payload.notes is not None:
            existing.notes = payload.notes.strip() or None
        if payload.claim_text is not None:
            existing.claim_text = payload.claim_text.strip() or None
        db.commit()
        db.refresh(existing)
        return saved_row_to_item(existing)

    row = SavedEvidenceReference(
        user_id=user_id,
        report_id=report_uuid,
        source_id=payload.source_id.strip(),
        concept=payload.concept.strip(),
        claim_text=payload.claim_text.strip() if payload.claim_text else None,
        evidence_quality=payload.evidence_quality,
        notes=payload.notes.strip() if payload.notes else None,
        source_snapshot=source_meta.model_dump(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return saved_row_to_item(row)


def delete_saved_evidence(db: Session, user_id: uuid.UUID, saved_id: str) -> None:
    sid = parse_uuid(saved_id, "evidence_id")
    row = (
        db.query(SavedEvidenceReference)
        .filter(
            SavedEvidenceReference.id == sid,
            SavedEvidenceReference.user_id == user_id,
        )
        .first()
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Saved evidence reference not found.",
        )
    db.delete(row)
    db.commit()


def get_source_detail(
    source_id: str, settings: Settings
) -> EvidenceConceptDetailResponse:
    src = get_source_by_id(source_id) or get_cached_source_by_id(source_id)
    if src is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Evidence source not found.",
        )
    assessment = classify_evidence_quality([src], direct_concept_match=not src.is_fallback)
    return EvidenceConceptDetailResponse(
        concept=src.concept,
        title=src.title,
        quality_label=assessment.quality_label,
        quality_rationale=assessment.rationale,
        sources=[src],
        limitations=src.limitations or "Educational institutional reference only; consult a doctor for medical advice.",
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )
