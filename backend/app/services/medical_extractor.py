import re
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple


# Canonical test alias map for consistent matching across reports & knowledge lookup
# NOTE: This never alters display names, measured values, or units!
CANONICAL_TEST_ALIASES: Dict[str, str] = {
    "hemoglobin": "hemoglobin",
    "haemoglobin": "hemoglobin",
    "hb": "hemoglobin",
    "hgb": "hemoglobin",
    "wbc": "wbc_count",
    "wbc count": "wbc_count",
    "total wbc": "wbc_count",
    "total leukocyte count": "wbc_count",
    "tlc": "wbc_count",
    "rbc": "rbc_count",
    "rbc count": "rbc_count",
    "red blood cell": "rbc_count",
    "platelet": "platelet_count",
    "platelets": "platelet_count",
    "platelet count": "platelet_count",
    "hematocrit": "hematocrit",
    "haematocrit": "hematocrit",
    "pcv": "hematocrit",
    "hct": "hematocrit",
    "mcv": "mcv",
    "mch": "mch",
    "mchc": "mchc",
    "fasting blood sugar": "glucose_fasting",
    "fasting blood glucose": "glucose_fasting",
    "fbs": "glucose_fasting",
    "blood sugar fasting": "glucose_fasting",
    "glucose fasting": "glucose_fasting",
    "random blood sugar": "glucose_random",
    "rbs": "glucose_random",
    "post prandial blood sugar": "glucose_pp",
    "ppbs": "glucose_pp",
    "hba1c": "hba1c",
    "glycated hemoglobin": "hba1c",
    "total cholesterol": "total_cholesterol",
    "cholesterol total": "total_cholesterol",
    "cholesterol": "total_cholesterol",
    "ldl": "ldl_cholesterol",
    "ldl cholesterol": "ldl_cholesterol",
    "hdl": "hdl_cholesterol",
    "hdl cholesterol": "hdl_cholesterol",
    "triglycerides": "triglycerides",
    "tsh": "tsh",
    "thyroid stimulating hormone": "tsh",
    "creatinine": "creatinine",
    "serum creatinine": "creatinine",
    "urea": "blood_urea",
    "blood urea": "blood_urea",
    "bun": "bun",
    "uric acid": "uric_acid",
    "sgot": "ast",
    "ast": "ast",
    "sgpt": "alt",
    "alt": "alt",
    "total bilirubin": "total_bilirubin",
    "bilirubin total": "total_bilirubin",
    "vitamin d": "vitamin_d",
    "25-oh vitamin d": "vitamin_d",
    "vitamin b12": "vitamin_b12",
    "ferritin": "ferritin",
    "sodium": "sodium",
    "potassium": "potassium",
    "esr": "esr",
}

SKIP_LINE_KEYWORDS = (
    "patient name",
    "doctor",
    "referred by",
    "lab no",
    "sample",
    "collected",
    "reported",
    "report date",
    "test name",
    "investigation",
    "reference range",
    "biological ref",
    "method",
    "page ",
    "end of report",
    "age",
    "gender",
    "sex",
    "phone",
    "address",
    "reg no",
    "demo",
    "laboratory",
    "diagnostic",
    "hospital",
    "clinic",
    "department",
    "tel:",
    "fax",
    "www.",
)

UNIT_PATTERN = (
    r"(?:g/dL|gm/dL|gm%|mg%|g/L|mg/dL|mmol/L|µmol/L|umol/L|mEq/L|U/L|IU/L|IU/mL|mIU/mL|µIU/mL|uIU/mL|mIU/L|"
    r"ng/mL|ng/dL|pg/mL|µg/dL|ug/dL|cells/cu\.?mm|/cu\.?mm|cells/cumm|/cumm|/µL|/uL|10\^3/[µu]L|10\^6/[µu]L|K/µL|M/µL|"
    r"lakhs/cu\.?mm|lakhs/cumm|L/cumm|mill/cumm|fL|pg|%|mm/hr|mm/1st hr|seconds|sec)"
)

NUM_TOKEN = r"\d+(?:,\d{2,3})*(?:\.\d+)?"
RANGE_PATTERN = rf"({NUM_TOKEN})\s*(?:-|to|–|—)\s*({NUM_TOKEN})"
ONE_SIDED_RANGE_PATTERN = rf"(?:(<=|<|>=|>|up\s*to|below|under|above)\s*({NUM_TOKEN}))"
VALUE_PATTERN = rf"([<>]?\s*{NUM_TOKEN})"


@dataclass
class ExtractedMeasurementCandidate:
    test_name: str
    canonical_name: str
    measured_value_raw: str
    measured_value_num: Optional[float]
    unit: Optional[str]
    reference_range_raw: Optional[str]
    ref_low: Optional[float]
    ref_high: Optional[float]
    abnormality_flag: str
    report_flag_raw: Optional[str]
    confidence: float
    is_uncertain: bool


@dataclass
class StructuredExtractionResult:
    report_date: Optional[str]
    patient_label: Optional[str]
    measurements: List[ExtractedMeasurementCandidate]
    overall_confidence: float
    extraction_status: str  # verified | needs_review | low_confidence
    uncertainty_reasons: List[str]


def canonicalize_test_name(name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s\-]", " ", name.lower())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if cleaned in CANONICAL_TEST_ALIASES:
        return CANONICAL_TEST_ALIASES[cleaned]
    for alias, canon in CANONICAL_TEST_ALIASES.items():
        if alias in cleaned:
            return canon
    return re.sub(r"\s+", "_", cleaned)[:100] or "unknown_test"


def _to_float(raw: str) -> Optional[float]:
    try:
        cleaned = raw.replace(",", "").lstrip("<> ").strip()
        return float(cleaned)
    except ValueError:
        return None


def _extract_report_date(text: str) -> Optional[str]:
    patterns = [
        r"(?:Report\s*Date|Date\s*of\s*Report|Collected\s*On|Sample\s*Date|Date)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2})",
        r"(?:Report\s*Date|Date\s*of\s*Report|Collected\s*On|Sample\s*Date|Date)\s*[:\-]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})",
        r"(?:Report\s*Date|Date\s*of\s*Report|Date)\s*[:\-]?\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})",
    ]
    for pat in patterns:
        m = re.search(pat, text, flags=re.IGNORECASE)
        if m:
            return m.group(1).strip()
    return None


def _extract_patient_label(text: str) -> Optional[str]:
    m = re.search(
        r"(?:Patient\s*(?:Name|ID)|UHID|MRN)\s*[:\-]\s*([A-Za-z0-9\s\.\-]{2,50})",
        text,
        flags=re.IGNORECASE,
    )
    if m:
        val = m.group(1).strip().splitlines()[0].strip()
        # Avoid capturing full header lines
        val = re.split(r"\s{2,}|\bAge\b|\bSex\b|\bGender\b", val, flags=re.IGNORECASE)[0].strip()
        if val:
            return val[:80]
    return None


def _parse_measurement_line(line: str, ocr_confidence: float) -> Optional[ExtractedMeasurementCandidate]:
    stripped = line.strip()
    if len(stripped) < 5:
        return None
    lower = stripped.lower()
    if any(k in lower for k in SKIP_LINE_KEYWORDS):
        return None

    # Must contain at least one digit
    if not re.search(r"\d", stripped):
        return None

    # Strategy 1: Tabular or multi-space columns: "Hemoglobin    10.0    g/dL    12.0 - 15.5   Low"
    # Or one-sided ranges: "Total Cholesterol  215  mg/dL  < 200"
    range_match = re.search(RANGE_PATTERN, stripped)
    one_sided_match = None if range_match else re.search(ONE_SIDED_RANGE_PATTERN, stripped, flags=re.IGNORECASE)
    ref_low: Optional[float] = None
    ref_high: Optional[float] = None
    ref_raw: Optional[str] = None
    one_sided_op: Optional[str] = None

    working = stripped
    if range_match:
        ref_raw = f"{range_match.group(1)} - {range_match.group(2)}"
        ref_low = _to_float(range_match.group(1))
        ref_high = _to_float(range_match.group(2))
        before_range = stripped[: range_match.start()].strip()
        after_range = stripped[range_match.end() :].strip()
        if re.search(r"\d", before_range):
            working = before_range
    elif one_sided_match:
        before_range = stripped[: one_sided_match.start()].strip()
        if re.search(r"\d", before_range):
            op_raw = one_sided_match.group(1).strip().lower()
            bound_val = _to_float(one_sided_match.group(2))
            if op_raw in ("<", "<=", "up to", "upto", "below", "under") or op_raw.startswith("up"):
                one_sided_op = "<=" if op_raw in ("<=", "up to", "upto") or op_raw.startswith("up") else "<"
                ref_high = bound_val
                ref_raw = f"{one_sided_op} {one_sided_match.group(2)}"
            else:
                one_sided_op = ">=" if op_raw == ">=" else ">"
                ref_low = bound_val
                ref_raw = f"{one_sided_op} {one_sided_match.group(2)}"
            working = before_range
            after_range = stripped[one_sided_match.end() :].strip()
        else:
            after_range = ""
    else:
        after_range = ""

    # Match test name followed by value and optional unit
    pattern = re.compile(
        rf"^(?P<name>[A-Za-z][A-Za-z0-9\s\(\)\-\/\.]{{1,65}}?)"
        rf"(?:\s*[:\|]\s*|\s{{2,}}|\s+)"
        rf"(?P<val>{VALUE_PATTERN})"
        rf"(?:\s*(?P<unit>{UNIT_PATTERN}))?"
        rf"(?:\s*(?P<flag>\b(?:High|Low|H|L|Normal|Borderline)\b|\*))?",
        flags=re.IGNORECASE,
    )
    m = pattern.search(working)
    if not m:
        return None

    test_name = re.sub(r"[:\|]+$", "", m.group("name")).strip()
    if len(test_name) < 2 or test_name.isdigit():
        return None

    val_raw = re.sub(r"\s+", "", m.group("val"))
    val_num = _to_float(val_raw)
    unit = m.group("unit").strip() if m.group("unit") else None

    # Look for unit in after_range if not found right after value
    if not unit and after_range:
        u_match = re.search(rf"({UNIT_PATTERN})", after_range, flags=re.IGNORECASE)
        if u_match:
            unit = u_match.group(1).strip()

    flag_raw = m.group("flag").strip() if m.group("flag") else None
    if not flag_raw and after_range:
        f_match = re.search(r"\b(High|Low|H|L|Normal|Abnormal)\b", after_range, flags=re.IGNORECASE)
        if f_match:
            flag_raw = f_match.group(1).strip()

    canonical = canonicalize_test_name(test_name)
    is_known_alias = canonical in CANONICAL_TEST_ALIASES.values()
    if not unit and not ref_raw and not is_known_alias:
        return None

    # Determine abnormality flag strictly using THIS report's printed reference range
    abnormality = "uncertain"
    is_uncertain = False
    row_conf = ocr_confidence

    if val_num is None:
        abnormality = "uncertain"
        is_uncertain = True
        row_conf *= 0.6
    elif ref_low is not None and ref_high is not None and ref_low <= ref_high:
        if val_num < ref_low or val_num > ref_high:
            abnormality = "outside_range"
        else:
            abnormality = "normal"
    elif one_sided_op == "<" and ref_high is not None:
        abnormality = "normal" if val_num < ref_high else "outside_range"
    elif one_sided_op == "<=" and ref_high is not None:
        abnormality = "normal" if val_num <= ref_high else "outside_range"
    elif one_sided_op == ">" and ref_low is not None:
        abnormality = "normal" if val_num > ref_low else "outside_range"
    elif one_sided_op == ">=" and ref_low is not None:
        abnormality = "normal" if val_num >= ref_low else "outside_range"
    else:
        abnormality = "uncertain"
        is_uncertain = True
        row_conf *= 0.8

    if not unit:
        row_conf *= 0.9

    if ocr_confidence < 0.72:
        is_uncertain = True

    return ExtractedMeasurementCandidate(
        test_name=test_name,
        canonical_name=canonicalize_test_name(test_name),
        measured_value_raw=val_raw,
        measured_value_num=val_num,
        unit=unit,
        reference_range_raw=ref_raw,
        ref_low=ref_low,
        ref_high=ref_high,
        abnormality_flag=abnormality,
        report_flag_raw=flag_raw,
        confidence=round(min(max(row_conf, 0.1), 0.99), 3),
        is_uncertain=is_uncertain,
    )


def extract_structured_medical_data(
    raw_text: str,
    ocr_confidence: float,
    extraction_warnings: Optional[List[str]] = None,
) -> StructuredExtractionResult:
    uncertainty_reasons = list(extraction_warnings or [])

    if not raw_text.strip():
        uncertainty_reasons.append("No readable text could be extracted from the uploaded file.")
        return StructuredExtractionResult(
            report_date=None,
            patient_label=None,
            measurements=[],
            overall_confidence=0.15,
            extraction_status="low_confidence",
            uncertainty_reasons=uncertainty_reasons,
        )

    report_date = _extract_report_date(raw_text)
    patient_label = _extract_patient_label(raw_text)

    measurements: List[ExtractedMeasurementCandidate] = []
    seen_keys = set()
    for line in raw_text.splitlines():
        cand = _parse_measurement_line(line, ocr_confidence)
        if cand:
            dedup_key = (cand.canonical_name, cand.measured_value_raw)
            if dedup_key not in seen_keys:
                seen_keys.add(dedup_key)
                measurements.append(cand)

    if not measurements:
        uncertainty_reasons.append(
            "No structured lab test rows were automatically detected. Please review the original report preview or upload a clearer copy."
        )
        overall = round(min(ocr_confidence, 0.45), 3)
        return StructuredExtractionResult(
            report_date=report_date,
            patient_label=patient_label,
            measurements=[],
            overall_confidence=overall,
            extraction_status="low_confidence",
            uncertainty_reasons=uncertainty_reasons,
        )

    uncertain_count = sum(1 for m in measurements if m.is_uncertain)
    missing_range_count = sum(1 for m in measurements if not m.reference_range_raw)
    if missing_range_count > 0:
        uncertainty_reasons.append(
            f"{missing_range_count} measurement(s) did not have a clearly printed reference range on the report."
        )

    overall = round(sum(m.confidence for m in measurements) / len(measurements), 3)
    if overall >= 0.85 and uncertain_count == 0:
        status_label = "verified"
    elif overall >= 0.60:
        status_label = "needs_review"
    else:
        status_label = "low_confidence"

    return StructuredExtractionResult(
        report_date=report_date,
        patient_label=patient_label,
        measurements=measurements,
        overall_confidence=overall,
        extraction_status=status_label,
        uncertainty_reasons=uncertainty_reasons,
    )
