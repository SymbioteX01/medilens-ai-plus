import io
from typing import List, Optional

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.core.config import LANGUAGE_NAMES
from app.db.models import ExtractedMeasurement, Report, ReportExplanation
from app.schemas.evidence import ReportEvidenceResponse
from app.services.ai_engine import EDUCATIONAL_DISCLAIMER


def _is_latin1_compatible(text: str) -> bool:
    try:
        text.encode("latin-1")
        return True
    except UnicodeEncodeError:
        return False


def _safe_ascii_fallback(text: str) -> str:
    # ReportLab built-in Helvetica renders Latin-1; replace unsupported characters cleanly only if needed
    # while keeping full Unicode in UTF-8 JSON/UI and preserving numeric values & medical names.
    return text.encode("latin-1", "replace").decode("latin-1")


def _format_quality_label_human(label: str) -> str:
    return label.replace("_", " ").title()


def generate_explanation_pdf(
    report: Report,
    measurements: List[ExtractedMeasurement],
    explanation: Optional[ReportExplanation],
    language: str,
    evidence_report: Optional[ReportEvidenceResponse] = None,
) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "MediLensTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=colors.HexColor("#0B625B"),
        spaceAfter=6,
    )
    h2_style = ParagraphStyle(
        "MediLensH2",
        parent=styles["Heading2"],
        fontSize=13,
        textColor=colors.HexColor("#0B625B"),
        spaceBefore=12,
        spaceAfter=6,
    )
    body_style = ParagraphStyle(
        "MediLensBody",
        parent=styles["Normal"],
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#162422"),
    )
    disclaimer_style = ParagraphStyle(
        "MediLensDisclaimer",
        parent=styles["Normal"],
        fontSize=9,
        leading=12,
        textColor=colors.HexColor("#864838"),
        backColor=colors.HexColor("#F8ECE9"),
        borderPadding=8,
    )

    story = []
    story.append(Paragraph("MediLens AI+ - Medical Report Summary", title_style))
    doc_type_lbl = getattr(report, "document_type", "unknown")
    cat_lbl = getattr(report, "report_category_label", None) or "Clinical Report"
    story.append(
        Paragraph(
            _safe_ascii_fallback(
                f"Report: {report.title} | Category: {cat_lbl} | Source: {doc_type_lbl} | "
                f"Date: {report.report_date or 'Not detected'} | "
                f"Language: {LANGUAGE_NAMES.get(language, language)} | "
                f"Extraction Confidence: {round(report.extraction_confidence * 100)}%"
            ),
            body_style,
        )
    )
    story.append(Spacer(1, 8))
    story.append(Paragraph(EDUCATIONAL_DISCLAIMER, disclaimer_style))

    sections = getattr(report, "structured_sections", None) or []
    if sections:
        story.append(Paragraph("Extracted Clinical Sections (Documented Findings Preserved)", h2_style))
        sec_data = [["Section", "Extracted Finding", "Page", "Status"]]
        for sec in sections:
            if not isinstance(sec, dict):
                continue
            sec_data.append(
                [
                    _safe_ascii_fallback(str(sec.get("section_label", "Section"))),
                    _safe_ascii_fallback(str(sec.get("extracted_value", ""))),
                    _safe_ascii_fallback(f"p.{sec.get('page_number', 1)}"),
                    _safe_ascii_fallback(str(sec.get("verification_status", "needs_review"))),
                ]
            )
        if len(sec_data) > 1:
            sec_table = Table(sec_data, colWidths=[38 * mm, 92 * mm, 16 * mm, 26 * mm])
            sec_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B625B")),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#DFD8C8")),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FBF9F4")]),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("PADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(sec_table)

    if measurements or not sections:
        story.append(Paragraph("Extracted Lab Measurements (Original Values Preserved)", h2_style))
        table_data = [["Test Name", "Measured Value", "Unit", "Report Reference Range", "Status"]]
        for m in measurements:
            table_data.append(
                [
                    _safe_ascii_fallback(m.test_name),
                    _safe_ascii_fallback(m.measured_value_raw),
                    _safe_ascii_fallback(m.unit or "-"),
                    _safe_ascii_fallback(m.reference_range_raw or "Not printed"),
                    _safe_ascii_fallback(m.abnormality_flag),
                ]
            )

        if len(table_data) == 1:
            table_data.append(["No structured values extracted", "-", "-", "-", "needs_review"])

        table = Table(table_data, colWidths=[52 * mm, 26 * mm, 24 * mm, 44 * mm, 26 * mm])
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B625B")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#DFD8C8")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FBF9F4")]),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(table)

    if explanation:
        story.append(Paragraph("Explanation Summary", h2_style))
        if _is_latin1_compatible(explanation.summary):
            story.append(Paragraph(_safe_ascii_fallback(explanation.summary), body_style))

            if explanation.key_takeaways:
                story.append(Paragraph("Key Takeaways", h2_style))
                for item in explanation.key_takeaways:
                    story.append(Paragraph(_safe_ascii_fallback(f"- {item}"), body_style))

            if explanation.measurement_notes:
                story.append(Paragraph("Measurement Breakdown", h2_style))
                for note in explanation.measurement_notes:
                    if isinstance(note, dict):
                        t_name = _safe_ascii_fallback(str(note.get("test_name", "")))
                        p_exp = _safe_ascii_fallback(str(note.get("plain_explanation", "")))
                        r_ctx = _safe_ascii_fallback(str(note.get("range_context", "")))
                        story.append(Paragraph(f"<b>{t_name}:</b> {p_exp} {r_ctx}", body_style))

            if explanation.questions_for_doctor:
                story.append(Paragraph("Questions for Your Doctor", h2_style))
                for q in explanation.questions_for_doctor:
                    story.append(Paragraph(_safe_ascii_fallback(f"- {q}"), body_style))

            story.append(Paragraph("Limitations & Uncertainty", h2_style))
            story.append(
                Paragraph(_safe_ascii_fallback(explanation.limitations_and_uncertainty), body_style)
            )
        else:
            story.append(
                Paragraph(
                    f"This explanation was generated in {LANGUAGE_NAMES.get(language, language)} using non-Latin script. "
                    "To avoid garbled characters in standard PDF fonts, please view or print the full native-script "
                    "explanation inside the MediLens AI+ web dashboard. All original numeric report values and units "
                    "are preserved in the measurement table above.",
                    body_style,
                )
            )

    if evidence_report and (evidence_report.claims or evidence_report.sources):
        story.append(Spacer(1, 6))
        story.append(
            Paragraph(
                "Medical Evidence &amp; Supporting Institutional Sources",
                h2_style,
            )
        )
        story.append(
            Paragraph(
                _safe_ascii_fallback(
                    f"Overall Evidence Classification: {_format_quality_label_human(evidence_report.overall_quality)} | "
                    f"{evidence_report.overall_rationale}"
                ),
                body_style,
            )
        )

        if evidence_report.claims:
            claim_rows = [["Claim Summary", "Classification", "Sources / Limitations"]]
            for cl in evidence_report.claims[:12]:
                src_list = ", ".join(cl.supporting_source_ids) if cl.supporting_source_ids else "No direct source"
                lim = "; ".join(cl.uncertainty_flags) if cl.uncertainty_flags else cl.quality_rationale
                claim_rows.append(
                    [
                        _safe_ascii_fallback(cl.claim_text[:220]),
                        _safe_ascii_fallback(_format_quality_label_human(cl.quality_label)),
                        _safe_ascii_fallback(f"{src_list} — {lim[:160]}"),
                    ]
                )
            claim_table = Table(claim_rows, colWidths=[72 * mm, 38 * mm, 62 * mm])
            claim_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0B625B")),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#DFD8C8")),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FBF9F4")]),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("PADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(Spacer(1, 4))
            story.append(claim_table)

        if evidence_report.sources:
            story.append(Spacer(1, 6))
            story.append(Paragraph("Cited Medical Reference Sources", h2_style))
            for src in evidence_report.sources[:15]:
                date_str = (
                    f"Published: {src.publication_date}"
                    if src.publication_date
                    else "Publication date not specified by source"
                )
                story.append(
                    Paragraph(
                        _safe_ascii_fallback(
                            f"- <b>{src.title}</b> ({src.organization}, {src.source_language.upper()}): "
                            f"{src.url} | {date_str}"
                        ),
                        body_style,
                    )
                )

        story.append(Spacer(1, 4))
        story.append(
            Paragraph(
                _safe_ascii_fallback(
                    f"Evidence Limitations &amp; Disclaimer: {evidence_report.disclaimer} "
                    "Institutional references provide general educational context and do not confirm diagnosis."
                ),
                disclaimer_style,
            )
        )

    doc.build(story)
    return buffer.getvalue()
