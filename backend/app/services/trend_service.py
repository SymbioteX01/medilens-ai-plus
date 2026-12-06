from collections import defaultdict
from datetime import date, datetime
import re
from typing import Any, Dict, List, Optional, Set, Tuple

from app.db.models import ExtractedMeasurement, Report, ReportExplanation
from app.schemas.trend import (
    BiomarkerCatalogItem,
    BiomarkerCatalogResponse,
    BiomarkerComparisonRow,
    BiomarkerObservationItem,
    BiomarkerReferenceBand,
    BiomarkerTrendResponse,
    HealthTimelineResponse,
    TimelineReportItem,
    TrendCompareResponse,
)
from app.services.ai_engine import EDUCATIONAL_DISCLAIMER
from app.services.knowledge_base import MEDICAL_KNOWLEDGE_STORE
from app.services.medical_extractor import canonicalize_test_name

# Exact 1:1 spelling/notation equivalences (never change numeric magnitude)
UNIT_EQUIVALENCE_MAP: Dict[str, str] = {
    "g/dl": "g/dL",
    "gm/dl": "g/dL",
    "gm%": "g/dL",
    "g%": "g/dL",
    "g/l": "g/L",
    "mg/dl": "mg/dL",
    "mg%": "mg/dL",
    "mmol/l": "mmol/L",
    "µmol/l": "µmol/L",
    "umol/l": "µmol/L",
    "mcmol/l": "µmol/L",
    "µg/dl": "µg/dL",
    "ug/dl": "µg/dL",
    "mcg/dl": "µg/dL",
    "µg/l": "µg/L",
    "ug/l": "µg/L",
    "ng/ml": "ng/mL",
    "ng/dl": "ng/dL",
    "pg/ml": "pg/mL",
    "nmol/l": "nmol/L",
    "µiu/ml": "mIU/L",
    "uiu/ml": "mIU/L",
    "miu/l": "mIU/L",
    "miu/ml": "mIU/mL",
    "iu/ml": "IU/mL",
    "u/l": "U/L",
    "iu/l": "U/L",
    "/cumm": "/µL",
    "/cu.mm": "/µL",
    "cells/cumm": "/µL",
    "cells/cu.mm": "/µL",
    "/µl": "/µL",
    "/ul": "/µL",
    "10^3/µl": "10^3/µL",
    "10^3/ul": "10^3/µL",
    "k/µl": "10^3/µL",
    "k/ul": "10^3/µL",
    "thou/µl": "10^3/µL",
    "thou/cumm": "10^3/µL",
    "10^6/µl": "10^6/µL",
    "10^6/ul": "10^6/µL",
    "m/µl": "10^6/µL",
    "m/ul": "10^6/µL",
    "mill/cumm": "10^6/µL",
    "lakhs/cumm": "lakhs/cumm",
    "lakhs/cu.mm": "lakhs/cumm",
    "l/cumm": "lakhs/cumm",
    "meq/l": "mEq/L",
    "fl": "fL",
    "pg": "pg",
    "%": "%",
    "mm/hr": "mm/hr",
    "mm/1st hr": "mm/hr",
    "sec": "sec",
    "seconds": "sec",
}

# Explicit, validated analyte-independent metric/count conversions: (from_unit, to_unit) -> (factor, note)
GENERAL_UNIT_CONVERSIONS: Dict[Tuple[str, str], Tuple[float, str]] = {
    ("g/L", "g/dL"): (0.1, "1 g/L = 0.1 g/dL"),
    ("g/dL", "g/L"): (10.0, "1 g/dL = 10 g/L"),
    ("g/L", "mg/dL"): (100.0, "1 g/L = 100 mg/dL"),
    ("mg/dL", "g/L"): (0.01, "1 mg/dL = 0.01 g/L"),
    ("mg/dL", "µg/dL"): (1000.0, "1 mg/dL = 1000 µg/dL"),
    ("µg/dL", "mg/dL"): (0.001, "1 µg/dL = 0.001 mg/dL"),
    ("ng/mL", "µg/L"): (1.0, "1 ng/mL = 1 µg/L"),
    ("µg/L", "ng/mL"): (1.0, "1 µg/L = 1 ng/mL"),
    ("ng/mL", "ng/dL"): (100.0, "1 ng/mL = 100 ng/dL"),
    ("ng/dL", "ng/mL"): (0.01, "1 ng/dL = 0.01 ng/mL"),
    ("mIU/mL", "mIU/L"): (1000.0, "1 mIU/mL = 1000 mIU/L"),
    ("mIU/L", "mIU/mL"): (0.001, "1 mIU/L = 0.001 mIU/mL"),
    ("10^3/µL", "/µL"): (1000.0, "1 × 10^3/µL = 1000 /µL"),
    ("/µL", "10^3/µL"): (0.001, "1000 /µL = 1 × 10^3/µL"),
    ("lakhs/cumm", "/µL"): (100000.0, "1 lakh/cumm = 100,000 /µL"),
    ("/µL", "lakhs/cumm"): (0.00001, "100,000 /µL = 1 lakh/cumm"),
    ("lakhs/cumm", "10^3/µL"): (100.0, "1 lakh/cumm = 100 × 10^3/µL"),
    ("10^3/µL", "lakhs/cumm"): (0.01, "100 × 10^3/µL = 1 lakh/cumm"),
}

# Explicit, validated analyte-specific conversions (strictly keyed by canonical_name)
ANALYTE_UNIT_CONVERSIONS: Dict[Tuple[str, str, str], Tuple[float, str]] = {
    ("glucose_fasting", "mmol/L", "mg/dL"): (18.0182, "Glucose: 1 mmol/L = 18.0182 mg/dL"),
    ("glucose_fasting", "mg/dL", "mmol/L"): (1.0 / 18.0182, "Glucose: 18.0182 mg/dL = 1 mmol/L"),
    ("glucose_random", "mmol/L", "mg/dL"): (18.0182, "Glucose: 1 mmol/L = 18.0182 mg/dL"),
    ("glucose_random", "mg/dL", "mmol/L"): (1.0 / 18.0182, "Glucose: 18.0182 mg/dL = 1 mmol/L"),
    ("glucose_pp", "mmol/L", "mg/dL"): (18.0182, "Glucose: 1 mmol/L = 18.0182 mg/dL"),
    ("glucose_pp", "mg/dL", "mmol/L"): (1.0 / 18.0182, "Glucose: 18.0182 mg/dL = 1 mmol/L"),
    ("total_cholesterol", "mmol/L", "mg/dL"): (38.67, "Cholesterol: 1 mmol/L = 38.67 mg/dL"),
    ("total_cholesterol", "mg/dL", "mmol/L"): (1.0 / 38.67, "Cholesterol: 38.67 mg/dL = 1 mmol/L"),
    ("ldl_cholesterol", "mmol/L", "mg/dL"): (38.67, "LDL Cholesterol: 1 mmol/L = 38.67 mg/dL"),
    ("ldl_cholesterol", "mg/dL", "mmol/L"): (1.0 / 38.67, "LDL Cholesterol: 38.67 mg/dL = 1 mmol/L"),
    ("hdl_cholesterol", "mmol/L", "mg/dL"): (38.67, "HDL Cholesterol: 1 mmol/L = 38.67 mg/dL"),
    ("hdl_cholesterol", "mg/dL", "mmol/L"): (1.0 / 38.67, "HDL Cholesterol: 38.67 mg/dL = 1 mmol/L"),
    ("triglycerides", "mmol/L", "mg/dL"): (88.57, "Triglycerides: 1 mmol/L = 88.57 mg/dL"),
    ("triglycerides", "mg/dL", "mmol/L"): (1.0 / 88.57, "Triglycerides: 88.57 mg/dL = 1 mmol/L"),
    ("creatinine", "mg/dL", "µmol/L"): (88.4, "Creatinine: 1 mg/dL = 88.4 µmol/L"),
    ("creatinine", "µmol/L", "mg/dL"): (1.0 / 88.4, "Creatinine: 88.4 µmol/L = 1 mg/dL"),
    ("total_bilirubin", "mg/dL", "µmol/L"): (17.1, "Bilirubin: 1 mg/dL = 17.1 µmol/L"),
    ("total_bilirubin", "µmol/L", "mg/dL"): (1.0 / 17.1, "Bilirubin: 17.1 µmol/L = 1 mg/dL"),
    ("uric_acid", "mg/dL", "µmol/L"): (59.48, "Uric Acid: 1 mg/dL = 59.48 µmol/L"),
    ("uric_acid", "µmol/L", "mg/dL"): (1.0 / 59.48, "Uric Acid: 59.48 µmol/L = 1 mg/dL"),
    ("blood_urea", "mmol/L", "mg/dL"): (6.006, "Urea: 1 mmol/L = 6.006 mg/dL"),
    ("blood_urea", "mg/dL", "mmol/L"): (1.0 / 6.006, "Urea: 6.006 mg/dL = 1 mmol/L"),
    ("bun", "mmol/L", "mg/dL"): (2.801, "BUN: 1 mmol/L = 2.801 mg/dL"),
    ("bun", "mg/dL", "mmol/L"): (1.0 / 2.801, "BUN: 2.801 mg/dL = 1 mmol/L"),
    ("hemoglobin", "g/dL", "mmol/L"): (0.6206, "Hemoglobin: 1 g/dL = 0.6206 mmol/L"),
    ("hemoglobin", "mmol/L", "g/dL"): (1.0 / 0.6206, "Hemoglobin: 0.6206 mmol/L = 1 g/dL"),
    ("sodium", "mEq/L", "mmol/L"): (1.0, "Sodium (monovalent): 1 mEq/L = 1 mmol/L"),
    ("sodium", "mmol/L", "mEq/L"): (1.0, "Sodium (monovalent): 1 mmol/L = 1 mEq/L"),
    ("potassium", "mEq/L", "mmol/L"): (1.0, "Potassium (monovalent): 1 mEq/L = 1 mmol/L"),
    ("potassium", "mmol/L", "mEq/L"): (1.0, "Potassium (monovalent): 1 mmol/L = 1 mEq/L"),
    ("vitamin_d", "ng/mL", "nmol/L"): (2.496, "Vitamin D: 1 ng/mL = 2.496 nmol/L"),
    ("vitamin_d", "nmol/L", "ng/mL"): (1.0 / 2.496, "Vitamin D: 2.496 nmol/L = 1 ng/mL"),
}


def normalize_unit(unit: Optional[str]) -> Optional[str]:
    if not unit or not unit.strip():
        return None
    cleaned = re.sub(r"\s+", " ", unit.strip()).lower()
    cleaned_no_space = cleaned.replace(" ", "")
    if cleaned in UNIT_EQUIVALENCE_MAP:
        return UNIT_EQUIVALENCE_MAP[cleaned]
    if cleaned_no_space in UNIT_EQUIVALENCE_MAP:
        return UNIT_EQUIVALENCE_MAP[cleaned_no_space]
    return unit.strip()


def convert_measurement_value(
    canonical_name: str,
    value: float,
    from_unit_raw: Optional[str],
    to_unit_raw: Optional[str],
) -> Optional[Tuple[float, Optional[str], bool]]:
    """
    Convert a numeric value from `from_unit_raw` to `to_unit_raw` using ONLY
    exact equivalences or explicit validated conversion rules.
    Returns (converted_value, conversion_note, conversion_applied) or None if incompatible.
    """
    from_u = normalize_unit(from_unit_raw)
    to_u = normalize_unit(to_unit_raw)
    if not from_u or not to_u:
        return None
    if from_u == to_u:
        return (value, None, False)

    if (from_u, to_u) in GENERAL_UNIT_CONVERSIONS:
        factor, note = GENERAL_UNIT_CONVERSIONS[(from_u, to_u)]
        return (round(value * factor, 4), note, True)

    analyte_key = (canonical_name, from_u, to_u)
    if analyte_key in ANALYTE_UNIT_CONVERSIONS:
        factor, note = ANALYTE_UNIT_CONVERSIONS[analyte_key]
        return (round(value * factor, 4), note, True)

    return None


def can_compare_units(
    canonical_name: str,
    unit_a: Optional[str],
    unit_b: Optional[str],
) -> bool:
    return convert_measurement_value(canonical_name, 1.0, unit_a, unit_b) is not None


def parse_report_date(raw_date: Optional[str]) -> Optional[date]:
    if not raw_date or not raw_date.strip():
        return None
    text = raw_date.strip()
    # Handle ISO timestamp prefixes
    iso_prefix = re.match(r"^(\d{4}-\d{2}-\d{2})", text)
    if iso_prefix:
        try:
            return datetime.strptime(iso_prefix.group(1), "%Y-%m-%d").date()
        except ValueError:
            pass

    formats = (
        "%Y-%m-%d",
        "%Y/%m/%d",
        "%d/%m/%Y",
        "%d-%m-%Y",
        "%d/%m/%y",
        "%d-%m-%y",
        "%m/%d/%Y",
        "%m-%d-%Y",
        "%d %b %Y",
        "%d %B %Y",
        "%b %d, %Y",
        "%B %d, %Y",
    )
    for fmt in formats:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def report_sort_key(report: Report) -> Tuple[date, int, datetime]:
    parsed = parse_report_date(report.report_date)
    created_dt = report.created_at
    fallback_date = created_dt.date() if created_dt else date.today()
    effective = parsed or fallback_date
    has_date_rank = 0 if parsed else 1
    return (effective, has_date_rank, created_dt)


def infer_report_type(report: Report, measurements: List[ExtractedMeasurement]) -> str:
    title_l = (report.title or "").lower()
    canons = {m.canonical_name for m in measurements}

    if "cbc" in title_l or "complete blood" in title_l:
        return "Complete Blood Count (CBC)"
    if "lipid" in title_l or "cholesterol" in title_l:
        return "Lipid Profile"
    if "thyroid" in title_l or "tsh" in title_l:
        return "Thyroid Panel"
    if "liver" in title_l or "lft" in title_l:
        return "Liver Function Test (LFT)"
    if "kidney" in title_l or "renal" in title_l or "kft" in title_l:
        return "Kidney Function Test (KFT)"
    if "glucose" in title_l or "sugar" in title_l or "hba1c" in title_l or "diabetes" in title_l:
        return "Metabolic / Glucose Panel"

    matched_panels = []
    if canons & {"hemoglobin", "wbc_count", "rbc_count", "platelet_count", "hematocrit", "mcv", "mch", "mchc"}:
        matched_panels.append("Complete Blood Count (CBC)")
    if canons & {"total_cholesterol", "ldl_cholesterol", "hdl_cholesterol", "triglycerides"}:
        matched_panels.append("Lipid Profile")
    if canons & {"glucose_fasting", "glucose_random", "glucose_pp", "hba1c"}:
        matched_panels.append("Metabolic / Glucose Panel")
    if canons & {"tsh"}:
        matched_panels.append("Thyroid Panel")
    if canons & {"ast", "alt", "total_bilirubin"}:
        matched_panels.append("Liver Function Test (LFT)")
    if canons & {"creatinine", "blood_urea", "bun", "uric_acid"}:
        matched_panels.append("Kidney Function Test (KFT)")
    if canons & {"vitamin_d", "vitamin_b12", "ferritin"}:
        matched_panels.append("Vitamin & Iron Panel")

    if len(matched_panels) == 1:
        return matched_panels[0]
    if len(matched_panels) > 1:
        return "Comprehensive Lab Panel"
    if getattr(report, "report_category_label", None) and getattr(report, "report_category", "") not in ("blood_investigation", "other_clinical", ""):
        return str(report.report_category_label)
    return f"{report.file_type.upper()} Lab Report"


def get_biomarker_display_name(canonical_name: str, fallback_names: Optional[List[str]] = None) -> str:
    if canonical_name in MEDICAL_KNOWLEDGE_STORE:
        return MEDICAL_KNOWLEDGE_STORE[canonical_name].display_title
    if fallback_names:
        for name in fallback_names:
            if name and name.strip():
                return name.strip()
    return canonical_name.replace("_", " ").title()


def is_observation_verified(measurement: ExtractedMeasurement, report: Report) -> bool:
    return (
        not measurement.is_uncertain
        and measurement.confidence >= 0.72
        and report.extraction_status != "low_confidence"
        and measurement.measured_value_num is not None
        and bool(measurement.unit and measurement.unit.strip())
    )


def _compute_comparable_biomarkers_across_reports(
    reports: List[Report],
    measurements_by_report: Dict[str, List[ExtractedMeasurement]],
) -> Dict[str, Set[str]]:
    """
    Returns map: report_id -> set of canonical_names in that report that have at least one
    compatible/convertible numeric counterpart in another report.
    """
    obs_by_canon: Dict[str, List[Tuple[str, Optional[str]]]] = defaultdict(list)
    for rep in reports:
        for m in measurements_by_report.get(str(rep.id), []):
            if m.measured_value_num is not None and m.unit and m.unit.strip():
                obs_by_canon[m.canonical_name].append((str(rep.id), m.unit))

    comparable_per_report: Dict[str, Set[str]] = defaultdict(set)
    for canon, items in obs_by_canon.items():
        if len(items) < 2:
            continue
        for i, (rep_a, unit_a) in enumerate(items):
            for j, (rep_b, unit_b) in enumerate(items):
                if i == j or rep_a == rep_b:
                    continue
                if can_compare_units(canon, unit_a, unit_b):
                    comparable_per_report[rep_a].add(canon)
                    comparable_per_report[rep_b].add(canon)
    return comparable_per_report


def build_timeline_item(
    report: Report,
    measurements: List[ExtractedMeasurement],
    has_explanation: bool,
    comparable_canons: Set[str],
) -> TimelineReportItem:
    parsed_date = parse_report_date(report.report_date)
    effective_date = parsed_date or report.created_at.date()
    comparable_names = sorted(
        {
            get_biomarker_display_name(m.canonical_name, [m.test_name])
            for m in measurements
            if m.canonical_name in comparable_canons
        }
    )
    return TimelineReportItem(
        id=str(report.id),
        title=report.title,
        report_type=infer_report_type(report, measurements),
        file_name=report.file_name,
        file_type=report.file_type,
        report_date=report.report_date,
        report_date_iso=parsed_date.isoformat() if parsed_date else None,
        has_report_date=parsed_date is not None,
        effective_date_iso=effective_date.isoformat(),
        biomarkers_count=len(measurements),
        trend_comparisons_available=len(comparable_canons),
        comparable_biomarker_names=comparable_names,
        extraction_status=report.extraction_status,
        extraction_confidence=report.extraction_confidence,
        has_explanation=has_explanation,
        created_at=report.created_at.isoformat(),
    )


def build_health_timeline(
    reports: List[Report],
    measurements_by_report: Dict[str, List[ExtractedMeasurement]],
    explained_report_ids: Set[str],
) -> HealthTimelineResponse:
    ordered_reports = sorted(reports, key=report_sort_key)
    comparable_per_report = _compute_comparable_biomarkers_across_reports(
        ordered_reports, measurements_by_report
    )

    timeline_items: List[TimelineReportItem] = []
    all_comparable_canons: Set[str] = set()
    unique_canons: Set[str] = set()
    total_biomarkers = 0
    reports_with_dates = 0
    reports_missing_dates = 0

    for rep in ordered_reports:
        rep_id = str(rep.id)
        meas = measurements_by_report.get(rep_id, [])
        total_biomarkers += len(meas)
        for m in meas:
            unique_canons.add(m.canonical_name)

        comp_set = comparable_per_report.get(rep_id, set())
        all_comparable_canons.update(comp_set)

        item = build_timeline_item(rep, meas, rep_id in explained_report_ids, comp_set)
        if item.has_report_date:
            reports_with_dates += 1
        else:
            reports_missing_dates += 1
        timeline_items.append(item)

    insufficient_state: Optional[str] = None
    guidance: Optional[str] = None
    total = len(ordered_reports)

    if total == 0:
        insufficient_state = "no_reports"
        guidance = "Upload at least two medical lab reports from different dates to begin tracking longitudinal biomarker trends."
    elif total == 1:
        insufficient_state = "single_report"
        guidance = "You have 1 report saved. Upload a second report from another date to unlock trend charts and side-by-side comparisons."
    elif len(all_comparable_canons) == 0:
        insufficient_state = "no_common_biomarkers"
        guidance = "None of the extracted biomarkers overlap with compatible units across multiple reports yet. Upload reports containing matching tests (such as two CBC or Lipid reports)."
    elif reports_missing_dates > 0:
        insufficient_state = "missing_dates"
        guidance = f"{reports_missing_dates} report(s) did not contain a readable report date and are ordered by upload date. Verify dates against the original documents."

    return HealthTimelineResponse(
        total_reports=total,
        reports_with_dates=reports_with_dates,
        reports_missing_dates=reports_missing_dates,
        total_biomarkers_extracted=total_biomarkers,
        unique_biomarkers_count=len(unique_canons),
        comparable_biomarkers_count=len(all_comparable_canons),
        insufficient_data_state=insufficient_state,
        next_step_guidance=guidance,
        timeline=timeline_items,
    )


def build_biomarker_catalog(
    reports: List[Report],
    measurements_by_report: Dict[str, List[ExtractedMeasurement]],
) -> BiomarkerCatalogResponse:
    ordered_reports = sorted(reports, key=report_sort_key)
    grouped: Dict[str, List[Tuple[Report, ExtractedMeasurement]]] = defaultdict(list)

    for rep in ordered_reports:
        for m in measurements_by_report.get(str(rep.id), []):
            grouped[m.canonical_name].append((rep, m))

    items: List[BiomarkerCatalogItem] = []
    for canon, pairs in grouped.items():
        display = get_biomarker_display_name(canon, [m.test_name for _, m in pairs])
        units_seen = sorted({normalize_unit(m.unit) or "unspecified" for _, m in pairs})
        verified_count = sum(1 for rep, m in pairs if is_observation_verified(m, rep))

        # Determine if at least 2 numeric observations across distinct reports are unit-compatible
        numeric_pairs = [
            (rep, m) for rep, m in pairs if m.measured_value_num is not None and m.unit and m.unit.strip()
        ]
        has_compatible = False
        has_conflict = False
        for i, (rep_a, m_a) in enumerate(numeric_pairs):
            for j, (rep_b, m_b) in enumerate(numeric_pairs):
                if i >= j:
                    continue
                if can_compare_units(canon, m_a.unit, m_b.unit):
                    if str(rep_a.id) != str(rep_b.id):
                        has_compatible = True
                else:
                    has_conflict = True
        if any(m.measured_value_num is not None and not (m.unit and m.unit.strip()) for _, m in pairs) and len(pairs) > 1:
            has_conflict = True

        latest_rep, latest_m = pairs[-1]
        latest_parsed = parse_report_date(latest_rep.report_date)
        latest_date = (
            latest_parsed.isoformat()
            if latest_parsed
            else latest_rep.created_at.date().isoformat()
        )

        items.append(
            BiomarkerCatalogItem(
                canonical_name=canon,
                display_name=display,
                observation_count=len(pairs),
                verified_observation_count=verified_count,
                units_seen=units_seen,
                has_compatible_trend=has_compatible,
                has_unit_conflict=has_conflict,
                latest_value_raw=latest_m.measured_value_raw,
                latest_unit=latest_m.unit,
                latest_date=latest_date,
            )
        )

    items.sort(key=lambda x: (-int(x.has_compatible_trend), -x.observation_count, x.display_name.lower()))
    return BiomarkerCatalogResponse(biomarkers=items)


def _choose_chart_unit(
    canonical_name: str,
    numeric_pairs: List[Tuple[Report, ExtractedMeasurement]],
) -> Optional[str]:
    """Select the unit that maximizes compatible observations (preferring most recent unit on ties)."""
    if not numeric_pairs:
        return None
    candidate_units: List[str] = []
    for _, m in reversed(numeric_pairs):
        u = normalize_unit(m.unit)
        if u and u not in candidate_units:
            candidate_units.append(u)

    best_unit: Optional[str] = None
    best_count = -1
    for target in candidate_units:
        compat_count = sum(
            1
            for _, m in numeric_pairs
            if convert_measurement_value(canonical_name, m.measured_value_num or 0.0, m.unit, target)
            is not None
        )
        if compat_count > best_count:
            best_count = compat_count
            best_unit = target
    return best_unit


def build_biomarker_trend(
    biomarker_query: str,
    reports: List[Report],
    measurements_by_report: Dict[str, List[ExtractedMeasurement]],
) -> BiomarkerTrendResponse:
    canon = canonicalize_test_name(biomarker_query)
    ordered_reports = sorted(reports, key=report_sort_key)

    matching_pairs: List[Tuple[Report, ExtractedMeasurement]] = []
    for rep in ordered_reports:
        rep_meas = measurements_by_report.get(str(rep.id), [])
        for m in rep_meas:
            if m.canonical_name == canon or m.canonical_name == biomarker_query.strip().lower():
                matching_pairs.append((rep, m))

    if matching_pairs:
        canon = matching_pairs[0][1].canonical_name

    display_name = get_biomarker_display_name(
        canon, [m.test_name for _, m in matching_pairs] or [biomarker_query]
    )

    if not matching_pairs:
        return BiomarkerTrendResponse(
            canonical_name=canon,
            display_name=display_name,
            observations=[],
            chart_unit=None,
            chartable_points=[],
            incompatible_observations=[],
            reference_band=None,
            reference_range_note="No observations found for this biomarker in your uploaded reports.",
            missing_dates_count=0,
            unverified_count=0,
            insufficient_data_reason="no_observations",
            next_step_guidance="Upload lab reports containing this biomarker to view historical trends.",
            disclaimer=EDUCATIONAL_DISCLAIMER,
        )

    numeric_with_unit = [
        (rep, m)
        for rep, m in matching_pairs
        if m.measured_value_num is not None and m.unit and m.unit.strip()
    ]
    chart_unit = _choose_chart_unit(canon, numeric_with_unit)

    observations: List[BiomarkerObservationItem] = []
    chartable_points: List[BiomarkerObservationItem] = []
    incompatible_observations: List[BiomarkerObservationItem] = []
    missing_dates_count = 0
    unverified_count = 0

    for rep, m in matching_pairs:
        rep_meas = measurements_by_report.get(str(rep.id), [])
        parsed_date = parse_report_date(rep.report_date)
        has_date = parsed_date is not None
        if not has_date:
            missing_dates_count += 1
        verified = is_observation_verified(m, rep)
        if not verified:
            unverified_count += 1

        effective_iso = parsed_date.isoformat() if parsed_date else rep.created_at.date().isoformat()
        rep_type = infer_report_type(rep, rep_meas)

        norm_val: Optional[float] = None
        norm_unit: Optional[str] = None
        conv_applied = False
        conv_note: Optional[str] = None
        is_chartable = False

        if m.measured_value_num is not None and chart_unit and m.unit and m.unit.strip():
            converted = convert_measurement_value(canon, m.measured_value_num, m.unit, chart_unit)
            if converted is not None:
                norm_val, conv_note, conv_applied = converted
                norm_unit = chart_unit
                is_chartable = True

        obs = BiomarkerObservationItem(
            measurement_id=str(m.id),
            biomarker_name=m.test_name,
            canonical_name=m.canonical_name,
            original_value_raw=m.measured_value_raw,
            original_value_num=m.measured_value_num,
            original_unit=m.unit,
            normalized_value_num=norm_val,
            normalized_unit=norm_unit,
            conversion_applied=conv_applied,
            conversion_note=conv_note,
            reference_range_raw=m.reference_range_raw,
            ref_low=m.ref_low,
            ref_high=m.ref_high,
            abnormality_flag=m.abnormality_flag,
            report_id=str(rep.id),
            report_title=rep.title,
            report_type=rep_type,
            report_date=rep.report_date,
            report_date_iso=parsed_date.isoformat() if parsed_date else None,
            has_report_date=has_date,
            effective_date_iso=effective_iso,
            extraction_confidence=m.confidence,
            is_uncertain=m.is_uncertain,
            is_verified=verified,
            report_extraction_status=rep.extraction_status,
        )
        observations.append(obs)
        if is_chartable:
            chartable_points.append(obs)
        else:
            incompatible_observations.append(obs)

    # Determine reliable, consistent reference band ONLY when limits exist and agree across labs
    ref_band: Optional[BiomarkerReferenceBand] = None
    ref_note = "No consistent numeric reference range was printed across these reports."
    bounds_seen: List[Tuple[Optional[float], Optional[float]]] = []
    for pt in chartable_points:
        if pt.ref_low is None and pt.ref_high is None:
            continue
        low = pt.ref_low
        high = pt.ref_high
        if pt.conversion_applied and chart_unit and pt.original_unit:
            if low is not None:
                conv_l = convert_measurement_value(canon, low, pt.original_unit, chart_unit)
                low = conv_l[0] if conv_l else None
            if high is not None:
                conv_h = convert_measurement_value(canon, high, pt.original_unit, chart_unit)
                high = conv_h[0] if conv_h else None
        if low is not None or high is not None:
            bounds_seen.append((low, high))

    if bounds_seen and chart_unit:
        first_low, first_high = bounds_seen[0]
        consistent = all(
            (
                (low is None and first_low is None)
                or (low is not None and first_low is not None and abs(low - first_low) <= 0.05)
            )
            and (
                (high is None and first_high is None)
                or (high is not None and first_high is not None and abs(high - first_high) <= 0.05)
            )
            for low, high in bounds_seen
        )
        if consistent and (first_low is not None or first_high is not None):
            ref_band = BiomarkerReferenceBand(
                ref_low=first_low,
                ref_high=first_high,
                unit=chart_unit,
                is_consistent_across_reports=True,
                source_note=f"Printed laboratory reference range ({chart_unit}) is consistent across available reports.",
            )
            ref_note = ref_band.source_note
        else:
            ref_note = (
                "Laboratory reference ranges differ across reports, so no combined range band is drawn. "
                "Compare each point against its own report's printed reference range."
            )

    insufficient_reason: Optional[str] = None
    guidance: Optional[str] = None
    if not chartable_points:
        if all(o.original_value_num is None for o in observations):
            insufficient_reason = "non_numeric"
            guidance = "This biomarker only contains non-numeric/qualitative results and cannot be plotted on a numeric trend line."
        else:
            insufficient_reason = "incompatible_units"
            guidance = "Observations lack compatible or specified units, so they cannot be safely combined on one chart."
    elif len(chartable_points) < 2:
        if incompatible_observations:
            insufficient_reason = "incompatible_units"
            guidance = (
                "Additional observations use incompatible or missing units without a validated conversion rule "
                "and were excluded from the trend line."
            )
        else:
            insufficient_reason = "single_observation"
            guidance = "Only 1 compatible observation is available. Upload another report containing this biomarker to view change over time."
    elif missing_dates_count > 0:
        insufficient_reason = "missing_dates"
        guidance = (
            f"{missing_dates_count} observation(s) come from reports without a printed report date "
            "and use upload date as a fallback position."
        )

    return BiomarkerTrendResponse(
        canonical_name=canon,
        display_name=display_name,
        observations=observations,
        chart_unit=chart_unit,
        chartable_points=chartable_points,
        incompatible_observations=incompatible_observations,
        reference_band=ref_band,
        reference_range_note=ref_note,
        missing_dates_count=missing_dates_count,
        unverified_count=unverified_count,
        insufficient_data_reason=insufficient_reason,
        next_step_guidance=guidance,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )


def _pick_preferred_measurement(rows: List[ExtractedMeasurement]) -> ExtractedMeasurement:
    return sorted(
        rows,
        key=lambda m: (
            0 if not m.is_uncertain else 1,
            0 if m.measured_value_num is not None else 1,
            -m.confidence,
        ),
    )[0]


def _reference_ranges_differ(m_early: ExtractedMeasurement, m_late: ExtractedMeasurement) -> bool:
    if m_early.ref_low is not None and m_late.ref_low is not None:
        if abs(m_early.ref_low - m_late.ref_low) > 0.05:
            return True
    if m_early.ref_high is not None and m_late.ref_high is not None:
        if abs(m_early.ref_high - m_late.ref_high) > 0.05:
            return True
    if bool(m_early.reference_range_raw) != bool(m_late.reference_range_raw):
        return True
    return False


def compare_two_reports(
    report_a: Report,
    meas_a: List[ExtractedMeasurement],
    has_exp_a: bool,
    report_b: Report,
    meas_b: List[ExtractedMeasurement],
    has_exp_b: bool,
) -> TrendCompareResponse:
    ordered = sorted(
        [(report_a, meas_a, has_exp_a), (report_b, meas_b, has_exp_b)],
        key=lambda pair: report_sort_key(pair[0]),
    )
    (early_rep, early_meas, early_exp), (late_rep, late_meas, late_exp) = ordered

    early_by_canon: Dict[str, List[ExtractedMeasurement]] = defaultdict(list)
    late_by_canon: Dict[str, List[ExtractedMeasurement]] = defaultdict(list)
    for m in early_meas:
        early_by_canon[m.canonical_name].append(m)
    for m in late_meas:
        late_by_canon[m.canonical_name].append(m)

    common_canons = sorted(set(early_by_canon.keys()) & set(late_by_canon.keys()))
    early_only = sorted(
        get_biomarker_display_name(c, [m.test_name for m in early_by_canon[c]])
        for c in set(early_by_canon.keys()) - set(late_by_canon.keys())
    )
    late_only = sorted(
        get_biomarker_display_name(c, [m.test_name for m in late_by_canon[c]])
        for c in set(late_by_canon.keys()) - set(early_by_canon.keys())
    )

    rows: List[BiomarkerComparisonRow] = []
    compatible_canons: Set[str] = set()
    incompatible_count = 0
    warnings: List[str] = []

    early_has_date = parse_report_date(early_rep.report_date) is not None
    late_has_date = parse_report_date(late_rep.report_date) is not None
    if not early_has_date or not late_has_date:
        warnings.append(
            "At least one selected report does not have a printed report date; chronological ordering uses upload timestamp as fallback."
        )

    for canon in common_canons:
        m1 = _pick_preferred_measurement(early_by_canon[canon])
        m2 = _pick_preferred_measurement(late_by_canon[canon])
        display = get_biomarker_display_name(canon, [m2.test_name, m1.test_name])
        v1_verified = is_observation_verified(m1, early_rep)
        v2_verified = is_observation_verified(m2, late_rep)

        uncertainty_parts = []
        if not v1_verified:
            uncertainty_parts.append(f"Earlier reading has lower verification confidence ({round(m1.confidence * 100)}%)")
        if not v2_verified:
            uncertainty_parts.append(f"Later reading has lower verification confidence ({round(m2.confidence * 100)}%)")
        uncertainty_warning = "; ".join(uncertainty_parts) if uncertainty_parts else None

        ranges_differ = _reference_ranges_differ(m1, m2)

        # Check numeric values
        if m1.measured_value_num is None or m2.measured_value_num is None:
            incompatible_count += 1
            rows.append(
                BiomarkerComparisonRow(
                    canonical_name=canon,
                    display_name=display,
                    earlier_test_name=m1.test_name,
                    later_test_name=m2.test_name,
                    earlier_value_raw=m1.measured_value_raw,
                    earlier_value_num=m1.measured_value_num,
                    earlier_unit=m1.unit,
                    earlier_reference_range=m1.reference_range_raw,
                    earlier_confidence=m1.confidence,
                    earlier_is_verified=v1_verified,
                    later_value_raw=m2.measured_value_raw,
                    later_value_num=m2.measured_value_num,
                    later_unit=m2.unit,
                    later_reference_range=m2.reference_range_raw,
                    later_confidence=m2.confidence,
                    later_is_verified=v2_verified,
                    comparison_status="unavailable_non_numeric",
                    direction="unavailable",
                    reference_ranges_differ=ranges_differ,
                    availability_reason="Comparison unavailable because one or both observations are non-numeric.",
                    uncertainty_warning=uncertainty_warning,
                )
            )
            continue

        # Check units present
        if not (m1.unit and m1.unit.strip()) or not (m2.unit and m2.unit.strip()):
            incompatible_count += 1
            rows.append(
                BiomarkerComparisonRow(
                    canonical_name=canon,
                    display_name=display,
                    earlier_test_name=m1.test_name,
                    later_test_name=m2.test_name,
                    earlier_value_raw=m1.measured_value_raw,
                    earlier_value_num=m1.measured_value_num,
                    earlier_unit=m1.unit,
                    earlier_reference_range=m1.reference_range_raw,
                    earlier_confidence=m1.confidence,
                    earlier_is_verified=v1_verified,
                    later_value_raw=m2.measured_value_raw,
                    later_value_num=m2.measured_value_num,
                    later_unit=m2.unit,
                    later_reference_range=m2.reference_range_raw,
                    later_confidence=m2.confidence,
                    later_is_verified=v2_verified,
                    comparison_status="unavailable_missing_unit",
                    direction="unavailable",
                    reference_ranges_differ=ranges_differ,
                    availability_reason="Comparison unavailable because unit information is missing on one or both reports.",
                    uncertainty_warning=uncertainty_warning,
                )
            )
            continue

        # Convert earlier value into later report's normalized unit if compatible/validated
        target_unit = normalize_unit(m2.unit)
        converted_early = convert_measurement_value(canon, m1.measured_value_num, m1.unit, target_unit)
        if converted_early is None or target_unit is None:
            incompatible_count += 1
            rows.append(
                BiomarkerComparisonRow(
                    canonical_name=canon,
                    display_name=display,
                    earlier_test_name=m1.test_name,
                    later_test_name=m2.test_name,
                    earlier_value_raw=m1.measured_value_raw,
                    earlier_value_num=m1.measured_value_num,
                    earlier_unit=m1.unit,
                    earlier_reference_range=m1.reference_range_raw,
                    earlier_confidence=m1.confidence,
                    earlier_is_verified=v1_verified,
                    later_value_raw=m2.measured_value_raw,
                    later_value_num=m2.measured_value_num,
                    later_unit=m2.unit,
                    later_reference_range=m2.reference_range_raw,
                    later_confidence=m2.confidence,
                    later_is_verified=v2_verified,
                    comparison_status="unavailable_incompatible_units",
                    direction="unavailable",
                    reference_ranges_differ=ranges_differ,
                    availability_reason=(
                        f"Comparison unavailable: incompatible units ({m1.unit} vs {m2.unit}) "
                        "without a validated conversion rule."
                    ),
                    uncertainty_warning=uncertainty_warning,
                )
            )
            continue

        early_conv_num, conv_note, conv_applied = converted_early
        late_conv_num = m2.measured_value_num
        abs_diff = round(late_conv_num - early_conv_num, 4)

        if abs(abs_diff) < 1e-9:
            direction = "unchanged"
        elif abs_diff > 0:
            direction = "increased"
        else:
            direction = "decreased"

        pct_diff: Optional[float] = None
        pct_note: Optional[str] = None
        if abs(early_conv_num) < 1e-12:
            pct_note = "Percentage difference is undefined because the earlier value is 0."
        else:
            pct_diff = round((abs_diff / abs(early_conv_num)) * 100.0, 2)

        # Check reference range difference accounting for unit conversion
        if conv_applied and m1.ref_low is not None and m2.ref_low is not None:
            conv_ref_low = convert_measurement_value(canon, m1.ref_low, m1.unit, target_unit)
            conv_ref_high = (
                convert_measurement_value(canon, m1.ref_high, m1.unit, target_unit)
                if m1.ref_high is not None
                else None
            )
            ranges_differ = False
            if conv_ref_low and abs(conv_ref_low[0] - m2.ref_low) > 0.1:
                ranges_differ = True
            if conv_ref_high and m2.ref_high is not None and abs(conv_ref_high[0] - m2.ref_high) > 0.1:
                ranges_differ = True

        compatible_canons.add(canon)
        rows.append(
            BiomarkerComparisonRow(
                canonical_name=canon,
                display_name=display,
                earlier_test_name=m1.test_name,
                later_test_name=m2.test_name,
                earlier_value_raw=m1.measured_value_raw,
                earlier_value_num=m1.measured_value_num,
                earlier_unit=m1.unit,
                earlier_reference_range=m1.reference_range_raw,
                earlier_confidence=m1.confidence,
                earlier_is_verified=v1_verified,
                later_value_raw=m2.measured_value_raw,
                later_value_num=m2.measured_value_num,
                later_unit=m2.unit,
                later_reference_range=m2.reference_range_raw,
                later_confidence=m2.confidence,
                later_is_verified=v2_verified,
                comparison_status="comparable_converted" if conv_applied else "comparable_exact",
                comparison_unit=target_unit,
                conversion_applied=conv_applied,
                conversion_note=conv_note,
                earlier_converted_num=early_conv_num,
                later_converted_num=late_conv_num,
                absolute_difference=abs_diff,
                percent_difference=pct_diff,
                percent_difference_note=pct_note,
                direction=direction,
                reference_ranges_differ=ranges_differ,
                availability_reason=None,
                uncertainty_warning=uncertainty_warning,
            )
        )

    if any(r.reference_ranges_differ for r in rows):
        warnings.append(
            "One or more biomarkers have different printed laboratory reference ranges between the two reports. Always evaluate each value against its own report's range."
        )

    insufficient_reason: Optional[str] = None
    guidance: Optional[str] = None
    if not rows:
        insufficient_reason = "no_common_biomarkers"
        guidance = "No common biomarkers were found between these two reports. Select two reports from similar panels (for example, two CBC or Lipid reports)."
    elif len(compatible_canons) == 0:
        insufficient_reason = "incompatible_units"
        guidance = "Common biomarkers were found, but none could be safely compared due to incompatible or missing units."

    early_item = build_timeline_item(early_rep, early_meas, early_exp, compatible_canons)
    late_item = build_timeline_item(late_rep, late_meas, late_exp, compatible_canons)

    return TrendCompareResponse(
        earlier_report=early_item,
        later_report=late_item,
        common_biomarkers=rows,
        compatible_count=len(compatible_canons),
        incompatible_count=incompatible_count,
        earlier_only_biomarkers=early_only,
        later_only_biomarkers=late_only,
        insufficient_data_reason=insufficient_reason,
        next_step_guidance=guidance,
        warnings=warnings,
        disclaimer=EDUCATIONAL_DISCLAIMER,
    )


def prepare_verified_trend_context(
    reports: List[Report],
    measurements_by_report: Dict[str, List[ExtractedMeasurement]],
    canonical_name_filter: Optional[str] = None,
) -> Tuple[List[Dict[str, Any]], List[str], List[str], int]:
    """
    Build strictly verified, unit-compatible series for AI trend explanation.
    Returns (verified_series, excluded_unverified_notes, incompatible_notes, missing_dates_count).
    """
    ordered_reports = sorted(reports, key=report_sort_key)
    target_canon: Optional[str] = None
    if canonical_name_filter and canonical_name_filter.strip():
        target_canon = canonicalize_test_name(canonical_name_filter.strip())

    grouped: Dict[str, List[Tuple[Report, ExtractedMeasurement]]] = defaultdict(list)
    for rep in ordered_reports:
        for m in measurements_by_report.get(str(rep.id), []):
            if target_canon and m.canonical_name != target_canon and m.canonical_name != canonical_name_filter.strip().lower():
                continue
            grouped[m.canonical_name].append((rep, m))

    verified_series: List[Dict[str, Any]] = []
    excluded_unverified_notes: List[str] = []
    incompatible_notes: List[str] = []
    missing_dates_count = 0

    for canon in sorted(grouped.keys()):
        pairs = grouped[canon]
        verified_pairs: List[Tuple[Report, ExtractedMeasurement]] = []
        for rep, m in pairs:
            parsed_date = parse_report_date(rep.report_date)
            eff_date = parsed_date.isoformat() if parsed_date else rep.created_at.date().isoformat()
            if is_observation_verified(m, rep):
                verified_pairs.append((rep, m))
            else:
                reason = "low-confidence / unverified extraction"
                if m.measured_value_num is None:
                    reason = "non-numeric reading"
                elif not (m.unit and m.unit.strip()):
                    reason = "missing unit"
                elif rep.extraction_status == "low_confidence":
                    reason = "low-confidence source report"
                excluded_unverified_notes.append(
                    f"{m.test_name} from '{rep.title}' ({eff_date}) excluded ({reason}; confidence {round(m.confidence * 100)}%)."
                )

        if not verified_pairs:
            continue

        chart_unit = _choose_chart_unit(canon, verified_pairs)
        if not chart_unit:
            continue

        compatible_points: List[Dict[str, Any]] = []
        ref_bounds: List[Tuple[Optional[float], Optional[float]]] = []
        seen_reports: Set[str] = set()

        for rep, m in verified_pairs:
            converted = convert_measurement_value(canon, m.measured_value_num or 0.0, m.unit, chart_unit)
            if converted is None:
                incompatible_notes.append(
                    f"{m.test_name} from '{rep.title}' used incompatible unit '{m.unit}' vs '{chart_unit}' and was separated."
                )
                continue

            norm_val, conv_note, conv_applied = converted
            parsed_date = parse_report_date(rep.report_date)
            has_date = parsed_date is not None
            if not has_date:
                missing_dates_count += 1
            eff_date = parsed_date.isoformat() if parsed_date else rep.created_at.date().isoformat()

            seen_reports.add(str(rep.id))
            compatible_points.append(
                {
                    "report_id": str(rep.id),
                    "report_title": rep.title,
                    "report_date": eff_date,
                    "has_report_date": has_date,
                    "original_value_raw": m.measured_value_raw,
                    "original_unit": m.unit,
                    "normalized_value_num": norm_val,
                    "normalized_unit": chart_unit,
                    "conversion_applied": conv_applied,
                    "conversion_note": conv_note,
                    "reference_range_raw": m.reference_range_raw,
                    "abnormality_flag": m.abnormality_flag,
                }
            )

            low = m.ref_low
            high = m.ref_high
            if conv_applied and m.unit:
                if low is not None:
                    c_low = convert_measurement_value(canon, low, m.unit, chart_unit)
                    low = c_low[0] if c_low else None
                if high is not None:
                    c_high = convert_measurement_value(canon, high, m.unit, chart_unit)
                    high = c_high[0] if c_high else None
            if low is not None or high is not None:
                ref_bounds.append((low, high))

        if len(compatible_points) < 2 or len(seen_reports) < 2:
            continue

        first_num = compatible_points[0]["normalized_value_num"]
        last_num = compatible_points[-1]["normalized_value_num"]
        abs_diff = round(last_num - first_num, 4)

        if abs(abs_diff) < 1e-9:
            direction = "unchanged"
        elif abs_diff > 0:
            direction = "increased"
        else:
            direction = "decreased"

        pct_diff: Optional[float] = None
        pct_note: Optional[str] = None
        if abs(first_num) < 1e-12:
            pct_note = "Percentage change undefined because earlier value is 0"
        else:
            pct_diff = round((abs_diff / abs(first_num)) * 100.0, 2)

        ranges_differ = False
        if len(ref_bounds) >= 2:
            b0_low, b0_high = ref_bounds[0]
            for b_low, b_high in ref_bounds[1:]:
                if (b_low is None) != (b0_low is None) or (
                    b_low is not None and b0_low is not None and abs(b_low - b0_low) > 0.1
                ):
                    ranges_differ = True
                if (b_high is None) != (b0_high is None) or (
                    b_high is not None and b0_high is not None and abs(b_high - b0_high) > 0.1
                ):
                    ranges_differ = True

        display = get_biomarker_display_name(canon, [m.test_name for _, m in verified_pairs])
        verified_series.append(
            {
                "canonical_name": canon,
                "display_name": display,
                "unit": chart_unit,
                "points": compatible_points,
                "abs_diff": abs_diff,
                "pct_diff": pct_diff,
                "pct_note": pct_note,
                "direction": direction,
                "reference_ranges_differ": ranges_differ,
            }
        )

    return verified_series, excluded_unverified_notes, incompatible_notes, missing_dates_count
