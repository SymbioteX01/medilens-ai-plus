from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class MedicalSourceRef(BaseModel):
    id: str
    title: str
    organization: str
    url: str
    concept: str


class ExtractedMeasurementResponse(BaseModel):
    id: str
    test_name: str
    canonical_name: str
    measured_value_raw: str
    measured_value_num: Optional[float] = None
    unit: Optional[str] = None
    reference_range_raw: Optional[str] = None
    ref_low: Optional[float] = None
    ref_high: Optional[float] = None
    abnormality_flag: str
    report_flag_raw: Optional[str] = None
    original_text: Optional[str] = None
    page_number: int = 1
    verification_status: str = "needs_review"
    confidence: float
    is_uncertain: bool


class ExtractedSectionResponse(BaseModel):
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
    clinical_terms: List[str] = Field(default_factory=list)


class MeasurementNote(BaseModel):
    test_name: str
    plain_explanation: str
    range_context: str
    uncertainty_note: Optional[str] = None


class SectionNote(BaseModel):
    section_label: str
    documented_finding: str
    plain_explanation: str
    terminology_explained: Optional[str] = None
    uncertainty_note: Optional[str] = None


class TerminologyGlossaryItem(BaseModel):
    term: str
    simple_meaning: str
    context_in_report: Optional[str] = None


class ReportExplanationResponse(BaseModel):
    id: str
    report_id: str
    language: str
    summary: str
    key_takeaways: List[str]
    measurement_notes: List[MeasurementNote]
    section_notes: List[SectionNote] = Field(default_factory=list)
    terminology_glossary: List[TerminologyGlossaryItem] = Field(default_factory=list)
    questions_for_doctor: List[str]
    limitations_and_uncertainty: str
    disclaimer: str
    sources: List[MedicalSourceRef]
    created_at: str


class MedicalReportSummary(BaseModel):
    id: str
    title: str
    file_name: str
    file_type: str
    document_type: str = "unknown"
    report_category: str = "other_clinical"
    report_category_label: Optional[str] = None
    page_count: int = 1
    report_date: Optional[str] = None
    extraction_confidence: float
    extraction_status: str
    measurements_count: int
    sections_count: int = 0
    has_explanation: bool
    created_at: str


class MedicalReportDetail(MedicalReportSummary):
    patient_label: Optional[str] = None
    raw_extracted_text: str
    uncertainty_reasons: List[str]
    document_metadata: Dict[str, Any] = Field(default_factory=dict)
    structured_sections: List[ExtractedSectionResponse] = Field(default_factory=list)
    measurements: List[ExtractedMeasurementResponse]
    explanation: Optional[ReportExplanationResponse] = None


class SectionFieldUpdate(BaseModel):
    id: str
    extracted_value: str = Field(min_length=1, max_length=8000)
    confirm_verified: bool = True


class MeasurementFieldUpdate(BaseModel):
    id: str
    test_name: Optional[str] = Field(default=None, max_length=255)
    measured_value_raw: Optional[str] = Field(default=None, max_length=80)
    unit: Optional[str] = Field(default=None, max_length=64)
    reference_range_raw: Optional[str] = Field(default=None, max_length=120)
    confirm_verified: bool = True


class VerifyReportFieldsRequest(BaseModel):
    report_date: Optional[str] = Field(default=None, max_length=64)
    sections: List[SectionFieldUpdate] = Field(default_factory=list)
    measurements: List[MeasurementFieldUpdate] = Field(default_factory=list)


class ExplainReportRequest(BaseModel):
    language: str = "en"


class ExplainTermRequest(BaseModel):
    term: str = Field(min_length=1, max_length=200)
    measurement_id: Optional[str] = None
    section_id: Optional[str] = None
    language: str = "en"


class ExplainTermResponse(BaseModel):
    term: str
    language: str
    what_it_means: str
    body_role: str
    why_measured: str
    what_report_says: str
    range_relationship: str
    doctor_clarifications: List[str]
    uncertainty_note: Optional[str] = None
    sources: List[MedicalSourceRef]
    disclaimer: str


class CompareReportsRequest(BaseModel):
    report_ids: List[str] = Field(min_length=2)
    language: str = "en"
    include_ai_summary: bool = False


class ComparisonSeriesPoint(BaseModel):
    report_id: str
    report_title: str
    report_date: str
    measured_value_num: float
    measured_value_raw: str
    unit: str
    reference_range_raw: Optional[str] = None
    abnormality_flag: str


class ComparableTestSeries(BaseModel):
    canonical_name: str
    display_name: str
    unit: str
    points: List[ComparisonSeriesPoint]
    trend_direction: str
    delta_summary: str


class ComparisonResponse(BaseModel):
    comparable_series: List[ComparableTestSeries]
    non_comparable_notes: List[str]
    ai_summary: Optional[str] = None
    ai_error: Optional[str] = None
    disclaimer: str
