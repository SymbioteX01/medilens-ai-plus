import uuid
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, get_llm_client, get_storage
from app.core.config import SUPPORTED_LANGUAGES, Settings, get_settings
from app.core.rate_limit import rate_limiter
from app.db.base import get_db
from app.db.models import ExtractedMeasurement, Profile, Report, ReportExplanation, parse_uuid
from app.db.storage import StorageBackend
from app.schemas.auth import MessageResponse
from app.schemas.report import (
    CompareReportsRequest,
    ComparisonResponse,
    ExplainReportRequest,
    ExplainTermRequest,
    ExplainTermResponse,
    ExtractedMeasurementResponse,
    MedicalReportDetail,
    MedicalReportSummary,
    ReportExplanationResponse,
)
from app.services.ai_engine import (
    EDUCATIONAL_DISCLAIMER,
    LLMClient,
    generate_comparison_summary,
    generate_explain_anything,
    generate_report_explanation,
)
from app.services.comparison_service import build_report_comparison
from app.services.document_processor import (
    ALLOWED_MIME_BY_EXT,
    extract_document_text,
    validate_uploaded_document,
)
from app.services.medical_extractor import extract_structured_medical_data
from app.services.pdf_export import generate_explanation_pdf

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _get_owned_report(db: Session, report_id: str | uuid.UUID, user_id: uuid.UUID) -> Report:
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
    return report


def _measurement_to_response(m: ExtractedMeasurement) -> ExtractedMeasurementResponse:
    return ExtractedMeasurementResponse(
        id=str(m.id),
        test_name=m.test_name,
        canonical_name=m.canonical_name,
        measured_value_raw=m.measured_value_raw,
        measured_value_num=m.measured_value_num,
        unit=m.unit,
        reference_range_raw=m.reference_range_raw,
        ref_low=m.ref_low,
        ref_high=m.ref_high,
        abnormality_flag=m.abnormality_flag,
        report_flag_raw=m.report_flag_raw,
        confidence=m.confidence,
        is_uncertain=m.is_uncertain,
    )


def _explanation_to_response(exp: ReportExplanation) -> ReportExplanationResponse:
    return ReportExplanationResponse(
        id=str(exp.id),
        report_id=str(exp.report_id),
        language=exp.language,
        summary=exp.summary,
        key_takeaways=exp.key_takeaways,
        measurement_notes=exp.measurement_notes,
        questions_for_doctor=exp.questions_for_doctor,
        limitations_and_uncertainty=exp.limitations_and_uncertainty,
        disclaimer=exp.disclaimer,
        sources=exp.sources,
        created_at=exp.created_at.isoformat(),
    )


@router.get("", response_model=List[MedicalReportSummary])
def list_reports(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    reports = (
        db.query(Report)
        .filter(Report.user_id == current_user.id)
        .order_by(Report.created_at.desc())
        .all()
    )
    results: List[MedicalReportSummary] = []
    for r in reports:
        m_count = db.query(ExtractedMeasurement).filter(ExtractedMeasurement.report_id == r.id).count()
        has_exp = db.query(ReportExplanation).filter(ReportExplanation.report_id == r.id).count() > 0
        results.append(
            MedicalReportSummary(
                id=str(r.id),
                title=r.title,
                file_name=r.file_name,
                file_type=r.file_type,
                report_date=r.report_date,
                extraction_confidence=r.extraction_confidence,
                extraction_status=r.extraction_status,
                measurements_count=m_count,
                has_explanation=has_exp,
                created_at=r.created_at.isoformat(),
            )
        )
    return results


@router.post("/upload", response_model=MedicalReportDetail)
async def upload_report(
    file: UploadFile = File(...),
    title: Optional[str] = Form(default=None),
    report_date: Optional[str] = Form(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    storage: StorageBackend = Depends(get_storage),
):
    rate_limiter.check(f"upload:{current_user.id}", settings.rate_limit_uploads_per_hour)

    content = await file.read()
    filename = file.filename or "report"
    ext, mime_type = validate_uploaded_document(filename, content, settings)

    extraction_out = extract_document_text(ext, mime_type, content)
    if extraction_out.extracted_text.strip():
        duplicate = (
            db.query(Report)
            .filter(
                Report.user_id == current_user.id,
                Report.file_size_bytes == len(content),
                Report.raw_extracted_text == extraction_out.extracted_text,
            )
            .first()
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"This exact report already exists in your history ('{duplicate.title}').",
            )

    structured = extract_structured_medical_data(
        extraction_out.extracted_text,
        extraction_out.ocr_confidence,
        extraction_out.warnings,
    )

    report_id = uuid.uuid4()
    storage_path = f"{current_user.id}/{report_id}.{ext}"
    storage.upload_bytes(storage_path, content, mime_type)

    clean_title = (title or filename.rsplit(".", 1)[0] or "Medical Report").strip()[:255]
    final_date = (report_date or "").strip() or structured.report_date

    report = Report(
        id=report_id,
        user_id=current_user.id,
        title=clean_title,
        file_name=filename[:255],
        file_type=ext,
        storage_path=storage_path,
        file_size_bytes=len(content),
        report_date=final_date,
        patient_label=structured.patient_label,
        raw_extracted_text=extraction_out.extracted_text,
        extraction_confidence=structured.overall_confidence,
        extraction_status=structured.extraction_status,
        uncertainty_reasons=structured.uncertainty_reasons,
    )
    db.add(report)
    db.flush()

    created_measurements: List[ExtractedMeasurement] = []
    for cand in structured.measurements:
        m_row = ExtractedMeasurement(
            report_id=report.id,
            user_id=current_user.id,
            test_name=cand.test_name,
            canonical_name=cand.canonical_name,
            measured_value_raw=cand.measured_value_raw,
            measured_value_num=cand.measured_value_num,
            unit=cand.unit,
            reference_range_raw=cand.reference_range_raw,
            ref_low=cand.ref_low,
            ref_high=cand.ref_high,
            abnormality_flag=cand.abnormality_flag,
            report_flag_raw=cand.report_flag_raw,
            confidence=cand.confidence,
            is_uncertain=cand.is_uncertain,
        )
        db.add(m_row)
        created_measurements.append(m_row)

    db.commit()
    db.refresh(report)
    for m_row in created_measurements:
        db.refresh(m_row)

    return MedicalReportDetail(
        id=str(report.id),
        title=report.title,
        file_name=report.file_name,
        file_type=report.file_type,
        report_date=report.report_date,
        extraction_confidence=report.extraction_confidence,
        extraction_status=report.extraction_status,
        measurements_count=len(created_measurements),
        has_explanation=False,
        created_at=report.created_at.isoformat(),
        patient_label=report.patient_label,
        raw_extracted_text=report.raw_extracted_text,
        uncertainty_reasons=report.uncertainty_reasons,
        measurements=[_measurement_to_response(m) for m in created_measurements],
        explanation=None,
    )


@router.post("/compare", response_model=ComparisonResponse)
def compare_reports(
    payload: CompareReportsRequest,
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

    unique_ids = [parse_uuid(rid, "report_id") for rid in dict.fromkeys(payload.report_ids)]
    reports = (
        db.query(Report)
        .filter(Report.id.in_(unique_ids), Report.user_id == current_user.id)
        .all()
    )
    if len(reports) < 2:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="At least two owned reports are required for comparison.",
        )

    measurements_by_report: Dict[str, List[ExtractedMeasurement]] = {}
    for rep in reports:
        measurements_by_report[str(rep.id)] = (
            db.query(ExtractedMeasurement)
            .filter(ExtractedMeasurement.report_id == rep.id)
            .all()
        )

    comparable_series, non_comparable_notes = build_report_comparison(
        reports, measurements_by_report
    )

    ai_summary: Optional[str] = None
    ai_error: Optional[str] = None
    if payload.include_ai_summary and comparable_series:
        rate_limiter.check(f"ai:{current_user.id}", settings.rate_limit_ai_per_hour)
        series_lines = []
        for s in comparable_series:
            pts_str = "; ".join(
                f"{p.report_date}: {p.measured_value_raw} {p.unit}" for p in s.points
            )
            series_lines.append(f"- {s.display_name} ({s.unit}): {pts_str} [{s.delta_summary}]")
        try:
            ai_summary = generate_comparison_summary(
                "\n".join(series_lines), non_comparable_notes, payload.language, llm
            )
        except HTTPException as exc:
            ai_error = str(exc.detail)

    return ComparisonResponse(
        comparable_series=comparable_series,
        non_comparable_notes=non_comparable_notes,
        ai_summary=ai_summary,
        ai_error=ai_error,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )


@router.get("/{report_id}", response_model=MedicalReportDetail)
def get_report(
    report_id: str,
    language: str = Query(default="en"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = _get_owned_report(db, report_id, current_user.id)
    measurements = (
        db.query(ExtractedMeasurement)
        .filter(ExtractedMeasurement.report_id == report.id)
        .all()
    )
    explanation = (
        db.query(ReportExplanation)
        .filter(ReportExplanation.report_id == report.id, ReportExplanation.language == language)
        .first()
    )
    if not explanation:
        explanation = (
            db.query(ReportExplanation)
            .filter(ReportExplanation.report_id == report.id)
            .order_by(ReportExplanation.created_at.desc())
            .first()
        )

    return MedicalReportDetail(
        id=str(report.id),
        title=report.title,
        file_name=report.file_name,
        file_type=report.file_type,
        report_date=report.report_date,
        extraction_confidence=report.extraction_confidence,
        extraction_status=report.extraction_status,
        measurements_count=len(measurements),
        has_explanation=explanation is not None,
        created_at=report.created_at.isoformat(),
        patient_label=report.patient_label,
        raw_extracted_text=report.raw_extracted_text,
        uncertainty_reasons=report.uncertainty_reasons,
        measurements=[_measurement_to_response(m) for m in measurements],
        explanation=_explanation_to_response(explanation) if explanation else None,
    )


@router.get("/{report_id}/file")
def get_report_file(
    report_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
):
    report = _get_owned_report(db, report_id, current_user.id)
    data = storage.download_bytes(report.storage_path)
    media_type = ALLOWED_MIME_BY_EXT.get(report.file_type.lower(), "application/octet-stream")
    return Response(
        content=data,
        media_type=media_type,
        headers={"Content-Disposition": f'inline; filename="{report.file_name}"'},
    )


@router.post("/{report_id}/explain", response_model=ReportExplanationResponse)
def explain_report(
    report_id: str,
    payload: ExplainReportRequest,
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

    report = _get_owned_report(db, report_id, current_user.id)
    existing = (
        db.query(ReportExplanation)
        .filter(
            ReportExplanation.report_id == report.id,
            ReportExplanation.language == payload.language,
        )
        .first()
    )
    if existing:
        return _explanation_to_response(existing)

    rate_limiter.check(f"ai:{current_user.id}", settings.rate_limit_ai_per_hour)
    measurements = (
        db.query(ExtractedMeasurement)
        .filter(ExtractedMeasurement.report_id == report.id)
        .all()
    )
    generated = generate_report_explanation(report, measurements, payload.language, llm)

    exp = ReportExplanation(
        report_id=report.id,
        user_id=current_user.id,
        language=payload.language,
        summary=generated["summary"],
        key_takeaways=generated["key_takeaways"],
        measurement_notes=generated["measurement_notes"],
        questions_for_doctor=generated["questions_for_doctor"],
        limitations_and_uncertainty=generated["limitations_and_uncertainty"],
        disclaimer=generated["disclaimer"],
        sources=generated["sources"],
    )
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return _explanation_to_response(exp)


@router.post("/{report_id}/explain-term", response_model=ExplainTermResponse)
def explain_term(
    report_id: str,
    payload: ExplainTermRequest,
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

    report = _get_owned_report(db, report_id, current_user.id)
    rate_limiter.check(f"ai:{current_user.id}", settings.rate_limit_ai_per_hour)

    measurement: Optional[ExtractedMeasurement] = None
    if payload.measurement_id:
        mid = parse_uuid(payload.measurement_id, "measurement_id")
        measurement = (
            db.query(ExtractedMeasurement)
            .filter(
                ExtractedMeasurement.id == mid,
                ExtractedMeasurement.report_id == report.id,
            )
            .first()
        )
    if not measurement:
        measurement = (
            db.query(ExtractedMeasurement)
            .filter(
                ExtractedMeasurement.report_id == report.id,
                ExtractedMeasurement.test_name.ilike(f"%{payload.term}%"),
            )
            .first()
        )

    return generate_explain_anything(payload.term, measurement, report, payload.language, llm)


@router.get("/{report_id}/export-pdf")
def export_report_pdf(
    report_id: str,
    language: str = Query(default="en"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = _get_owned_report(db, report_id, current_user.id)
    measurements = (
        db.query(ExtractedMeasurement)
        .filter(ExtractedMeasurement.report_id == report.id)
        .all()
    )
    explanation = (
        db.query(ReportExplanation)
        .filter(ReportExplanation.report_id == report.id, ReportExplanation.language == language)
        .first()
    )
    if not explanation:
        explanation = (
            db.query(ReportExplanation)
            .filter(ReportExplanation.report_id == report.id)
            .order_by(ReportExplanation.created_at.desc())
            .first()
        )

    pdf_bytes = generate_explanation_pdf(report, measurements, explanation, language)
    safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in report.title)[:50]
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="MediLens_{safe_name}_{language}.pdf"'
        },
    )


@router.delete("/{report_id}", response_model=MessageResponse)
def delete_report(
    report_id: str,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: StorageBackend = Depends(get_storage),
):
    report = _get_owned_report(db, report_id, current_user.id)
    try:
        storage.delete_object(report.storage_path)
    except Exception:
        pass
    db.delete(report)
    db.commit()
    return MessageResponse(message="Report deleted permanently.")
