import logging
import uuid
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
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
    ExtractedSectionResponse,
    MedicalReportDetail,
    MedicalReportSummary,
    ReportExplanationResponse,
    VerifyReportFieldsRequest,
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
from app.services.evidence_mapper import build_report_evidence
from app.services.medical_extractor import (
    _to_float,
    canonicalize_test_name,
    compute_abnormality_flag,
    extract_structured_medical_data,
    parse_reference_range_bounds,
)
from app.services.pdf_export import generate_explanation_pdf

router = APIRouter(prefix="/api/reports", tags=["reports"])
logger = logging.getLogger(__name__)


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
        original_text=getattr(m, "original_text", None),
        page_number=getattr(m, "page_number", 1) or 1,
        verification_status=getattr(m, "verification_status", "needs_review") or "needs_review",
        confidence=m.confidence,
        is_uncertain=m.is_uncertain,
    )


def _sections_to_response(raw_sections: Optional[list]) -> List[ExtractedSectionResponse]:
    out: List[ExtractedSectionResponse] = []
    for sec in (raw_sections or []):
        if not isinstance(sec, dict):
            continue
        out.append(
            ExtractedSectionResponse(
                id=str(sec.get("id", "")),
                section_key=str(sec.get("section_key", "findings")),
                section_label=str(sec.get("section_label", "Findings")),
                extracted_value=str(sec.get("extracted_value", "")),
                original_text=str(sec.get("original_text", "")),
                confidence=float(sec.get("confidence", 0.0)),
                page_number=int(sec.get("page_number", 1) or 1),
                verification_status=str(sec.get("verification_status", "needs_review")),
                is_uncertain=bool(sec.get("is_uncertain", False)),
                uncertainty_reason=sec.get("uncertainty_reason"),
                clinical_terms=[str(t) for t in (sec.get("clinical_terms") or [])],
            )
        )
    return out


def _explanation_to_response(exp: ReportExplanation) -> ReportExplanationResponse:
    return ReportExplanationResponse(
        id=str(exp.id),
        report_id=str(exp.report_id),
        language=exp.language,
        summary=exp.summary,
        key_takeaways=exp.key_takeaways,
        measurement_notes=exp.measurement_notes,
        section_notes=getattr(exp, "section_notes", None) or [],
        terminology_glossary=getattr(exp, "terminology_glossary", None) or [],
        questions_for_doctor=exp.questions_for_doctor,
        limitations_and_uncertainty=exp.limitations_and_uncertainty,
        disclaimer=exp.disclaimer,
        sources=exp.sources,
        created_at=exp.created_at.isoformat(),
    )


def _report_to_detail(
    report: Report,
    measurements: List[ExtractedMeasurement],
    explanation: Optional[ReportExplanation],
) -> MedicalReportDetail:
    sections_resp = _sections_to_response(getattr(report, "structured_sections", None))
    return MedicalReportDetail(
        id=str(report.id),
        title=report.title,
        file_name=report.file_name,
        file_type=report.file_type,
        document_type=getattr(report, "document_type", "unknown") or "unknown",
        report_category=getattr(report, "report_category", "other_clinical") or "other_clinical",
        report_category_label=getattr(report, "report_category_label", None),
        page_count=getattr(report, "page_count", 1) or 1,
        report_date=report.report_date,
        extraction_confidence=report.extraction_confidence,
        extraction_status=report.extraction_status,
        measurements_count=len(measurements),
        sections_count=len(sections_resp),
        has_explanation=explanation is not None,
        created_at=report.created_at.isoformat(),
        patient_label=report.patient_label,
        raw_extracted_text=report.raw_extracted_text,
        uncertainty_reasons=report.uncertainty_reasons,
        document_metadata=getattr(report, "document_metadata", None) or {},
        structured_sections=sections_resp,
        measurements=[_measurement_to_response(m) for m in measurements],
        explanation=_explanation_to_response(explanation) if explanation else None,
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
        sections_list = getattr(r, "structured_sections", None) or []
        results.append(
            MedicalReportSummary(
                id=str(r.id),
                title=r.title,
                file_name=r.file_name,
                file_type=r.file_type,
                document_type=getattr(r, "document_type", "unknown") or "unknown",
                report_category=getattr(r, "report_category", "other_clinical") or "other_clinical",
                report_category_label=getattr(r, "report_category_label", None),
                page_count=getattr(r, "page_count", 1) or 1,
                report_date=r.report_date,
                extraction_confidence=r.extraction_confidence,
                extraction_status=r.extraction_status,
                measurements_count=m_count,
                sections_count=len(sections_list),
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
    filename = (file.filename or "").strip()
    ext, mime_type = validate_uploaded_document(
        filename, content, settings, content_type=file.content_type
    )
    safe_filename = (filename if "." in filename else f"{filename or 'report'}.{ext}")[:255]

    try:
        extraction_out = await run_in_threadpool(extract_document_text, ext, mime_type, content)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("OCR/text extraction failed for %s (%s)", safe_filename, mime_type)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Could not complete OCR processing for this scanned document. Please try a clearer image or fewer pages.",
        ) from exc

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

    clean_title = (title or safe_filename.rsplit(".", 1)[0] or "Medical Report").strip()[:255]
    structured = extract_structured_medical_data(
        extraction_out.extracted_text,
        extraction_out.ocr_confidence,
        extraction_out.warnings,
        lines=extraction_out.lines,
        title=clean_title,
    )

    report_id = uuid.uuid4()
    storage_path = f"{current_user.id}/{report_id}.{ext}"
    storage.upload_bytes(storage_path, content, mime_type)

    final_date = (report_date or "").strip() or structured.report_date
    doc_meta = {
        "extraction_method": extraction_out.extraction_method,
        "pages": [p.to_dict() for p in extraction_out.pages_meta],
        "clinical_metadata": structured.clinical_metadata,
    }
    sections_dicts = [sec.to_dict() for sec in structured.structured_sections]

    report = Report(
        id=report_id,
        user_id=current_user.id,
        title=clean_title,
        file_name=safe_filename,
        file_type=ext,
        document_type=extraction_out.document_type,
        report_category=structured.report_category,
        report_category_label=structured.report_category_label,
        page_count=extraction_out.page_count,
        storage_path=storage_path,
        file_size_bytes=len(content),
        report_date=final_date,
        patient_label=structured.patient_label,
        raw_extracted_text=extraction_out.extracted_text,
        extraction_confidence=structured.overall_confidence,
        extraction_status=structured.extraction_status,
        uncertainty_reasons=structured.uncertainty_reasons,
        document_metadata=doc_meta,
        structured_sections=sections_dicts,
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
            original_text=cand.original_text,
            page_number=cand.page_number,
            verification_status=cand.verification_status,
            confidence=cand.confidence,
            is_uncertain=cand.is_uncertain,
        )
        db.add(m_row)
        created_measurements.append(m_row)

    db.commit()
    db.refresh(report)
    for m_row in created_measurements:
        db.refresh(m_row)

    return _report_to_detail(report, created_measurements, None)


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

    return _report_to_detail(report, measurements, explanation)


@router.patch("/{report_id}/fields", response_model=MedicalReportDetail)
def verify_and_correct_report_fields(
    report_id: str,
    payload: VerifyReportFieldsRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = _get_owned_report(db, report_id, current_user.id)
    measurements = (
        db.query(ExtractedMeasurement)
        .filter(ExtractedMeasurement.report_id == report.id)
        .all()
    )

    if payload.report_date is not None:
        report.report_date = payload.report_date.strip() or None

    # Update structured sections while preserving original_text verbatim
    existing_sections = [dict(s) for s in (getattr(report, "structured_sections", None) or []) if isinstance(s, dict)]
    sec_by_id = {str(s.get("id", "")): s for s in existing_sections}
    for upd in payload.sections:
        sec = sec_by_id.get(upd.id)
        if not sec:
            continue
        cleaned_val = upd.extracted_value.strip()
        changed = cleaned_val != str(sec.get("extracted_value", "")).strip()
        sec["extracted_value"] = cleaned_val
        if upd.confirm_verified or changed:
            sec["verification_status"] = "user_corrected" if changed else "verified"
            sec["is_uncertain"] = False
            sec["uncertainty_reason"] = None
            if changed:
                sec["confidence"] = max(float(sec.get("confidence", 0.0)), 0.95)
            else:
                sec["confidence"] = max(float(sec.get("confidence", 0.0)), 0.90)
    report.structured_sections = existing_sections

    # Update measurements while preserving original_text verbatim
    meas_by_id = {str(m.id): m for m in measurements}
    for m_upd in payload.measurements:
        m_row = meas_by_id.get(m_upd.id)
        if not m_row:
            continue
        changed = False
        if m_upd.test_name is not None and m_upd.test_name.strip() != m_row.test_name:
            m_row.test_name = m_upd.test_name.strip()
            m_row.canonical_name = canonicalize_test_name(m_row.test_name)
            changed = True
        if m_upd.measured_value_raw is not None and m_upd.measured_value_raw.strip() != m_row.measured_value_raw:
            m_row.measured_value_raw = m_upd.measured_value_raw.strip()
            m_row.measured_value_num = _to_float(m_row.measured_value_raw)
            changed = True
        if m_upd.unit is not None:
            new_unit = m_upd.unit.strip() or None
            if new_unit != m_row.unit:
                m_row.unit = new_unit
                changed = True
        if m_upd.reference_range_raw is not None:
            new_ref = m_upd.reference_range_raw.strip() or None
            if new_ref != m_row.reference_range_raw:
                m_row.reference_range_raw = new_ref
                changed = True

        ref_low, ref_high, op = parse_reference_range_bounds(m_row.reference_range_raw)
        m_row.ref_low = ref_low
        m_row.ref_high = ref_high
        abn, missing_range = compute_abnormality_flag(m_row.measured_value_num, ref_low, ref_high, op)
        m_row.abnormality_flag = abn

        if m_upd.confirm_verified or changed:
            m_row.verification_status = "user_corrected" if changed else "verified"
            m_row.is_uncertain = missing_range
            m_row.confidence = max(m_row.confidence, 0.95 if changed else 0.90)

    # Recompute overall confidence and uncertainty status
    remaining_uncertain = 0
    conf_values: List[float] = []
    if measurements:
        for m in measurements:
            conf_values.append(m.confidence)
            if m.is_uncertain:
                remaining_uncertain += 1
    for sec in existing_sections:
        conf_values.append(float(sec.get("confidence", 0.0)))
        if sec.get("is_uncertain"):
            remaining_uncertain += 1

    if conf_values:
        report.extraction_confidence = round(sum(conf_values) / len(conf_values), 3)
        if remaining_uncertain == 0 and report.extraction_confidence >= 0.85:
            report.extraction_status = "verified"
        elif report.extraction_confidence >= 0.60:
            report.extraction_status = "needs_review"
        else:
            report.extraction_status = "low_confidence"

    if remaining_uncertain == 0:
        report.uncertainty_reasons = [
            r for r in (report.uncertainty_reasons or [])
            if "low ocr confidence" not in r.lower() and "recognition artifacts" not in r.lower()
        ]

    # Clear cached AI explanations when findings are corrected so next explain uses verified data
    if payload.sections or payload.measurements or payload.report_date is not None:
        db.query(ReportExplanation).filter(ReportExplanation.report_id == report.id).delete()

    db.commit()
    db.refresh(report)
    for m in measurements:
        db.refresh(m)

    return _report_to_detail(report, measurements, None)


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
        section_notes=generated.get("section_notes", []),
        terminology_glossary=generated.get("terminology_glossary", []),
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

    matched_section = None
    if not measurement:
        sections = getattr(report, "structured_sections", None) or []
        if payload.section_id:
            matched_section = next(
                (s for s in sections if isinstance(s, dict) and str(s.get("id")) == payload.section_id),
                None,
            )
        if not matched_section:
            term_l = payload.term.lower()
            matched_section = next(
                (
                    s
                    for s in sections
                    if isinstance(s, dict)
                    and (
                        term_l in str(s.get("section_label", "")).lower()
                        or term_l in str(s.get("extracted_value", "")).lower()
                    )
                ),
                None,
            )

    return generate_explain_anything(
        payload.term, measurement, report, payload.language, llm, section=matched_section
    )


@router.get("/{report_id}/export-pdf")
def export_report_pdf(
    report_id: str,
    language: str = Query(default="en"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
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

    evidence_report = build_report_evidence(
        report,
        measurements,
        explanation,
        language=language,
        settings=settings,
        include_external=False,
    )
    pdf_bytes = generate_explanation_pdf(
        report, measurements, explanation, language, evidence_report=evidence_report
    )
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
