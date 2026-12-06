import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Columns,
  Download,
  Edit3,
  Eye,
  FileText,
  MessageSquare,
  Mic,
  Save,
  Sparkles,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiDownloadBlob, apiRequest, ApiError, isAiConfigError } from '../services/apiClient';
import type {
  ExplainTermResponse,
  ExtractedMeasurement,
  ExtractedSection,
  MedicalReportDetail,
  ReportExplanation,
  VerifyReportFieldsRequest,
} from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  Modal,
  Skeleton,
} from '../components/ui/Primitives';
import { VoiceAgentPanel } from '../components/voice/VoiceAgentPanel';

function formatDocumentTypeLabel(docType?: string): string {
  switch (docType) {
    case 'digital_pdf':
      return 'Digital PDF';
    case 'scanned_pdf':
      return 'Scanned PDF (OCR)';
    case 'photographed_pdf':
      return 'Photographed Document in PDF';
    case 'mixed_pdf':
      return 'Mixed Digital + Scanned PDF';
    case 'image_photo':
      return 'Uploaded Photo / Image';
    default:
      return 'Uploaded Document';
  }
}

function verificationBadge(status?: string, isUncertain?: boolean): { tone: 'sage' | 'teal' | 'saffron' | 'terracotta'; label: string } {
  if (status === 'user_corrected') {
    return { tone: 'teal', label: 'User Corrected' };
  }
  if (isUncertain || status === 'uncertain') {
    return { tone: 'terracotta', label: 'Uncertain OCR — Verify' };
  }
  if (status === 'verified') {
    return { tone: 'sage', label: 'Verified' };
  }
  return { tone: 'saffron', label: 'Needs Review' };
}

export const ReportDetailPage: React.FC = () => {
  const { reportId } = useParams<{ reportId: string }>();
  const { t, language } = useLanguage();
  const navigate = useNavigate();

  const [report, setReport] = useState<MedicalReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [explainingReport, setExplainingReport] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  const [selectedTerm, setSelectedTerm] = useState<string | null>(null);
  const [termDetail, setTermDetail] = useState<ExplainTermResponse | null>(null);
  const [loadingTerm, setLoadingTerm] = useState(false);
  const [termError, setTermError] = useState<string | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showSideBySide, setShowSideBySide] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [editingFields, setEditingFields] = useState(false);
  const [sectionDrafts, setSectionDrafts] = useState<Record<string, string>>({});
  const [measurementDrafts, setMeasurementDrafts] = useState<
    Record<string, { measured_value_raw: string; unit: string; reference_range_raw: string }>
  >({});
  const [reportDateDraft, setReportDateDraft] = useState('');
  const [savingCorrections, setSavingCorrections] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const syncDraftsFromReport = useCallback((data: MedicalReportDetail) => {
    const sDrafts: Record<string, string> = {};
    for (const sec of data.structured_sections || []) {
      sDrafts[sec.id] = sec.extracted_value;
    }
    setSectionDrafts(sDrafts);

    const mDrafts: Record<string, { measured_value_raw: string; unit: string; reference_range_raw: string }> = {};
    for (const m of data.measurements) {
      mDrafts[m.id] = {
        measured_value_raw: m.measured_value_raw,
        unit: m.unit || '',
        reference_range_raw: m.reference_range_raw || '',
      };
    }
    setMeasurementDrafts(mDrafts);
    setReportDateDraft(data.report_date || '');
  }, []);

  const loadReport = useCallback(async () => {
    if (!reportId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<MedicalReportDetail>(
        `/api/reports/${reportId}?language=${language}`,
      );
      setReport(data);
      syncDraftsFromReport(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [reportId, language, t.common.errorGeneric, syncDraftsFromReport]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const ensurePreviewLoaded = async (): Promise<boolean> => {
    if (!reportId) return false;
    if (previewUrl) return true;
    setLoadingPreview(true);
    try {
      const blob = await apiDownloadBlob(`/api/reports/${reportId}/file`);
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
      return false;
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleOpenPreview = async () => {
    if (await ensurePreviewLoaded()) {
      setShowPreviewModal(true);
    }
  };

  const handleToggleSideBySide = async () => {
    if (!showSideBySide) {
      const ok = await ensurePreviewLoaded();
      if (ok) setShowSideBySide(true);
    } else {
      setShowSideBySide(false);
    }
  };

  const handleSaveCorrections = async () => {
    if (!reportId || !report) return;
    setSavingCorrections(true);
    setSaveMessage(null);
    setError(null);

    const payload: VerifyReportFieldsRequest = {
      report_date: reportDateDraft.trim() || null,
      sections: (report.structured_sections || []).map((sec) => ({
        id: sec.id,
        extracted_value: (sectionDrafts[sec.id] ?? sec.extracted_value).trim() || sec.extracted_value,
        confirm_verified: true,
      })),
      measurements: report.measurements.map((m) => {
        const d = measurementDrafts[m.id];
        return {
          id: m.id,
          measured_value_raw: d ? d.measured_value_raw.trim() : m.measured_value_raw,
          unit: d ? d.unit.trim() || null : m.unit,
          reference_range_raw: d ? d.reference_range_raw.trim() || null : m.reference_range_raw,
          confirm_verified: true,
        };
      }),
    };

    try {
      const updated = await apiRequest<MedicalReportDetail>(`/api/reports/${reportId}/fields`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setReport(updated);
      syncDraftsFromReport(updated);
      setEditingFields(false);
      setSaveMessage('Corrections saved and findings marked verified. Generate explanation below when ready.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setSavingCorrections(false);
    }
  };

  const handleGenerateExplanation = async () => {
    if (!reportId) return;
    setExplainingReport(true);
    setExplainError(null);
    try {
      const explanation = await apiRequest<ReportExplanation>(
        `/api/reports/${reportId}/explain`,
        {
          method: 'POST',
          body: JSON.stringify({ language }),
        },
      );
      setReport((prev) => (prev ? { ...prev, explanation, has_explanation: true } : prev));
    } catch (err) {
      setExplainError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setExplainingReport(false);
    }
  };

  const handleExplainTerm = async (measurement: ExtractedMeasurement) => {
    if (!reportId) return;
    setSelectedTerm(measurement.test_name);
    setTermDetail(null);
    setTermError(null);
    setLoadingTerm(true);
    try {
      const res = await apiRequest<ExplainTermResponse>(
        `/api/reports/${reportId}/explain-term`,
        {
          method: 'POST',
          body: JSON.stringify({
            term: measurement.test_name,
            measurement_id: measurement.id,
            language,
          }),
        },
      );
      setTermDetail(res);
    } catch (err) {
      setTermError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setLoadingTerm(false);
    }
  };

  const handleExplainClinicalTerm = async (term: string, sectionId?: string) => {
    if (!reportId) return;
    setSelectedTerm(term);
    setTermDetail(null);
    setTermError(null);
    setLoadingTerm(true);
    try {
      const res = await apiRequest<ExplainTermResponse>(
        `/api/reports/${reportId}/explain-term`,
        {
          method: 'POST',
          body: JSON.stringify({
            term,
            section_id: sectionId,
            language,
          }),
        },
      );
      setTermDetail(res);
    } catch (err) {
      setTermError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setLoadingTerm(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!reportId || !report) return;
    setDownloadingPdf(true);
    try {
      const blob = await apiDownloadBlob(
        `/api/reports/${reportId}/export-pdf?language=${language}`,
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `MediLens-${report.title.replace(/[^a-zA-Z0-9-_]/g, '_')}-${language}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExplainError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDelete = async () => {
    if (!reportId || !window.confirm(t.report.confirmDelete)) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/reports/${reportId}`, { method: 'DELETE' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
      setDeleting(false);
    }
  };

  const sections: ExtractedSection[] = report?.structured_sections || [];
  const hasAnyUncertain = Boolean(
    report &&
      (report.measurements.some((m) => m.is_uncertain) ||
        sections.some((s) => s.is_uncertain)),
  );

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-deep hover:underline"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            <span>{t.common.back}</span>
          </Link>

          {report && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                loading={loadingPreview}
                icon={<Columns className="h-4 w-4" />}
                onClick={handleToggleSideBySide}
              >
                {showSideBySide ? 'Hide Side-by-Side' : 'Show Original Side-by-Side'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                icon={<Eye className="h-4 w-4" />}
                onClick={handleOpenPreview}
              >
                {t.report.originalPreview}
              </Button>
              <Button
                variant="outline"
                size="sm"
                loading={downloadingPdf}
                icon={<Download className="h-4 w-4" />}
                onClick={handleDownloadPdf}
              >
                {t.report.downloadPdf}
              </Button>
              <Link to={`/assistant?report=${report.id}`}>
                <Button variant="secondary" size="sm" icon={<MessageSquare className="h-4 w-4" />}>
                  {t.report.askAboutReport}
                </Button>
              </Link>
              <Button
                variant="primary"
                size="sm"
                icon={<Mic className="h-4 w-4" />}
                onClick={() => setShowVoiceModal(true)}
              >
                {t.voice.tabVoice}
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={deleting}
                icon={<Trash2 className="h-4 w-4" />}
                onClick={handleDelete}
              >
                {t.report.deleteReport}
              </Button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-12 w-72" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : error || !report ? (
          <Alert tone="error">{error || t.common.errorGeneric}</Alert>
        ) : (
          <>
            {/* Report Header Card */}
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <Badge tone="teal">
                      <FileText className="h-3 w-3" aria-hidden="true" />
                      {formatDocumentTypeLabel(report.document_type)}
                    </Badge>
                    {report.report_category_label && (
                      <Badge tone="neutral">
                        <Stethoscope className="h-3 w-3" aria-hidden="true" />
                        {report.report_category_label}
                      </Badge>
                    )}
                    {report.page_count && report.page_count > 1 && (
                      <Badge tone="neutral">{report.page_count} pages</Badge>
                    )}
                  </div>
                  <h1 className="text-2xl font-extrabold text-ink-primary">{report.title}</h1>
                  <p className="mt-1 text-sm text-ink-secondary">
                    {report.report_date || new Date(report.created_at).toLocaleDateString()} •{' '}
                    {report.file_name}
                    {report.patient_label ? ` • ${report.patient_label}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      report.extraction_status === 'verified'
                        ? 'sage'
                        : report.extraction_status === 'needs_review'
                        ? 'saffron'
                        : 'terracotta'
                    }
                  >
                    {t.report.confidenceLabel}: {Math.round(report.extraction_confidence * 100)}% —{' '}
                    {report.extraction_status === 'verified'
                      ? t.report.confidenceHigh
                      : report.extraction_status === 'needs_review'
                      ? t.report.confidenceMedium
                      : t.report.confidenceLow}
                  </Badge>
                  {(sections.length > 0 || report.measurements.length > 0) && (
                    <Button
                      variant={editingFields ? 'secondary' : 'outline'}
                      size="sm"
                      icon={editingFields ? <Save className="h-4 w-4" /> : <Edit3 className="h-4 w-4" />}
                      onClick={() => {
                        if (editingFields) {
                          setEditingFields(false);
                          syncDraftsFromReport(report);
                        } else {
                          setEditingFields(true);
                        }
                      }}
                    >
                      {editingFields ? t.common.cancel : 'Verify & Correct'}
                    </Button>
                  )}
                </div>
              </div>

              {saveMessage && (
                <Alert tone="info" className="mt-4">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {saveMessage}
                  </span>
                </Alert>
              )}

              {(report.extraction_status !== 'verified' ||
                hasAnyUncertain ||
                report.uncertainty_reasons.length > 0) && (
                <Alert tone="warning" className="mt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">{t.report.uncertainNotice}</p>
                    {!editingFields && (sections.length > 0 || report.measurements.length > 0) && (
                      <Button size="sm" variant="outline" onClick={() => setEditingFields(true)}>
                        Review & Correct Before Explanation
                      </Button>
                    )}
                  </div>
                  {report.uncertainty_reasons.length > 0 && (
                    <ul className="mt-1 list-disc ps-5 text-xs">
                      {report.uncertainty_reasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </Alert>
              )}

              {editingFields && (
                <div className="mt-4 rounded-2xl border border-teal-deep/30 bg-teal-tint/25 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-ink-primary">
                    <label className="font-bold">Report Date:</label>
                    <input
                      type="text"
                      value={reportDateDraft}
                      onChange={(e) => setReportDateDraft(e.target.value)}
                      placeholder="YYYY-MM-DD or DD/MM/YYYY"
                      className="rounded-lg border border-[#CFC7B5] bg-white px-2.5 py-1 text-xs"
                    />
                  </div>
                  <Button
                    size="sm"
                    loading={savingCorrections}
                    icon={<Save className="h-4 w-4" />}
                    onClick={handleSaveCorrections}
                  >
                    Save Corrections & Verify
                  </Button>
                </div>
              )}
            </Card>

            {/* Optional Side-by-Side Original Document Viewer */}
            {showSideBySide && previewUrl && (
              <Card>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-ink-primary">
                    Original Document ({formatDocumentTypeLabel(report.document_type)})
                  </h2>
                  <Button size="sm" variant="outline" onClick={() => setShowSideBySide(false)}>
                    {t.common.close}
                  </Button>
                </div>
                {report.file_type.toLowerCase() === 'pdf' ? (
                  <iframe
                    src={previewUrl}
                    title="Original medical report side-by-side PDF"
                    className="h-[520px] w-full rounded-xl border border-[#DFD8C8]"
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Original medical report side-by-side preview"
                    className="mx-auto max-h-[520px] rounded-xl border border-[#DFD8C8] object-contain"
                  />
                )}
              </Card>
            )}

            {/* Main Split: Extracted Sections/Values + Context-Aware Explanation */}
            <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
              {/* Left Column: Structured Clinical Sections + Lab Measurements */}
              <div className="space-y-6">
                {sections.length > 0 && (
                  <Card>
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <h2 className="text-lg font-extrabold text-ink-primary">
                        Extracted Clinical Sections
                      </h2>
                      <span className="text-xs font-semibold text-teal-deep">
                        {sections.length} section(s)
                      </span>
                    </div>

                    <div className="space-y-3">
                      {sections.map((sec) => {
                        const vBadge = verificationBadge(sec.verification_status, sec.is_uncertain);
                        return (
                          <div
                            key={sec.id}
                            className={`rounded-2xl border p-4 transition-colors ${
                              sec.is_uncertain
                                ? 'border-terracotta/50 bg-terracotta/5'
                                : 'border-[#E5DFD2] bg-ivory-soft/45'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h3 className="text-sm font-extrabold uppercase tracking-wide text-teal-deep">
                                {sec.section_label}
                              </h3>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge tone="neutral">Page {sec.page_number}</Badge>
                                <Badge tone={vBadge.tone}>
                                  {vBadge.label} ({Math.round(sec.confidence * 100)}%)
                                </Badge>
                              </div>
                            </div>

                            {editingFields ? (
                              <textarea
                                aria-label={`Edit ${sec.section_label}`}
                                value={sectionDrafts[sec.id] ?? sec.extracted_value}
                                onChange={(e) =>
                                  setSectionDrafts((prev) => ({
                                    ...prev,
                                    [sec.id]: e.target.value,
                                  }))
                                }
                                rows={3}
                                className="mt-2.5 w-full rounded-xl border border-[#CFC7B5] bg-white p-2.5 text-sm text-ink-primary"
                              />
                            ) : (
                              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-primary">
                                {sec.extracted_value}
                              </p>
                            )}

                            {(sec.is_uncertain || sec.verification_status === 'user_corrected') &&
                              sec.original_text && (
                                <div className="mt-2.5 rounded-xl border border-[#DFD8C8] bg-white/80 p-2.5 text-xs">
                                  <p className="font-bold text-ink-muted">Original OCR Text:</p>
                                  <p className="mt-0.5 font-mono text-ink-secondary">
                                    {sec.original_text}
                                  </p>
                                  {sec.uncertainty_reason && (
                                    <p className="mt-1 font-semibold text-terracotta">
                                      {sec.uncertainty_reason}
                                    </p>
                                  )}
                                </div>
                              )}

                            {sec.clinical_terms && sec.clinical_terms.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {sec.clinical_terms.map((term) => (
                                  <button
                                    key={term}
                                    type="button"
                                    onClick={() => handleExplainClinicalTerm(term, sec.id)}
                                    className="inline-flex items-center gap-1 rounded-full border border-teal-deep/30 bg-white px-2.5 py-1 text-xs font-semibold text-teal-deep hover:bg-teal-tint/40"
                                  >
                                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                                    {term}
                                  </button>
                                ))}
                              </div>
                            )}

                            {sec.section_key !== 'clinical_terminology' && (
                              <div className="mt-2.5 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleExplainClinicalTerm(sec.section_label, sec.id)
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-deep hover:underline"
                                >
                                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                  {t.report.tapToExplain}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </Card>
                )}

                {(report.measurements.length > 0 || sections.length === 0) && (
                  <Card>
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <h2 className="text-lg font-extrabold text-ink-primary">
                        {t.report.extractedValues}
                      </h2>
                      <span className="text-xs font-semibold text-teal-deep">
                        {t.report.tapToExplain}
                      </span>
                    </div>

                    {report.measurements.length === 0 ? (
                      <Alert tone="warning">{t.report.uncertainNotice}</Alert>
                    ) : (
                      <div className="space-y-3">
                        {report.measurements.map((m) => {
                          const vBadge = verificationBadge(m.verification_status, m.is_uncertain);
                          if (editingFields) {
                            const draft = measurementDrafts[m.id] || {
                              measured_value_raw: m.measured_value_raw,
                              unit: m.unit || '',
                              reference_range_raw: m.reference_range_raw || '',
                            };
                            return (
                              <div
                                key={m.id}
                                className="rounded-2xl border border-[#CFC7B5] bg-white p-4 space-y-2"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-bold text-ink-primary">{m.test_name}</span>
                                  <Badge tone="neutral">Page {m.page_number || 1}</Badge>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-3">
                                  <input
                                    aria-label={`Value for ${m.test_name}`}
                                    value={draft.measured_value_raw}
                                    onChange={(e) =>
                                      setMeasurementDrafts((prev) => ({
                                        ...prev,
                                        [m.id]: { ...draft, measured_value_raw: e.target.value },
                                      }))
                                    }
                                    placeholder="Value"
                                    className="rounded-lg border border-[#CFC7B5] px-2.5 py-1.5 text-xs"
                                  />
                                  <input
                                    aria-label={`Unit for ${m.test_name}`}
                                    value={draft.unit}
                                    onChange={(e) =>
                                      setMeasurementDrafts((prev) => ({
                                        ...prev,
                                        [m.id]: { ...draft, unit: e.target.value },
                                      }))
                                    }
                                    placeholder="Unit"
                                    className="rounded-lg border border-[#CFC7B5] px-2.5 py-1.5 text-xs"
                                  />
                                  <input
                                    aria-label={`Reference range for ${m.test_name}`}
                                    value={draft.reference_range_raw}
                                    onChange={(e) =>
                                      setMeasurementDrafts((prev) => ({
                                        ...prev,
                                        [m.id]: { ...draft, reference_range_raw: e.target.value },
                                      }))
                                    }
                                    placeholder="Reference range"
                                    className="rounded-lg border border-[#CFC7B5] px-2.5 py-1.5 text-xs"
                                  />
                                </div>
                                {m.original_text && (
                                  <p className="text-[11px] font-mono text-ink-muted">
                                    Original OCR: {m.original_text}
                                  </p>
                                )}
                              </div>
                            );
                          }

                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => handleExplainTerm(m)}
                              className={`w-full rounded-2xl border p-4 text-start transition-all hover:border-teal-deep hover:bg-teal-tint/35 focus-visible:ring-2 focus-visible:ring-teal-deep ${
                                m.is_uncertain
                                  ? 'border-terracotta/45 bg-terracotta/5'
                                  : 'border-[#E5DFD2] bg-ivory-soft/45'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <span className="text-base font-bold text-ink-primary underline decoration-teal-deep/40 underline-offset-4">
                                    {m.test_name}
                                  </span>
                                  <p className="mt-1 text-xs text-ink-muted">
                                    {t.report.referenceRange}:{' '}
                                    <span className="font-semibold text-ink-secondary">
                                      {m.reference_range_raw || 'Not printed'}
                                    </span>
                                  </p>
                                </div>

                                <div className="text-end">
                                  <p className="text-lg font-extrabold text-ink-primary">
                                    {m.measured_value_raw} {m.unit || ''}
                                  </p>
                                  <div className="mt-1 flex flex-wrap justify-end gap-1">
                                    {m.abnormality_flag === 'normal' ? (
                                      <Badge tone="sage">{t.report.statusNormal}</Badge>
                                    ) : m.abnormality_flag === 'outside_range' ? (
                                      <Badge tone="saffron">{t.report.statusOutside}</Badge>
                                    ) : (
                                      <Badge tone="terracotta">{t.report.statusUncertain}</Badge>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {m.is_uncertain && m.original_text && (
                                <p className="mt-2 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] font-mono text-ink-secondary">
                                  Original OCR: {m.original_text}
                                </p>
                              )}

                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                                <span>
                                  Page {m.page_number || 1} • Confidence: {Math.round(m.confidence * 100)}% •{' '}
                                  {vBadge.label}
                                </span>
                                <span className="inline-flex items-center gap-1 font-semibold text-teal-deep">
                                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                  {t.report.tapToExplain}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                )}
              </div>

              {/* Right Column: AI Context-Aware Report Explanation */}
              <Card>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold text-ink-primary">
                    {t.report.aiExplanation}
                  </h2>
                  <Button
                    size="sm"
                    loading={explainingReport}
                    icon={<Sparkles className="h-4 w-4" />}
                    onClick={handleGenerateExplanation}
                  >
                    {report.explanation && report.explanation.language === language
                      ? t.report.regenerateInLanguage
                      : t.report.generateExplanation}
                  </Button>
                </div>

                {explainError && (
                  <Alert
                    tone="error"
                    title={isAiConfigError(explainError) ? t.common.configMissingTitle : undefined}
                    className="mb-4"
                  >
                    {explainError}
                  </Alert>
                )}

                {!report.explanation ? (
                  <div className="rounded-2xl border border-dashed border-[#D7D0C0] bg-ivory-soft/50 p-6 text-center">
                    <Sparkles className="mx-auto mb-2 h-7 w-7 text-teal-deep" aria-hidden="true" />
                    <p className="text-sm text-ink-secondary">
                      {t.report.generateExplanation} ({language.toUpperCase()})
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      Verify any highlighted OCR text on the left first, then generate a plain-language educational summary.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5 text-sm leading-relaxed">
                    {report.explanation.language !== language && (
                      <Alert tone="info">
                        Current explanation is in {report.explanation.language.toUpperCase()}. Click{' '}
                        <strong>{t.report.regenerateInLanguage}</strong> to regenerate in your
                        selected language without re-uploading.
                      </Alert>
                    )}

                    <div className="rounded-2xl bg-teal-tint/45 p-4 text-ink-primary">
                      {report.explanation.summary}
                    </div>

                    {report.explanation.key_takeaways.length > 0 && (
                      <div>
                        <h3 className="mb-2 font-bold text-ink-primary">Key Takeaways</h3>
                        <ul className="list-disc space-y-1.5 ps-5 text-ink-secondary">
                          {report.explanation.key_takeaways.map((item, i) => (
                            <li key={i}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {report.explanation.section_notes &&
                      report.explanation.section_notes.length > 0 && (
                        <div className="space-y-3">
                          <h3 className="font-bold text-ink-primary">
                            Documented Findings vs. Plain-Language Explanation
                          </h3>
                          {report.explanation.section_notes.map((sn, i) => (
                            <div
                              key={i}
                              className="rounded-xl border border-[#E5DFD2] bg-white p-3.5 text-xs leading-relaxed space-y-2"
                            >
                              <p className="font-extrabold text-teal-deep">{sn.section_label}</p>
                              <div className="rounded-lg bg-ivory-soft/70 p-2.5">
                                <span className="block text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                                  Documented in Report
                                </span>
                                <p className="mt-0.5 font-medium text-ink-primary">
                                  {sn.documented_finding}
                                </p>
                              </div>
                              <div className="rounded-lg bg-teal-tint/25 p-2.5">
                                <span className="block text-[10px] font-bold uppercase tracking-wide text-teal-deep">
                                  AI Plain-Language Explanation
                                </span>
                                <p className="mt-0.5 text-ink-primary">{sn.plain_explanation}</p>
                                {sn.terminology_explained && (
                                  <p className="mt-1 text-ink-secondary">
                                    <strong>Terms:</strong> {sn.terminology_explained}
                                  </p>
                                )}
                              </div>
                              {sn.uncertainty_note && (
                                <p className="font-semibold text-terracotta">{sn.uncertainty_note}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                    {report.explanation.terminology_glossary &&
                      report.explanation.terminology_glossary.length > 0 && (
                        <div className="space-y-2">
                          <h3 className="font-bold text-ink-primary">Medical Terms Explained</h3>
                          <div className="grid gap-2">
                            {report.explanation.terminology_glossary.map((g, i) => (
                              <div
                                key={i}
                                className="rounded-xl border border-[#E5DFD2] bg-ivory-soft/50 p-3 text-xs"
                              >
                                <p className="font-bold text-teal-deep">{g.term}</p>
                                <p className="mt-0.5 text-ink-primary">{g.simple_meaning}</p>
                                {g.context_in_report && (
                                  <p className="mt-0.5 text-ink-muted">{g.context_in_report}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {report.explanation.measurement_notes.length > 0 && (
                      <div className="space-y-2.5">
                        <h3 className="font-bold text-ink-primary">Measurement Breakdown</h3>
                        {report.explanation.measurement_notes.map((note, i) => (
                          <div
                            key={i}
                            className="rounded-xl border border-[#E5DFD2] bg-white p-3.5 text-xs leading-relaxed"
                          >
                            <p className="font-bold text-teal-deep">{note.test_name}</p>
                            <p className="mt-1 text-ink-primary">{note.plain_explanation}</p>
                            <p className="mt-1 font-medium text-ink-secondary">
                              {note.range_context}
                            </p>
                            {note.uncertainty_note && (
                              <p className="mt-1 text-saffron-dark">{note.uncertainty_note}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {report.explanation.questions_for_doctor.length > 0 && (
                      <div className="rounded-2xl border border-[#E5DFD2] bg-ivory-soft/60 p-4">
                        <h3 className="mb-2 font-bold text-ink-primary">
                          Questions for Your Doctor
                        </h3>
                        <ul className="list-disc space-y-1.5 ps-5 text-ink-secondary">
                          {report.explanation.questions_for_doctor.map((q, i) => (
                            <li key={i}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <Alert tone="warning">
                      <p className="text-xs font-semibold">
                        {report.explanation.limitations_and_uncertainty}
                      </p>
                      <p className="mt-1 text-xs">{report.explanation.disclaimer}</p>
                    </Alert>

                    {report.explanation.sources.length > 0 && (
                      <div>
                        <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-muted">
                          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t.report.sourcesTitle}</span>
                        </h3>
                        <ul className="space-y-1.5 text-xs">
                          {report.explanation.sources.map((src) => (
                            <li key={src.id}>
                              <a
                                href={src.url}
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-teal-deep hover:underline"
                              >
                                {src.title} ({src.organization})
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            </div>
          </>
        )}
      </div>

      {/* Explain Anything Modal */}
      <Modal
        open={Boolean(selectedTerm)}
        onClose={() => setSelectedTerm(null)}
        title={`${t.report.explainModalTitle}: ${selectedTerm || ''}`}
        subtitle={t.brand.disclaimerShort}
      >
        {loadingTerm ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : termError ? (
          <Alert
            tone="error"
            title={isAiConfigError(termError) ? t.common.configMissingTitle : undefined}
          >
            {termError}
          </Alert>
        ) : termDetail ? (
          <div className="space-y-4 text-sm leading-relaxed">
            {[
              { title: t.report.q1Meaning, body: termDetail.what_it_means },
              { title: t.report.q2BodyRole, body: termDetail.body_role },
              { title: t.report.q3WhyMeasured, body: termDetail.why_measured },
              { title: t.report.q4YourReport, body: termDetail.what_report_says },
              { title: t.report.q5RangeContext, body: termDetail.range_relationship },
            ].map((sec, idx) => (
              <div key={idx} className="rounded-xl border border-[#E5DFD2] bg-white p-4">
                <h3 className="font-bold text-teal-deep">{sec.title}</h3>
                <p className="mt-1 text-ink-primary">{sec.body}</p>
              </div>
            ))}

            <div className="rounded-xl border border-[#E5DFD2] bg-ivory-soft/75 p-4">
              <h3 className="font-bold text-teal-deep">{t.report.q6DoctorQuestions}</h3>
              <ul className="mt-2 list-disc space-y-1 ps-5 text-ink-primary">
                {termDetail.doctor_clarifications.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>

            {termDetail.uncertainty_note && (
              <Alert tone="warning">
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  {termDetail.uncertainty_note}
                </span>
              </Alert>
            )}

            {termDetail.sources.length > 0 && (
              <div className="text-xs text-ink-muted">
                <p className="font-bold uppercase">{t.report.sourcesTitle}</p>
                <ul className="mt-1 space-y-1">
                  {termDetail.sources.map((s) => (
                    <li key={s.id}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-teal-deep hover:underline"
                      >
                        {s.title} — {s.organization}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Original Report Preview Modal */}
      <Modal
        open={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        title={t.report.originalPreview}
        maxWidthClass="max-w-4xl"
      >
        {previewUrl && report ? (
          report.file_type.toLowerCase() === 'pdf' ? (
            <iframe
              src={previewUrl}
              title="Original medical report PDF preview"
              className="h-[70vh] w-full rounded-xl border border-[#DFD8C8]"
            />
          ) : (
            <img
              src={previewUrl}
              alt="Original uploaded medical report"
              className="mx-auto max-h-[72vh] rounded-xl border border-[#DFD8C8] object-contain"
            />
          )
        ) : (
          <Skeleton className="h-96 w-full" />
        )}
      </Modal>

      {/* Conversational Voice Agent Modal */}
      <Modal
        open={showVoiceModal}
        onClose={() => setShowVoiceModal(false)}
        title={t.voice.title}
        subtitle={report?.title}
        maxWidthClass="max-w-3xl"
      >
        {showVoiceModal && report && (
          <VoiceAgentPanel
            reportId={report.id}
            reportTitle={report.title}
            compact
          />
        )}
      </Modal>
    </AppShell>
  );
};
