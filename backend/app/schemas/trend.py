from typing import List, Optional
from pydantic import BaseModel, Field

from app.schemas.report import MedicalSourceRef


class TimelineReportItem(BaseModel):
    id: str
    title: str
    report_type: str
    file_name: str
    file_type: str
    report_date: Optional[str] = None
    report_date_iso: Optional[str] = None
    has_report_date: bool
    effective_date_iso: str
    biomarkers_count: int
    trend_comparisons_available: int
    comparable_biomarker_names: List[str]
    extraction_status: str
    extraction_confidence: float
    has_explanation: bool
    created_at: str


class HealthTimelineResponse(BaseModel):
    total_reports: int
    reports_with_dates: int
    reports_missing_dates: int
    total_biomarkers_extracted: int
    unique_biomarkers_count: int
    comparable_biomarkers_count: int
    insufficient_data_state: Optional[str] = None
    next_step_guidance: Optional[str] = None
    timeline: List[TimelineReportItem]


class BiomarkerCatalogItem(BaseModel):
    canonical_name: str
    display_name: str
    observation_count: int
    verified_observation_count: int
    units_seen: List[str]
    has_compatible_trend: bool
    has_unit_conflict: bool
    latest_value_raw: Optional[str] = None
    latest_unit: Optional[str] = None
    latest_date: Optional[str] = None


class BiomarkerCatalogResponse(BaseModel):
    biomarkers: List[BiomarkerCatalogItem]


class BiomarkerObservationItem(BaseModel):
    measurement_id: str
    biomarker_name: str
    canonical_name: str
    original_value_raw: str
    original_value_num: Optional[float] = None
    original_unit: Optional[str] = None
    normalized_value_num: Optional[float] = None
    normalized_unit: Optional[str] = None
    conversion_applied: bool = False
    conversion_note: Optional[str] = None
    reference_range_raw: Optional[str] = None
    ref_low: Optional[float] = None
    ref_high: Optional[float] = None
    abnormality_flag: str
    report_id: str
    report_title: str
    report_type: str
    report_date: Optional[str] = None
    report_date_iso: Optional[str] = None
    has_report_date: bool
    effective_date_iso: str
    extraction_confidence: float
    is_uncertain: bool
    is_verified: bool
    report_extraction_status: str


class BiomarkerReferenceBand(BaseModel):
    ref_low: Optional[float] = None
    ref_high: Optional[float] = None
    unit: str
    is_consistent_across_reports: bool
    source_note: str


class BiomarkerTrendResponse(BaseModel):
    canonical_name: str
    display_name: str
    observations: List[BiomarkerObservationItem]
    chart_unit: Optional[str] = None
    chartable_points: List[BiomarkerObservationItem]
    incompatible_observations: List[BiomarkerObservationItem]
    reference_band: Optional[BiomarkerReferenceBand] = None
    reference_range_note: str
    missing_dates_count: int
    unverified_count: int
    insufficient_data_reason: Optional[str] = None
    next_step_guidance: Optional[str] = None
    disclaimer: str


class TrendCompareRequest(BaseModel):
    report_id_a: str = Field(min_length=1)
    report_id_b: str = Field(min_length=1)


class BiomarkerComparisonRow(BaseModel):
    canonical_name: str
    display_name: str
    earlier_test_name: str
    later_test_name: str
    earlier_value_raw: str
    earlier_value_num: Optional[float] = None
    earlier_unit: Optional[str] = None
    earlier_reference_range: Optional[str] = None
    earlier_confidence: float
    earlier_is_verified: bool
    later_value_raw: str
    later_value_num: Optional[float] = None
    later_unit: Optional[str] = None
    later_reference_range: Optional[str] = None
    later_confidence: float
    later_is_verified: bool
    comparison_status: str
    comparison_unit: Optional[str] = None
    conversion_applied: bool = False
    conversion_note: Optional[str] = None
    earlier_converted_num: Optional[float] = None
    later_converted_num: Optional[float] = None
    absolute_difference: Optional[float] = None
    percent_difference: Optional[float] = None
    percent_difference_note: Optional[str] = None
    direction: str
    reference_ranges_differ: bool = False
    availability_reason: Optional[str] = None
    uncertainty_warning: Optional[str] = None


class TrendCompareResponse(BaseModel):
    earlier_report: TimelineReportItem
    later_report: TimelineReportItem
    common_biomarkers: List[BiomarkerComparisonRow]
    compatible_count: int
    incompatible_count: int
    earlier_only_biomarkers: List[str]
    later_only_biomarkers: List[str]
    insufficient_data_reason: Optional[str] = None
    next_step_guidance: Optional[str] = None
    warnings: List[str]
    disclaimer: str


class TrendExplainRequest(BaseModel):
    language: str = "en"
    canonical_name: Optional[str] = None
    report_ids: Optional[List[str]] = None


class TrendExplainResponse(BaseModel):
    scope: str
    canonical_name: Optional[str] = None
    language: str
    evidence_sufficient: bool
    insufficient_evidence_reason: Optional[str] = None
    summary: str
    what_changed: List[str]
    stable_values: List[str]
    discuss_with_doctor: List[str]
    data_limitations: List[str]
    included_observations_count: int
    excluded_unverified_count: int
    excluded_unverified_notes: List[str]
    sources: List[MedicalSourceRef]
    disclaimer: str
