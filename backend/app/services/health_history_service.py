from collections import defaultdict
from dataclasses import dataclass
import re
from typing import Dict, List, Optional, Set
import uuid

from sqlalchemy.orm import Session

from app.db.models import ExtractedMeasurement, Report, ReportExplanation
from app.schemas.voice import HealthHistoryContextSummary, HealthHistoryEvidenceRef
from app.services.medical_extractor import CANONICAL_TEST_ALIASES
from app.services.trend_service import (
    build_biomarker_catalog,
    build_health_timeline,
    compare_two_reports,
    is_observation_verified,
    parse_report_date,
    prepare_verified_trend_context,
    report_sort_key,
)


@dataclass
class HealthHistoryContext:
    summary: HealthHistoryContextSummary
    compact_prompt_context: str
    evidence_items: List[HealthHistoryEvidenceRef]
    all_test_names: List[str]
    all_terms_for_kb: List[str]
    verified_trends_count: int


def _load_authorized_history_rows(
    db: Session, user_id: uuid.UUID
) -> tuple[List[Report], Dict[str, List[ExtractedMeasurement]], Dict[str, ReportExplanation]]:
    reports = (
        db.query(Report)
        .filter(Report.user_id == user_id)
        .order_by(Report.created_at.asc())
        .all()
    )
    if not reports:
        return [], {}, {}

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

    explanations = (
        db.query(ReportExplanation)
        .filter(
            ReportExplanation.user_id == user_id,
            ReportExplanation.report_id.in_(report_ids),
        )
        .order_by(ReportExplanation.created_at.desc())
        .all()
    )
    exp_by_report: Dict[str, ReportExplanation] = {}
    for exp in explanations:
        rid = str(exp.report_id)
        if rid not in exp_by_report:
            exp_by_report[rid] = exp

    return reports, by_report, exp_by_report


def build_health_history_context(
    db: Session, user_id: uuid.UUID
) -> HealthHistoryContext:
    """
    Retrieve only the authenticated user's authorized longitudinal medical records
    and construct a compact, safety-hardened context for Personal Health Companion mode.
    """
    reports, by_report, exp_by_report = _load_authorized_history_rows(db, user_id)
    ordered_reports = sorted(reports, key=report_sort_key)

    explained_ids: Set[str] = set(exp_by_report.keys())
    timeline = build_health_timeline(ordered_reports, by_report, explained_ids)
    catalog = build_biomarker_catalog(ordered_reports, by_report)
    verified_series, excluded_unverified_notes, incompatible_notes, missing_dates_count = (
        prepare_verified_trend_context(ordered_reports, by_report)
    )

    evidence_items: List[HealthHistoryEvidenceRef] = []
    verified_obs_count = 0
    unverified_obs_count = 0
    all_test_names: List[str] = []
    seen_test_names: Set[str] = set()

    for rep in ordered_reports:
        rep_id = str(rep.id)
        parsed_date = parse_report_date(rep.report_date)
        eff_date = parsed_date.isoformat() if parsed_date else rep.created_at.date().isoformat()
        for m in by_report.get(rep_id, []):
            verified = is_observation_verified(m, rep)
            if verified:
                verified_obs_count += 1
            else:
                unverified_obs_count += 1

            if m.test_name and m.test_name not in seen_test_names:
                seen_test_names.add(m.test_name)
                all_test_names.append(m.test_name)

            evidence_items.append(
                HealthHistoryEvidenceRef(
                    report_id=rep_id,
                    report_title=rep.title,
                    report_date=eff_date,
                    has_report_date=parsed_date is not None,
                    biomarker=m.test_name,
                    canonical_name=m.canonical_name,
                    original_value=m.measured_value_raw,
                    original_unit=m.unit,
                    reference_range=m.reference_range_raw,
                    confidence=m.confidence,
                    is_verified=verified,
                )
            )

    latest_item = timeline.timeline[-1] if timeline.timeline else None
    top_biomarkers = [b.display_name for b in catalog.biomarkers[:6]]

    guidance = timeline.next_step_guidance or (
        f"Loaded {timeline.total_reports} chronological report(s) with "
        f"{len(verified_series)} verified comparable biomarker trend(s)."
    )

    summary = HealthHistoryContextSummary(
        total_reports=timeline.total_reports,
        reports_with_dates=timeline.reports_with_dates,
        reports_missing_dates=timeline.reports_missing_dates,
        unique_biomarkers_count=timeline.unique_biomarkers_count,
        verified_observations_count=verified_obs_count,
        unverified_observations_count=unverified_obs_count,
        comparable_trends_count=len(verified_series),
        top_biomarkers=top_biomarkers,
        latest_report_id=latest_item.id if latest_item else None,
        latest_report_title=latest_item.title if latest_item else None,
        latest_report_date=latest_item.effective_date_iso if latest_item else None,
        insufficient_data_state=timeline.insufficient_data_state,
        guidance=guidance,
    )

    if not ordered_reports:
        compact_prompt = (
            "USER HEALTH HISTORY STATUS: NO MEDICAL REPORTS UPLOADED.\n"
            "Do NOT invent any reports, dates, biomarkers, or test values. "
            "Politely inform the user that no medical reports are currently saved in their account "
            "and invite them to upload a report to begin longitudinal tracking."
        )
        return HealthHistoryContext(
            summary=summary,
            compact_prompt_context=compact_prompt,
            evidence_items=[],
            all_test_names=[],
            all_terms_for_kb=[],
            verified_trends_count=0,
        )

    # 1. Chronological Reports Section (compact, capped to avoid sending raw DB dumps)
    report_lines: List[str] = []
    for item in timeline.timeline[-15:]:
        date_str = (
            item.report_date_iso
            if item.has_report_date
            else f"{item.effective_date_iso} [DATE MISSING - upload fallback]"
        )
        exp_obj = exp_by_report.get(item.id)
        exp_note = ""
        if exp_obj and exp_obj.summary:
            exp_snippet = exp_obj.summary.strip().replace("\n", " ")[:180]
            exp_note = f" | Saved Summary: {exp_snippet}"
        report_lines.append(
            f"- [{date_str}] {item.title} ({item.report_type}) | ID: {item.id} | "
            f"Biomarkers: {item.biomarkers_count} | Status: {item.extraction_status} "
            f"({round(item.extraction_confidence * 100)}%){exp_note}"
        )

    # 2. Verified Observations Per Report (strictly excluding unverified values from confident claims)
    verified_obs_lines: List[str] = []
    for ev in evidence_items:
        if not ev.is_verified:
            continue
        date_label = ev.report_date if ev.has_report_date else f"{ev.report_date} (upload fallback)"
        ref_label = ev.reference_range or "Not printed"
        verified_obs_lines.append(
            f"- {ev.biomarker} ({ev.canonical_name}): {ev.original_value} {ev.original_unit or ''} | "
            f"Ref: {ref_label} | Report: '{ev.report_title}' [{date_label}] (Conf: {round(ev.confidence * 100)}%)"
        )

    # 3. Verified Longitudinal Trends (compatible & validated-conversion series)
    trend_lines: List[str] = []
    for s in verified_series:
        pts_desc = "; ".join(
            f"{p['report_date']}: {p['original_value_raw']} {p['original_unit']}"
            + (
                f" (={p['normalized_value_num']} {p['normalized_unit']})"
                if p.get("conversion_applied")
                else ""
            )
            for p in s["points"]
        )
        pct_part = f" ({s['pct_diff']}%)" if s.get("pct_diff") is not None else ""
        range_warn = " [Lab reference ranges DIFFER across reports]" if s.get("reference_ranges_differ") else ""
        trend_lines.append(
            f"- {s['display_name']} ({s['unit']}): {s['direction']} by {s['abs_diff']} {s['unit']}{pct_part} | "
            f"Points: {pts_desc}{range_warn}"
        )

    # 4. Latest vs Previous Report Comparison (if >= 2 reports)
    latest_comp_lines: List[str] = []
    if len(ordered_reports) >= 2:
        prev_rep = ordered_reports[-2]
        curr_rep = ordered_reports[-1]
        comp = compare_two_reports(
            prev_rep,
            by_report.get(str(prev_rep.id), []),
            str(prev_rep.id) in explained_ids,
            curr_rep,
            by_report.get(str(curr_rep.id), []),
            str(curr_rep.id) in explained_ids,
        )
        for row in comp.common_biomarkers:
            if row.direction == "unavailable":
                latest_comp_lines.append(
                    f"- {row.display_name}: COMPARISON UNAVAILABLE ({row.availability_reason})"
                )
            elif not (row.earlier_is_verified and row.later_is_verified):
                latest_comp_lines.append(
                    f"- {row.display_name}: Contains unverified reading(s) — do not draw confident trend conclusion."
                )
            else:
                pct_str = f" ({row.percent_difference}%)" if row.percent_difference is not None else ""
                latest_comp_lines.append(
                    f"- {row.display_name}: {row.earlier_value_raw} {row.earlier_unit} -> "
                    f"{row.later_value_raw} {row.later_unit} | {row.direction} ({row.absolute_difference} {row.comparison_unit}{pct_str})"
                )

    # 5. Most Frequently Observed Biomarkers
    freq_lines = [
        f"- {b.display_name}: {b.observation_count} observation(s) ({b.verified_observation_count} verified), units: {', '.join(b.units_seen)}"
        for b in catalog.biomarkers[:10]
    ]

    # 6. Excluded / Uncertain / Missing Data Limitations (explicitly withheld from confident claims)
    limitation_lines: List[str] = []
    if excluded_unverified_notes:
        limitation_lines.append(
            f"EXCLUDED UNVERIFIED OBSERVATIONS ({len(excluded_unverified_notes)}): "
            + " | ".join(excluded_unverified_notes[:8])
        )
    if incompatible_notes:
        limitation_lines.append("INCOMPATIBLE UNITS SEPARATED: " + " | ".join(incompatible_notes[:6]))
    if missing_dates_count > 0 or timeline.reports_missing_dates > 0:
        limitation_lines.append(
            f"MISSING DATES: {timeline.reports_missing_dates} report(s) lacked a printed report date and used upload date fallback."
        )

    compact_sections = [
        (
            f"HEALTH HISTORY OVERVIEW: {summary.total_reports} report(s) "
            f"({summary.reports_with_dates} dated, {summary.reports_missing_dates} missing date), "
            f"{summary.unique_biomarkers_count} unique biomarkers, "
            f"{summary.verified_observations_count} verified observations, "
            f"{summary.unverified_observations_count} unverified/uncertain observations (excluded from confident conclusions), "
            f"{summary.comparable_trends_count} compatible multi-report trends."
        ),
        "CHRONOLOGICAL REPORTS:\n" + "\n".join(report_lines),
        "VERIFIED BIOMARKER OBSERVATIONS (with original values, units & printed ranges):\n"
        + ("\n".join(verified_obs_lines[:50]) or "None verified."),
        "VERIFIED LONGITUDINAL TRENDS:\n"
        + ("\n".join(trend_lines) or "Fewer than 2 verified compatible observations for a trend."),
        "LATEST VS PREVIOUS REPORT COMPARISON:\n"
        + ("\n".join(latest_comp_lines) or "Requires at least 2 reports with common biomarkers."),
        "BIOMARKER FREQUENCY SUMMARY:\n" + ("\n".join(freq_lines) or "None"),
        "DATA LIMITATIONS & EXCLUDED UNCERTAIN RECORDS:\n"
        + ("\n".join(limitation_lines) or "None flagged."),
    ]

    kb_terms = list(all_test_names[:15])
    return HealthHistoryContext(
        summary=summary,
        compact_prompt_context="\n\n".join(compact_sections),
        evidence_items=evidence_items,
        all_test_names=all_test_names,
        all_terms_for_kb=kb_terms,
        verified_trends_count=len(verified_series),
    )


def match_evidence_for_turn(
    user_text: str,
    assistant_text: str,
    evidence_items: List[HealthHistoryEvidenceRef],
    max_items: int = 12,
) -> List[HealthHistoryEvidenceRef]:
    """
    Deterministically attach database-verified supporting evidence references
    for biomarkers or reports discussed in a conversation turn.
    """
    if not evidence_items:
        return []

    combined = f"{user_text} {assistant_text}".lower()

    # Check canonical biomarker matches via direct name, canonical name, or word-bounded alias keywords
    matched_canons: Set[str] = set()
    for alias, canon in CANONICAL_TEST_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", combined):
            matched_canons.add(canon)

    for ev in evidence_items:
        bio_l = ev.biomarker.lower()
        canon_words = ev.canonical_name.replace("_", " ")
        if (bio_l and bio_l in combined) or (canon_words and canon_words in combined):
            matched_canons.add(ev.canonical_name)

    matched_report_ids: Set[str] = set()
    for ev in evidence_items:
        if ev.report_title and ev.report_title.lower() in combined:
            matched_report_ids.add(ev.report_id)
        if ev.report_date and ev.report_date in combined:
            matched_report_ids.add(ev.report_id)

    selected: List[HealthHistoryEvidenceRef] = []
    seen_keys: Set[tuple] = set()

    def _add(item: HealthHistoryEvidenceRef) -> None:
        key = (item.report_id, item.canonical_name, item.original_value)
        if key not in seen_keys and len(selected) < max_items:
            seen_keys.add(key)
            selected.append(item)

    # 1. Exact biomarker / report matches (verified first)
    ordered_verified_first = sorted(
        evidence_items,
        key=lambda e: (0 if e.is_verified else 1),
    )
    for ev in ordered_verified_first:
        if ev.canonical_name in matched_canons or ev.report_id in matched_report_ids:
            _add(ev)

    # 2. Broad overview / comparison queries -> include representative verified observations across reports
    broad_keywords = (
        "overview",
        "all my reports",
        "history",
        "compare",
        "latest",
        "changed",
        "stable",
        "summary",
        "doctor",
        "most",
        "इतिहास",
        "रिपोर्ट",
        "तुलना",
        "अहवाल",
        "تاریخ",
        "رپورٹ",
    )
    if not selected or any(k in combined for k in broad_keywords):
        # Include most recent verified observations across distinct reports first
        for ev in reversed(ordered_verified_first):
            if ev.is_verified:
                _add(ev)
        # If no verified observations exist at all, include unverified items with their uncertainty flag intact
        if not selected:
            for ev in reversed(evidence_items):
                _add(ev)

    return selected
