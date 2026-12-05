from collections import defaultdict
from typing import Dict, List, Tuple

from app.db.models import ExtractedMeasurement, Report
from app.schemas.report import ComparableTestSeries, ComparisonSeriesPoint


def _normalize_unit_key(unit: str | None) -> str:
    if not unit:
        return "unspecified"
    # Normalize casing/whitespace only for exact-equivalence matching (never convert magnitudes)
    cleaned = unit.strip().lower().replace("gm/dl", "g/dl").replace("ug/", "µg/").replace("ul", "µl")
    return cleaned


def build_report_comparison(
    reports: List[Report],
    measurements_by_report: Dict[str, List[ExtractedMeasurement]],
) -> Tuple[List[ComparableTestSeries], List[str]]:
    # Sort chronologically by report_date (fallback to created_at)
    ordered_reports = sorted(
        reports,
        key=lambda r: (r.report_date or r.created_at.strftime("%Y-%m-%d"), r.created_at),
    )

    # Group strictly by (canonical_name, normalized_unit) so different units are NEVER mixed
    grouped: Dict[Tuple[str, str], List[ComparisonSeriesPoint]] = defaultdict(list)
    display_names: Dict[Tuple[str, str], str] = {}
    canonical_units_seen: Dict[str, set] = defaultdict(set)
    single_occurrence_names: Dict[str, int] = defaultdict(int)

    for rep in ordered_reports:
        rep_date = rep.report_date or rep.created_at.strftime("%Y-%m-%d")
        for m in measurements_by_report.get(str(rep.id), []):
            if m.measured_value_num is None:
                continue
            unit_key = _normalize_unit_key(m.unit)
            unit_display = m.unit or "unit unspecified"
            canonical_units_seen[m.canonical_name].add(unit_key)
            single_occurrence_names[m.test_name] += 1

            key = (m.canonical_name, unit_key)
            display_names[key] = m.test_name
            grouped[key].append(
                ComparisonSeriesPoint(
                    report_id=str(rep.id),
                    report_title=rep.title,
                    report_date=rep_date,
                    measured_value_num=m.measured_value_num,
                    measured_value_raw=m.measured_value_raw,
                    unit=unit_display,
                    reference_range_raw=m.reference_range_raw,
                    abnormality_flag=m.abnormality_flag,
                )
            )

    comparable_series: List[ComparableTestSeries] = []
    non_comparable_notes: List[str] = []

    for canon, unit_set in canonical_units_seen.items():
        if len(unit_set) > 1:
            non_comparable_notes.append(
                f"Test '{canon}' appeared with multiple different units ({', '.join(sorted(unit_set))}) and was kept separate to avoid inaccurate comparison."
            )

    for (canon, unit_key), pts in grouped.items():
        if len(pts) < 2:
            non_comparable_notes.append(
                f"'{display_names[(canon, unit_key)]}' ({pts[0].unit}) only appeared in 1 selected report and cannot form a multi-date trend."
            )
            continue

        first = pts[0].measured_value_num
        last = pts[-1].measured_value_num
        diff = round(last - first, 3)

        if abs(diff) < 1e-6:
            trend = "stable"
            delta_summary = f"Unchanged at {pts[-1].measured_value_raw} {pts[0].unit}"
        elif diff > 0:
            trend = "increasing"
            delta_summary = f"Changed from {pts[0].measured_value_raw} to {pts[-1].measured_value_raw} {pts[0].unit} (+{diff})"
        else:
            trend = "decreasing"
            delta_summary = f"Changed from {pts[0].measured_value_raw} to {pts[-1].measured_value_raw} {pts[0].unit} ({diff})"

        comparable_series.append(
            ComparableTestSeries(
                canonical_name=canon,
                display_name=display_names[(canon, unit_key)],
                unit=pts[0].unit,
                points=pts,
                trend_direction=trend,
                delta_summary=delta_summary,
            )
        )

    return comparable_series, non_comparable_notes
