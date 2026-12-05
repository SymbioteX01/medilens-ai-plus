import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Download,
  Eye,
  MessageSquare,
  Mic,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiDownloadBlob, apiRequest, ApiError, isAiConfigError } from '../services/apiClient';
import type {
  ExplainTermResponse,
  ExtractedMeasurement,
  MedicalReportDetail,
  ReportExplanation,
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
  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const loadReport = useCallback(async () => {
    if (!reportId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<MedicalReportDetail>(
        `/api/reports/${reportId}?language=${language}`,
      );
      setReport(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [reportId, language, t.common.errorGeneric]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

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
      setReport((prev) => (prev ? { ...prev, explanation } : prev));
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

  const handleOpenPreview = async () => {
    if (!reportId) return;
    try {
      if (!previewUrl) {
        const blob = await apiDownloadBlob(`/api/reports/${reportId}/file`);
        const url = URL.createObjectURL(blob);
        setPreviewUrl(url);
      }
      setShowPreviewModal(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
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
                </div>
              </div>

              {(report.extraction_status !== 'verified' ||
                report.uncertainty_reasons.length > 0) && (
                <Alert tone="warning" className="mt-4">
                  <p className="font-semibold">{t.report.uncertainNotice}</p>
                  {report.uncertainty_reasons.length > 0 && (
                    <ul className="mt-1 list-disc ps-5 text-xs">
                      {report.uncertainty_reasons.map((reason, idx) => (
                        <li key={idx}>{reason}</li>
                      ))}
                    </ul>
                  )}
                </Alert>
              )}
            </Card>

            {/* Main Split: Extracted Values + Context-Aware Explanation */}
            <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
              {/* Left: Extracted Measurements with Explain Anything */}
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
                    {report.measurements.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleExplainTerm(m)}
                        className="w-full rounded-2xl border border-[#E5DFD2] bg-ivory-soft/45 p-4 text-start transition-all hover:border-teal-deep hover:bg-teal-tint/35 focus-visible:ring-2 focus-visible:ring-teal-deep"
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
                            <div className="mt-1">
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

                        <div className="mt-2.5 flex items-center justify-between text-xs text-ink-muted">
                          <span>Confidence: {Math.round(m.confidence * 100)}%</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-teal-deep">
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            {t.report.tapToExplain}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </Card>

              {/* Right: AI Context-Aware Report Explanation */}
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
