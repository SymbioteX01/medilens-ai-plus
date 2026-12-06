import re
import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple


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

REPORT_CATEGORY_LABELS: Dict[str, str] = {
    "upper_gi_endoscopy": "Upper GI Endoscopy / Gastroscopy",
    "colonoscopy": "Colonoscopy",
    "histopathology_biopsy": "Histopathology / Biopsy",
    "ultrasound": "Ultrasound (USG / Sonography)",
    "xray": "X-Ray (Radiograph)",
    "ct_mri": "CT / MRI Report",
    "ecg": "ECG (Electrocardiogram)",
    "blood_investigation": "Blood Investigation / Lab Report",
    "other_clinical": "Clinical Document",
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

CLINICAL_TERM_PATTERNS: Tuple[Tuple[str, str], ...] = (
    (r"\b(?:oesophagitis|esophagitis)(?:\s+(?:la\s*)?grade\s*[a-d])?\b", "Esophagitis / Oesophagitis"),
    (r"\b(?:antral\s+)?gastritis\b", "Gastritis"),
    (r"\bpangastritis\b", "Pangastritis"),
    (r"\bduodenitis\b", "Duodenitis"),
    (r"\berythema(?:tous)?\b", "Erythema (mucosal redness)"),
    (r"\berosion(?:s)?\b", "Mucosal erosions"),
    (r"\bulcer(?:ation|s)?\b", "Ulcer"),
    (r"\bhiat(?:al|us)\s+hernia\b", "Hiatal hernia"),
    (r"\bmucosal\s+edema\b|\boedema\b", "Mucosal edema"),
    (r"\bnodularity\b|\bnodular\b", "Nodularity"),
    (r"\bbile\s+reflux\b", "Bile reflux"),
    (r"\blax\s+(?:les|ge\s*junction|lower\s+esophageal\s+sphincter)\b", "Lax GE junction / LES"),
    (r"\bbarrett(?:'?s)?\b", "Barrett's esophagus"),
    (r"\bpolyp(?:s|oid)?\b", "Polyp"),
    (r"\bvarices\b|\bvariceal\b", "Varices"),
    (r"\bstricture\b|\bstenosis\b", "Stricture / Narrowing"),
    (r"\bh\.?\s*pylori\b|\bhelicobacter\s+pylori\b", "H. pylori"),
    (r"\brut\b|\brapid\s+urease\s+test\b", "Rapid Urease Test (RUT)"),
    (r"\bbiopsy\b", "Biopsy"),
    (r"\bdiverticul(?:a|osis|itis)\b", "Diverticula"),
    (r"\bhaemorrhoid(?:s)?\b|\bhemorrhoid(?:s)?\b", "Hemorrhoids"),
    (r"\bfatty\s+liver\b|\bhepatic\s+steatosis\b", "Hepatic steatosis (fatty liver)"),
    (r"\bcholelithiasis\b|\bgallstone(?:s)?\b|\bcalcul(?:us|i)\b", "Calculi / Stones"),
    (r"\bhydronephrosis\b", "Hydronephrosis"),
    (r"\bcyst(?:s|ic)?\b", "Cyst"),
    (r"\beffusion\b", "Effusion"),
    (r"\bcardiomegaly\b", "Cardiomegaly"),
    (r"\bconsolidation\b", "Consolidation"),
    (r"\bsinus\s+rhythm\b|\btachycardia\b|\bbradycardia\b", "Cardiac rhythm finding"),
    (r"\bst[\-\s]*t\s+changes?\b", "ST-T wave changes"),
    (r"\binflammation\b|\binflammatory\b", "Inflammation"),
    (r"\bhyperplasia\b|\bmetaplasia\b|\bdysplasia\b", "Cellular / mucosal change"),
)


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
    original_text: str = ""
    page_number: int = 1
    verification_status: str = "needs_review"


@dataclass
class ExtractedSectionCandidate:
    id: str
    section_key: str
    section_label: str
    extracted_value: str
    original_text: str
    confidence: float
    page_number: int = 1
    verification_status: str = "needs_review"
    is_uncertain: bool = False
    uncertainty_reason: Optional[str] = None
    clinical_terms: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "section_key": self.section_key,
            "section_label": self.section_label,
            "extracted_value": self.extracted_value,
            "original_text": self.original_text,
            "confidence": self.confidence,
            "page_number": self.page_number,
            "verification_status": self.verification_status,
            "is_uncertain": self.is_uncertain,
            "uncertainty_reason": self.uncertainty_reason,
            "clinical_terms": list(self.clinical_terms),
        }


@dataclass
class StructuredExtractionResult:
    report_date: Optional[str]
    patient_label: Optional[str]
    measurements: List[ExtractedMeasurementCandidate]
    overall_confidence: float
    extraction_status: str  # verified | needs_review | low_confidence
    uncertainty_reasons: List[str]
    report_category: str = "other_clinical"
    report_category_label: str = "Clinical Document"
    structured_sections: List[ExtractedSectionCandidate] = field(default_factory=list)
    clinical_metadata: Dict[str, Any] = field(default_factory=dict)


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


def parse_reference_range_bounds(
    reference_range_raw: Optional[str],
) -> Tuple[Optional[float], Optional[float], Optional[str]]:
    """Parse printed reference range strings into numeric bounds and optional one-sided operator."""
    if not reference_range_raw or not reference_range_raw.strip():
        return None, None, None
    text = reference_range_raw.strip()
    m_range = re.search(RANGE_PATTERN, text)
    if m_range:
        return _to_float(m_range.group(1)), _to_float(m_range.group(2)), None
    m_one = re.search(ONE_SIDED_RANGE_PATTERN, text, flags=re.IGNORECASE)
    if m_one:
        op_raw = m_one.group(1).strip().lower()
        bound_val = _to_float(m_one.group(2))
        if op_raw in ("<", "<=", "up to", "upto", "below", "under") or op_raw.startswith("up"):
            op = "<=" if op_raw in ("<=", "up to", "upto") or op_raw.startswith("up") else "<"
            return None, bound_val, op
        op = ">=" if op_raw == ">=" else ">"
        return bound_val, None, op
    return None, None, None


def compute_abnormality_flag(
    val_num: Optional[float],
    ref_low: Optional[float],
    ref_high: Optional[float],
    one_sided_op: Optional[str] = None,
) -> Tuple[str, bool]:
    if val_num is None:
        return "uncertain", True
    if ref_low is not None and ref_high is not None and ref_low <= ref_high:
        return ("outside_range" if (val_num < ref_low or val_num > ref_high) else "normal"), False
    if one_sided_op == "<" and ref_high is not None:
        return ("normal" if val_num < ref_high else "outside_range"), False
    if one_sided_op == "<=" and ref_high is not None:
        return ("normal" if val_num <= ref_high else "outside_range"), False
    if one_sided_op == ">" and ref_low is not None:
        return ("normal" if val_num > ref_low else "outside_range"), False
    if one_sided_op == ">=" and ref_low is not None:
        return ("normal" if val_num >= ref_low else "outside_range"), False
    return "uncertain", True


def _extract_report_date(text: str) -> Optional[str]:
    patterns = [
        r"(?:Report\s*Date|Date\s*of\s*Report|Procedure\s*Date|Exam\s*Date|Collected\s*On|Sample\s*Date|Dated|Date)\s*[:\-]?\s*(\d{4}-\d{2}-\d{2})",
        r"(?:Report\s*Date|Date\s*of\s*Report|Procedure\s*Date|Exam\s*Date|Collected\s*On|Sample\s*Date|Dated|Date)\s*[:\-]?\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})",
        r"(?:Report\s*Date|Date\s*of\s*Report|Procedure\s*Date|Exam\s*Date|Dated|Date)\s*[:\-]?\s*(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})",
        r"(?:Report\s*Date|Date\s*of\s*Report|Procedure\s*Date|Exam\s*Date|Dated|Date)\s*[:\-]?\s*([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})",
    ]
    for pat in patterns:
        m = re.search(pat, text, flags=re.IGNORECASE)
        if m:
            return m.group(1).strip()
    return None


def _extract_patient_label(text: str) -> Optional[str]:
    m = re.search(
        r"(?:Patient\s*(?:Name|ID)|Name\s*of\s*Patient|UHID|MRN)\s*[:\-]\s*([A-Za-z0-9\s\.\-]{2,50})",
        text,
        flags=re.IGNORECASE,
    )
    if m:
        val = m.group(1).strip().splitlines()[0].strip()
        val = re.split(r"\s{2,}|\bAge\b|\bSex\b|\bGender\b|\bDate\b", val, flags=re.IGNORECASE)[0].strip()
        if val:
            return val[:80]
    return None


def _extract_clinical_terms(text: str) -> List[str]:
    found: List[str] = []
    seen = set()
    for pat, label in CLINICAL_TERM_PATTERNS:
        if re.search(pat, text, flags=re.IGNORECASE) and label not in seen:
            seen.add(label)
            found.append(label)
    return found


def _has_ocr_garble_indicators(text: str) -> bool:
    stripped = text.strip()
    if not stripped:
        return True
    # Unusual density of replacement/noise symbols like ~, ^, `, _ or isolated question marks
    weird_chars = len(re.findall(r"[~^`\\|_]{2,}|\?{2,}|\uFFFD", stripped))
    if weird_chars > 0:
        return True
    # Very low ratio of letters/digits/standard punctuation
    standard = len(re.findall(r"[A-Za-z0-9\s\.,;:\-\(\)\/%\+<>]", stripped))
    if len(stripped) >= 8 and (standard / len(stripped)) < 0.78:
        return True
    return False


def _parse_measurement_line(
    line: str,
    ocr_confidence: float,
    page_number: int = 1,
) -> Optional[ExtractedMeasurementCandidate]:
    stripped = line.strip()
    if len(stripped) < 5:
        return None
    lower = stripped.lower()
    if any(k in lower for k in SKIP_LINE_KEYWORDS):
        return None

    if not re.search(r"\d", stripped):
        return None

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
        # OCR fallback when scanner/OCR drops whitespace between label and numeric value (e.g. 'Hemoglobin11.2g/dL')
        compact_pattern = re.compile(
            rf"^(?P<name>[A-Za-z][A-Za-z0-9\s\(\)\-\/\.]{{1,65}}?[A-Za-z\)])"
            rf"(?P<val>{VALUE_PATTERN})"
            rf"(?:\s*(?P<unit>{UNIT_PATTERN}))?"
            rf"(?:\s*(?P<flag>\b(?:High|Low|H|L|Normal|Borderline)\b|\*))?\s*$",
            flags=re.IGNORECASE,
        )
        m = compact_pattern.search(working)
    if not m:
        return None

    test_name = re.sub(r"[:\|]+$", "", m.group("name")).strip()
    if len(test_name) < 2 or test_name.isdigit():
        return None

    val_raw = re.sub(r"\s+", "", m.group("val"))
    val_num = _to_float(val_raw)
    unit = m.group("unit").strip() if m.group("unit") else None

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

    abnormality, missing_range_uncertain = compute_abnormality_flag(
        val_num, ref_low, ref_high, one_sided_op
    )
    is_uncertain = missing_range_uncertain
    row_conf = ocr_confidence
    if val_num is None:
        row_conf *= 0.6
    elif missing_range_uncertain:
        row_conf *= 0.8

    if not unit:
        row_conf *= 0.9

    if ocr_confidence < 0.72 or _has_ocr_garble_indicators(stripped):
        is_uncertain = True

    clamped_conf = round(min(max(row_conf, 0.1), 0.99), 3)
    if is_uncertain:
        v_status = "uncertain"
    elif clamped_conf >= 0.80:
        v_status = "verified"
    else:
        v_status = "needs_review"

    return ExtractedMeasurementCandidate(
        test_name=test_name,
        canonical_name=canonical,
        measured_value_raw=val_raw,
        measured_value_num=val_num,
        unit=unit,
        reference_range_raw=ref_raw,
        ref_low=ref_low,
        ref_high=ref_high,
        abnormality_flag=abnormality,
        report_flag_raw=flag_raw,
        confidence=clamped_conf,
        is_uncertain=is_uncertain,
        original_text=stripped,
        page_number=page_number,
        verification_status=v_status,
    )


def classify_medical_report(
    raw_text: str,
    title: str = "",
    measurements_count: int = 0,
) -> Tuple[str, str]:
    """
    Classify a medical report into one of the supported clinical document categories
    with tolerance for minor OCR spelling variants.
    """
    combined = f"{title}\n{raw_text}".lower()

    category_rules: List[Tuple[str, List[Tuple[str, int]]]] = [
        (
            "upper_gi_endoscopy",
            [
                (r"\b(?:upper\s*g\.?i\.?\s*endoscopy|ugi\s*endoscopy|gastroscopy|ogd|egd|oesophagogastroduodenoscopy|esophagogastroduodenoscopy)\b", 6),
                (r"\b(?:oesophagus|esophagus|0esophagus|oesophaqus)\b", 3),
                (r"\b(?:stomach|gastric|antrum|pylorus|fundus|incisura)\b", 2),
                (r"\b(?:duodenum|duodenal|d1|d2)\b", 3),
                (r"\b(?:endoscopist|gastroscope|rapid\s+urease|h\.?\s*pylori)\b", 2),
            ],
        ),
        (
            "colonoscopy",
            [
                (r"\b(?:colonoscopy|sigmoidoscopy|lower\s*g\.?i\.?\s*endoscopy)\b", 6),
                (r"\b(?:caecum|cecum|terminal\s+ileum|ileocecal|rectum|sigmoid\s+colon|descending\s+colon|ascending\s+colon|transverse\s+colon)\b", 3),
                (r"\b(?:bowel\s+prep(?:aration)?|polypectomy|anal\s+canal)\b", 2),
            ],
        ),
        (
            "histopathology_biopsy",
            [
                (r"\b(?:histopathology|surgical\s+pathology|biopsy\s+report|cytology)\b", 6),
                (r"\b(?:gross\s+description|microscopic\s+(?:examination|findings)|specimen\s+received)\b", 3),
                (r"\b(?:paraffin\s+block|immunohistochemistry|h\s*&\s*e|h&e|biopsy\s+site)\b", 2),
            ],
        ),
        (
            "ultrasound",
            [
                (r"\b(?:ultrasound|ultrasonography|sonography|\busg\b|color\s+doppler)\b", 6),
                (r"\b(?:echotexture|echogenicity|sonographic|transducer|probe|gall\s*bladder|hepatomegaly)\b", 2),
            ],
        ),
        (
            "xray",
            [
                (r"\b(?:x[\-\s]?ray|radiograph|chest\s+pa|chest\s+ap|skigram)\b", 6),
                (r"\b(?:costophrenic\s+angles?|cardiothoracic\s+ratio|lung\s+fields|bony\s+thorax|hemidiaphragm)\b", 3),
            ],
        ),
        (
            "ct_mri",
            [
                (r"\b(?:ct\s+scan|computed\s+tomography|hrct|cect|ncct|mri\b|magnetic\s+resonance)\b", 6),
                (r"\b(?:t1\s*weighted|t2\s*weighted|flair|dwi|axial|coronal|sagittal|hounsfield|iv\s+contrast)\b", 3),
            ],
        ),
        (
            "ecg",
            [
                (r"\b(?:electrocardiogram|electrocardiograph|\becg\b|\bekg\b|12[\-\s]?lead)\b", 6),
                (r"\b(?:sinus\s+rhythm|pr\s+interval|qrs\s+duration|qtc|st[\-\s]*t|ventricular\s+rate|axis)\b", 3),
            ],
        ),
        (
            "blood_investigation",
            [
                (r"\b(?:complete\s+blood\s+count|\bcbc\b|haemogram|hemogram|lipid\s+profile|liver\s+function|lft|kidney\s+function|kft|thyroid\s+profile|biochemistry|haematology|hematology)\b", 5),
                (r"\b(?:serum|plasma|reference\s+range|biological\s+ref)\b", 2),
            ],
        ),
    ]

    scores: Dict[str, int] = {}
    for cat, rules in category_rules:
        total = 0
        for pat, weight in rules:
            if re.search(pat, combined, flags=re.IGNORECASE):
                total += weight
        if cat == "blood_investigation" and measurements_count >= 2:
            total += 4
        elif cat == "blood_investigation" and measurements_count == 1:
            total += 2
        scores[cat] = total

    best_cat = max(scores, key=lambda c: scores[c])
    if scores[best_cat] >= 3:
        return best_cat, REPORT_CATEGORY_LABELS[best_cat]
    if measurements_count >= 1:
        return "blood_investigation", REPORT_CATEGORY_LABELS["blood_investigation"]
    return "other_clinical", REPORT_CATEGORY_LABELS["other_clinical"]


def _normalize_heading_for_match(text: str) -> str:
    """Normalize common OCR character confusions in section headings only (never alters stored text)."""
    norm = text.lower().strip()
    norm = norm.replace("0", "o").replace("|", "l")
    # Fix common OCR 'rn' -> 'm' or 'q' -> 'g' in headings
    norm = norm.replace("oesophaqus", "oesophagus").replace("esophaqus", "esophagus")
    norm = norm.replace("lmpression", "impression").replace("1mpression", "impression")
    norm = norm.replace("duodenuin", "duodenum")
    norm = re.sub(r"\s+", " ", norm)
    return norm


# Heading patterns per clinical category: (section_key, section_label, regex_pattern)
ENDOSCOPY_HEADING_SPECS: List[Tuple[str, str, str]] = [
    ("procedure_name", "Procedure Name", r"^(?:procedure(?:\s+name)?|examination|study|test\s+name|ugi\s+endoscopy|upper\s+g\.?i\.?\s*endoscopy|gastroscopy|ogd|egd)\b"),
    ("indication", "Indication", r"^(?:indication(?:s)?|clinical\s+(?:history|indication|notes)|complaints|symptoms)\b"),
    ("oesophagus_findings", "Oesophagus Findings", r"^(?:oesophagus|esophagus|oesophageal|esophageal)\b"),
    ("stomach_findings", "Stomach Findings", r"^(?:stomach|gastric(?:\s+mucosa)?|fundus|body|antrum|pylorus)\b"),
    ("duodenum_findings", "Duodenum Findings", r"^(?:duodenum|duodenal(?:\s+bulb)?|d1\s*(?:&|and)?\s*d2)\b"),
    ("biopsy_rut", "Biopsy / H. pylori Test", r"^(?:biopsy|rapid\s+urease\s+test|rut|h\.?\s*pylori)\b"),
    ("impression", "Impression", r"^(?:impression|conclusion|summary|opinion|endoscopic\s+diagnosis|diagnosis)\b"),
    ("recommendations", "Recommendations / Advice", r"^(?:recommendations?|advice|advise|plan|follow[\-\s]?up|remarks|comments?)\b"),
]

COLONOSCOPY_HEADING_SPECS: List[Tuple[str, str, str]] = [
    ("procedure_name", "Procedure Name", r"^(?:procedure(?:\s+name)?|examination|colonoscopy|sigmoidoscopy)\b"),
    ("indication", "Indication", r"^(?:indication(?:s)?|clinical\s+(?:history|indication))\b"),
    ("bowel_preparation", "Bowel Preparation", r"^(?:bowel\s+prep(?:aration)?|preparation)\b"),
    ("rectum_findings", "Rectum & Anal Canal", r"^(?:rectum|anal\s+canal|perianal)\b"),
    ("colon_findings", "Colon Findings", r"^(?:colon|sigmoid|descending\s+colon|transverse\s+colon|ascending\s+colon|caecum|cecum)\b"),
    ("ileum_findings", "Terminal Ileum", r"^(?:terminal\s+ileum|ileum|ileocecal)\b"),
    ("impression", "Impression", r"^(?:impression|conclusion|diagnosis|opinion)\b"),
    ("recommendations", "Recommendations / Advice", r"^(?:recommendations?|advice|plan|follow[\-\s]?up|biopsy)\b"),
]

HISTOPATHOLOGY_HEADING_SPECS: List[Tuple[str, str, str]] = [
    ("procedure_name", "Specimen / Procedure", r"^(?:specimen|nature\s+of\s+specimen|procedure|investigation|histopathology|biopsy)\b"),
    ("indication", "Clinical History", r"^(?:clinical\s+(?:history|details|notes)|indication)\b"),
    ("gross_description", "Gross Description", r"^(?:gross(?:\s+description|\s+appearance|\s+findings)?|macroscopic)\b"),
    ("microscopic_findings", "Microscopic Findings", r"^(?:microscopic(?:\s+examination|\s+description|\s+findings)?|histology)\b"),
    ("impression", "Impression / Pathologic Diagnosis", r"^(?:impression|diagnosis|conclusion|opinion)\b"),
    ("recommendations", "Comment / Advice", r"^(?:comment(?:s)?|note|recommendations?|advice)\b"),
]

IMAGING_HEADING_SPECS: List[Tuple[str, str, str]] = [
    ("procedure_name", "Study / Modality", r"^(?:study|examination|procedure|investigation|modality|scan|ultrasound|usg|x[\-\s]?ray|ct\s+scan|mri)\b"),
    ("indication", "Clinical Indication", r"^(?:indication(?:s)?|clinical\s+(?:history|indication))\b"),
    ("technique", "Technique", r"^(?:technique|protocol|views)\b"),
    ("findings", "Findings / Observations", r"^(?:findings|observations|report|liver|gall\s*bladder|pancreas|spleen|kidneys|lungs|heart|mediastinum|brain|parenchyma)\b"),
    ("impression", "Impression", r"^(?:impression|conclusion|opinion)\b"),
    ("recommendations", "Recommendations / Advice", r"^(?:recommendations?|advice|advise|follow[\-\s]?up|clinical\s+correlation)\b"),
]

ECG_HEADING_SPECS: List[Tuple[str, str, str]] = [
    ("procedure_name", "Procedure", r"^(?:procedure|test|electrocardiogram|ecg|ekg)\b"),
    ("rate_rhythm", "Rate & Rhythm", r"^(?:heart\s+rate|rate|rhythm)\b"),
    ("axis_intervals", "Axis & Intervals", r"^(?:axis|intervals?|pr\s+interval|qrs|qtc)\b"),
    ("findings", "Waveform Findings", r"^(?:findings|st[\-\s]*t|waves?|segments?|morphology)\b"),
    ("impression", "Impression", r"^(?:impression|conclusion|interpretation|summary)\b"),
    ("recommendations", "Recommendations / Advice", r"^(?:recommendations?|advice|clinical\s+correlation)\b"),
]

GENERIC_HEADING_SPECS: List[Tuple[str, str, str]] = [
    ("procedure_name", "Document / Procedure", r"^(?:procedure(?:\s+name)?|examination|study|diagnosis\s+report|clinical\s+note)\b"),
    ("indication", "Indication / History", r"^(?:indication(?:s)?|clinical\s+history|chief\s+complaints?)\b"),
    ("findings", "Findings", r"^(?:findings|observations|examination|details)\b"),
    ("impression", "Impression / Summary", r"^(?:impression|conclusion|summary|opinion|assessment)\b"),
    ("recommendations", "Recommendations / Advice", r"^(?:recommendations?|advice|plan|follow[\-\s]?up)\b"),
]


def _get_heading_specs(report_category: str) -> List[Tuple[str, str, str]]:
    if report_category == "upper_gi_endoscopy":
        return ENDOSCOPY_HEADING_SPECS
    if report_category == "colonoscopy":
        return COLONOSCOPY_HEADING_SPECS
    if report_category == "histopathology_biopsy":
        return HISTOPATHOLOGY_HEADING_SPECS
    if report_category in ("ultrasound", "xray", "ct_mri"):
        return IMAGING_HEADING_SPECS
    if report_category == "ecg":
        return ECG_HEADING_SPECS
    return GENERIC_HEADING_SPECS


def _match_heading_line(
    line_text: str, specs: List[Tuple[str, str, str]]
) -> Optional[Tuple[str, str, str]]:
    """
    Match a line like 'OESOPHAGUS: Normal mucosa' or 'STOMACH - Mild erythema' or
    standalone heading 'IMPRESSION' followed by content on subsequent lines.
    Returns (section_key, section_label, inline_value) or None.
    """
    stripped = line_text.strip()
    if not stripped or len(stripped) > 220:
        return None

    # Ignore patient/facility administrative headers
    lower = stripped.lower()
    if re.match(r"^(?:patient\s*name|age|sex|gender|uhid|mrn|reg\.?\s*no|ref\.?\s*by|referred\s*by|tel|phone|address|page\s+\d)\b", lower):
        return None

    # Split on first ':' or ' - ' or ' : ' or multi-space after heading
    colon_split = re.match(r"^([A-Za-z0-9\s\.\-/&]{2,45}?)\s*(?::|\s-\s|\s–\s)\s*(.*)$", stripped)
    if colon_split:
        cand_heading = _normalize_heading_for_match(colon_split.group(1))
        inline_val = colon_split.group(2).strip()
        for key, label, pat in specs:
            if re.search(pat, cand_heading, flags=re.IGNORECASE):
                return key, label, inline_val

    # Standalone heading line (e.g., "OESOPHAGUS", "IMPRESSION", "RECOMMENDATIONS")
    if len(stripped) <= 45 and not re.search(r"\d{3,}", stripped):
        norm = _normalize_heading_for_match(stripped.rstrip(":.- "))
        for key, label, pat in specs:
            if re.search(pat + r"$", norm, flags=re.IGNORECASE):
                return key, label, ""

    return None


def _build_section_candidate(
    section_key: str,
    section_label: str,
    value_parts: List[str],
    raw_lines: List[str],
    confs: List[float],
    first_page: int,
) -> ExtractedSectionCandidate:
    extracted_val = " ".join(p.strip() for p in value_parts if p.strip()).strip()
    # Clean redundant spacing while preserving terminology
    extracted_val = re.sub(r"\s{2,}", " ", extracted_val)
    original_text = "\n".join(raw_lines).strip()

    avg_conf = sum(confs) / len(confs) if confs else 0.75
    garbled = _has_ocr_garble_indicators(extracted_val)
    if garbled:
        avg_conf = min(avg_conf, 0.58)

    conf_clamped = round(min(max(avg_conf, 0.10), 0.99), 3)
    is_uncertain = conf_clamped < 0.72 or garbled

    uncertainty_reason: Optional[str] = None
    if is_uncertain:
        if garbled:
            uncertainty_reason = (
                f"OCR text on page {first_page} contains possible recognition artifacts; "
                "please compare with the original document."
            )
        else:
            uncertainty_reason = (
                f"Low OCR confidence ({round(conf_clamped * 100)}%) on page {first_page}; "
                "verify against original document before final analysis."
            )

    if is_uncertain:
        v_status = "uncertain"
    elif conf_clamped >= 0.80:
        v_status = "verified"
    else:
        v_status = "needs_review"

    return ExtractedSectionCandidate(
        id=str(uuid.uuid4()),
        section_key=section_key,
        section_label=section_label,
        extracted_value=extracted_val,
        original_text=original_text,
        confidence=conf_clamped,
        page_number=first_page,
        verification_status=v_status,
        is_uncertain=is_uncertain,
        uncertainty_reason=uncertainty_reason,
        clinical_terms=_extract_clinical_terms(extracted_val),
    )


def _extract_clinical_sections(
    lines: Sequence[Any],
    report_category: str,
    raw_text: str,
) -> Tuple[List[ExtractedSectionCandidate], Dict[str, Any]]:
    specs = _get_heading_specs(report_category)
    sections_acc: Dict[str, Dict[str, Any]] = {}
    section_order: List[str] = []

    current_key: Optional[str] = None
    metadata: Dict[str, Any] = {}

    # Detect procedure title line if standalone header like "UPPER GI ENDOSCOPY REPORT" or "GASTROSCOPY REPORT"
    for ln in lines[:12]:
        txt = ln.text.strip()
        if re.search(
            r"\b(?:upper\s*g\.?i\.?\s*endoscopy|gastroscopy|colonoscopy|oesophagogastroduodenoscopy|esophagogastroduodenoscopy|ultrasound|ultrasonography|histopathology|x[\-\s]?ray|ct\s+scan|mri|electrocardiogram|ecg)\b",
            txt,
            flags=re.IGNORECASE,
        ) and len(txt) <= 90:
            if not re.match(r"^(?:procedure|study|examination)\s*:", txt, flags=re.IGNORECASE):
                metadata.setdefault("detected_title_line", txt)
                break

    for ln in lines:
        txt = ln.text.strip()
        if not txt:
            continue

        # Capture metadata lines (Instrument, Sedation/Premedication, Endoscopist/Physician) without leaking into findings
        m_meta = re.match(
            r"^(Instrument|Scope|Premedication|Sedation|Endoscopist|Consultant|Facility)\s*[:\-]\s*(.+)$",
            txt,
            flags=re.IGNORECASE,
        )
        if m_meta:
            metadata[m_meta.group(1).lower()] = m_meta.group(2).strip()[:120]
            continue

        # Stop appending into previous section when encountering signature/footer/end-of-report lines
        if re.match(
            r"^(?:end\s+of\s+report|signature|dr\.?\s+|reported\s+by|verified\s+by|page\s+\d+\s+of\s+\d+)\b",
            txt,
            flags=re.IGNORECASE,
        ):
            current_key = None
            continue

        matched = _match_heading_line(txt, specs)
        if matched:
            sec_key, sec_label, inline_val = matched
            # If the report uses anatomical subheadings (Fundus/Antrum/Pylorus) under Stomach,
            # preserve subheading name inside stomach_findings instead of dropping it
            if sec_key == "stomach_findings" and not re.match(r"^(?:stomach|gastric)\b", _normalize_heading_for_match(txt)):
                sub_prefix = txt.split(":", 1)[0].strip() if ":" in txt else ""
                if sub_prefix and inline_val:
                    inline_val = f"{sub_prefix}: {inline_val}"
                elif sub_prefix and not inline_val:
                    inline_val = sub_prefix

            if sec_key not in sections_acc:
                sections_acc[sec_key] = {
                    "label": sec_label,
                    "values": [],
                    "raw_lines": [],
                    "confs": [],
                    "first_page": ln.page_number,
                }
                section_order.append(sec_key)
            sections_acc[sec_key]["raw_lines"].append(txt)
            sections_acc[sec_key]["confs"].append(ln.confidence)
            if inline_val:
                sections_acc[sec_key]["values"].append(inline_val)
            current_key = sec_key
        elif current_key is not None:
            # Stop continuation if line looks like patient demographics/date header
            if re.match(r"^(?:patient\s*name|age|sex|gender|date|uhid|mrn|ref)\s*[:\-]", txt, flags=re.IGNORECASE):
                current_key = None
                continue
            sections_acc[current_key]["raw_lines"].append(txt)
            sections_acc[current_key]["confs"].append(ln.confidence)
            sections_acc[current_key]["values"].append(txt)

    built: List[ExtractedSectionCandidate] = []
    for key in section_order:
        entry = sections_acc[key]
        if not entry["values"]:
            continue
        built.append(
            _build_section_candidate(
                section_key=key,
                section_label=entry["label"],
                value_parts=entry["values"],
                raw_lines=entry["raw_lines"],
                confs=entry["confs"],
                first_page=entry["first_page"],
            )
        )

    # If procedure_name wasn't explicitly labeled with "Procedure:", add detected_title_line as procedure_name
    if "procedure_name" not in {s.section_key for s in built} and metadata.get("detected_title_line"):
        title_line = metadata["detected_title_line"]
        first_ln = next((ln for ln in lines if ln.text.strip() == title_line), None)
        built.insert(
            0,
            _build_section_candidate(
                section_key="procedure_name",
                section_label="Procedure Name",
                value_parts=[title_line],
                raw_lines=[title_line],
                confs=[first_ln.confidence if first_ln else 0.85],
                first_page=first_ln.page_number if first_ln else 1,
            ),
        )

    # Add a clinical terminology summary section if clinical terms were identified across the document
    all_terms = _extract_clinical_terms(raw_text)
    if all_terms and report_category != "blood_investigation":
        mean_conf = (
            round(sum(s.confidence for s in built) / len(built), 3)
            if built
            else (round(sum(ln.confidence for ln in lines) / len(lines), 3) if lines else 0.75)
        )
        built.append(
            ExtractedSectionCandidate(
                id=str(uuid.uuid4()),
                section_key="clinical_terminology",
                section_label="Relevant Clinical Terminology",
                extracted_value=", ".join(all_terms),
                original_text=", ".join(all_terms),
                confidence=mean_conf,
                page_number=built[0].page_number if built else 1,
                verification_status="verified" if mean_conf >= 0.80 else "needs_review",
                is_uncertain=mean_conf < 0.72,
                uncertainty_reason=(
                    "Some source OCR lines had moderate/low confidence." if mean_conf < 0.72 else None
                ),
                clinical_terms=all_terms,
            )
        )

    return built, metadata


def extract_structured_medical_data(
    raw_text: str,
    ocr_confidence: float,
    extraction_warnings: Optional[List[str]] = None,
    lines: Optional[Sequence[Any]] = None,
    title: str = "",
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
            report_category="other_clinical",
            report_category_label=REPORT_CATEGORY_LABELS["other_clinical"],
            structured_sections=[],
            clinical_metadata={},
        )

    report_date = _extract_report_date(raw_text)
    patient_label = _extract_patient_label(raw_text)

    # Build normalized line objects with page_number & confidence provenance
    if lines:
        norm_lines = list(lines)
    else:
        @dataclass
        class _FallbackLine:
            text: str
            page_number: int
            confidence: float
            source_type: str = "unknown"

        norm_lines = [
            _FallbackLine(text=ln, page_number=1, confidence=ocr_confidence)
            for ln in raw_text.splitlines()
            if ln.strip()
        ]

    # Parse tabular lab measurements line-by-line preserving per-line OCR confidence and page number
    measurements: List[ExtractedMeasurementCandidate] = []
    seen_keys = set()
    for ln in norm_lines:
        cand = _parse_measurement_line(
            ln.text,
            ocr_confidence=float(getattr(ln, "confidence", ocr_confidence)),
            page_number=int(getattr(ln, "page_number", 1)),
        )
        if cand:
            dedup_key = (cand.canonical_name, cand.measured_value_raw)
            if dedup_key not in seen_keys:
                seen_keys.add(dedup_key)
                measurements.append(cand)

    report_category, report_category_label = classify_medical_report(
        raw_text=raw_text,
        title=title,
        measurements_count=len(measurements),
    )

    structured_sections: List[ExtractedSectionCandidate] = []
    clinical_metadata: Dict[str, Any] = {}
    if report_category != "blood_investigation" or len(measurements) == 0:
        structured_sections, clinical_metadata = _extract_clinical_sections(
            norm_lines, report_category=report_category, raw_text=raw_text
        )

    # Fallback: if a non-blood clinical report had no heading matches, preserve readable narrative text
    # as an unsplit "Findings" section rather than silently dropping clinical content.
    if not measurements and not structured_sections:
        non_empty = [ln for ln in norm_lines if ln.text.strip()]
        if non_empty:
            avg_ln_conf = sum(float(getattr(ln, "confidence", ocr_confidence)) for ln in non_empty) / len(non_empty)
            narrative_sec = _build_section_candidate(
                section_key="findings",
                section_label="Documented Text / Findings",
                value_parts=[ln.text for ln in non_empty],
                raw_lines=[ln.text for ln in non_empty],
                confs=[float(getattr(ln, "confidence", ocr_confidence)) for ln in non_empty],
                first_page=int(getattr(non_empty[0], "page_number", 1)),
            )
            structured_sections.append(narrative_sec)
            if avg_ln_conf < 0.72:
                uncertainty_reasons.append(
                    "Structured headings were not clearly detected and OCR confidence is low; please verify text against the original document."
                )
            else:
                uncertainty_reasons.append(
                    "Standard section headings were not clearly matched; full extracted clinical text is preserved for your review."
                )

    # Compute overall confidence & extraction status across measurements + clinical sections
    if measurements:
        uncertain_m = sum(1 for m in measurements if m.is_uncertain)
        missing_range_count = sum(1 for m in measurements if not m.reference_range_raw)
        if missing_range_count > 0:
            uncertainty_reasons.append(
                f"{missing_range_count} measurement(s) did not have a clearly printed reference range on the report."
            )
        overall = round(sum(m.confidence for m in measurements) / len(measurements), 3)
        if overall >= 0.85 and uncertain_m == 0:
            status_label = "verified"
        elif overall >= 0.60:
            status_label = "needs_review"
        else:
            status_label = "low_confidence"
    elif structured_sections:
        uncertain_s = sum(1 for s in structured_sections if s.is_uncertain)
        overall = round(sum(s.confidence for s in structured_sections) / len(structured_sections), 3)
        if uncertain_s > 0:
            uncertainty_reasons.append(
                f"{uncertain_s} extracted clinical section(s) have low OCR confidence and should be verified against the original document."
            )
        if overall >= 0.85 and uncertain_s == 0:
            status_label = "verified"
        elif overall >= 0.60:
            status_label = "needs_review"
        else:
            status_label = "low_confidence"
    else:
        uncertainty_reasons.append(
            "No structured lab test rows or clinical sections were automatically detected. Please review the original report preview or upload a clearer copy."
        )
        overall = round(min(ocr_confidence, 0.45), 3)
        status_label = "low_confidence"

    return StructuredExtractionResult(
        report_date=report_date,
        patient_label=patient_label,
        measurements=measurements,
        overall_confidence=overall,
        extraction_status=status_label,
        uncertainty_reasons=list(dict.fromkeys(uncertainty_reasons)),
        report_category=report_category,
        report_category_label=report_category_label,
        structured_sections=structured_sections,
        clinical_metadata=clinical_metadata,
    )
