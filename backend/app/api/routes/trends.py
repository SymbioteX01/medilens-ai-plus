from collections import defaultdict
from typing import Dict, List, Set

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_llm_client
from app.core.config import SUPPORTED_LANGUAGES, Settings, get_settings
from app.core.rate_limit import rate_limiter
from app.db.base import get_db
from app.db.models import ExtractedMeasurement, Profile, Report, ReportExplanation, parse_uuid
from app.schemas.trend import (
    BiomarkerCatalogResponse,
    BiomarkerTrendResponse,
    HealthTimelineResponse,
    TrendCompareRequest,
    TrendCompareResponse,
    TrendExplainRequest,
    TrendExplainResponse,
)
from app.services.ai_engine import LLMClient, generate_trend_explanation
from app.services.trend_service import (
    build_biomarker_catalog,
    build_biomarker_trend,
    build_health_timeline,
    compare_two_reports,
    prepare_verified_trend_context,
)

router = APIRouter(prefix="/api/trends", tags=["trends"])


def _load_user_reports_and_measurements(
    db: Session, user_id
) -> tuple[List[Report], Dict[str, List[ExtractedMeasurement]], Set[str]]:
    reports = (
        db.query(Report)
        .filter(Report.user_id == user_id)
        .order_by(Report.created_at.asc())
        .all()
    )
    if not reports:
        return [], {}, set()

    report_ids = [r.id for r in reports]
    measurements = (
        db.query(ExtractedMeasurement)
        .filter(
            ExtractedMeasurement.user_id == user_id,
            ExtractedMeasurement.report_id.in_(report_ids),
        )
        .all()
    )
    by_report: Dict[str, List[ExtractedMeasurement]] = defaultdict(list)
    for m in measurements:
        by_report[str(m.report_id)].append(m)

    explained_rows = (
        db.query(ReportExplanation.report_id)
        .filter(
            ReportExplanation.user_id == user_id,
            ReportExplanation.report_id.in_(report_ids),
        )
        .distinct()
        .all()
    )
    explained_ids = {str(row[0]) for row in explained_rows}
    return reports, by_report, explained_ids


@router.get("/timeline", response_model=HealthTimelineResponse)
def get_health_timeline(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reports, by_report, explained_ids = _load_user_reports_and_measurements(db, current_user.id)
    return build_health_timeline(reports, by_report, explained_ids)


@router.get("/biomarkers", response_model=BiomarkerCatalogResponse)
def list_biomarkers(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reports, by_report, _ = _load_user_reports_and_measurements(db, current_user.id)
    return build_biomarker_catalog(reports, by_report)


@router.get("/biomarkers/{canonical_name}", response_model=BiomarkerTrendResponse)
def get_biomarker_trend(
    canonical_name: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reports, by_report, _ = _load_user_reports_and_measurements(db, current_user.id)
    return build_biomarker_trend(canonical_name, reports, by_report)


@router.post("/compare", response_model=TrendCompareResponse)
def compare_authorized_reports(
    payload: TrendCompareRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rid_a = parse_uuid(payload.report_id_a, "report_id_a")
    rid_b = parse_uuid(payload.report_id_b, "report_id_b")
    if rid_a == rid_b:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please select two different reports to compare.",
        )

    rep_a = (
        db.query(Report)
        .filter(Report.id == rid_a, Report.user_id == current_user.id)
        .first()
    )
    rep_b = (
        db.query(Report)
        .filter(Report.id == rid_b, Report.user_id == current_user.id)
        .first()
    )
    if not rep_a or not rep_b:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Medical report not found.",
        )

    meas_a = (
        db.query(ExtractedMeasurement)
        .filter(
            ExtractedMeasurement.report_id == rep_a.id,
            ExtractedMeasurement.user_id == current_user.id,
        )
        .all()
    )
    meas_b = (
        db.query(ExtractedMeasurement)
        .filter(
            ExtractedMeasurement.report_id == rep_b.id,
            ExtractedMeasurement.user_id == current_user.id,
        )
        .all()
    )
    has_exp_a = (
        db.query(ReportExplanation)
        .filter(
            ReportExplanation.report_id == rep_a.id,
            ReportExplanation.user_id == current_user.id,
        )
        .count()
        > 0
    )
    has_exp_b = (
        db.query(ReportExplanation)
        .filter(
            ReportExplanation.report_id == rep_b.id,
            ReportExplanation.user_id == current_user.id,
        )
        .count()
        > 0
    )

    return compare_two_reports(rep_a, meas_a, has_exp_a, rep_b, meas_b, has_exp_b)


@router.post("/explain", response_model=TrendExplainResponse)
def explain_health_trends(
    payload: TrendExplainRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    llm: LLMClient = Depends(get_llm_client),
):
    if payload.language not in SUPPORTED_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported language code.",
        )

    reports, by_report, _ = _load_user_reports_and_measurements(db, current_user.id)

    scope = "overview"
    if payload.canonical_name and payload.canonical_name.strip():
        scope = "biomarker"
    elif payload.report_ids:
        scope = "comparison"

    if payload.report_ids:
        unique_ids = [parse_uuid(rid, "report_id") for rid in dict.fromkeys(payload.report_ids)]
        owned_map = {r.id: r for r in reports}
        selected_reports: List[Report] = []
        for rid in unique_ids:
            rep = owned_map.get(rid)
            if not rep:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Medical report not found.",
                )
            selected_reports.append(rep)
        reports = selected_reports

    verified_series, excluded_notes, incompatible_notes, missing_dates_count = (
        prepare_verified_trend_context(reports, by_report, payload.canonical_name)
    )

    if verified_series:
        rate_limiter.check(f"ai:{current_user.id}", settings.rate_limit_ai_per_hour)

    return generate_trend_explanation(
        scope=scope,
        canonical_name=payload.canonical_name.strip() if payload.canonical_name else None,
        verified_series=verified_series,
        excluded_unverified_notes=excluded_notes,
        incompatible_notes=incompatible_notes,
        missing_dates_count=missing_dates_count,
        language=payload.language,
        llm=llm,
    )
