from typing import List, Optional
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
    confidence: float
    is_uncertain: bool


class MeasurementNote(BaseModel):
    test_name: str
    plain_explanation: str
    range_context: str
    uncertainty_note: Optional[str] = None


class ReportExplanationResponse(BaseModel):
    id: str
    report_id: str
    language: str
    summary: str
    key_takeaways: List[str]
    measurement_notes: List[MeasurementNote]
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
    report_date: Optional[str] = None
    extraction_confidence: float
    extraction_status: str
    measurements_count: int
    has_explanation: bool
    created_at: str


class MedicalReportDetail(MedicalReportSummary):
    patient_label: Optional[str] = None
    raw_extracted_text: str
    uncertainty_reasons: List[str]
    measurements: List[ExtractedMeasurementResponse]
    explanation: Optional[ReportExplanationResponse] = None


class ExplainReportRequest(BaseModel):
    language: str = "en"


class ExplainTermRequest(BaseModel):
    term: str = Field(min_length=1, max_length=200)
    measurement_id: Optional[str] = None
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
