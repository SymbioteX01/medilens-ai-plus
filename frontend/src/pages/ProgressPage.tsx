import React, { useEffect, useState } from 'react';
import { Activity, Check, Info } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError, isAiConfigError } from '../services/apiClient';
import type { ComparisonResult, MedicalReportSummary } from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Badge, Button, Card, EmptyState, Skeleton } from '../components/ui/Primitives';

export const ProgressPage: React.FC = () => {
  const { t, language } = useLanguage();
  const [reports, setReports] = useState<MedicalReportSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [loadingReports, setLoadingReports] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingReports(true);
      try {
        const list = await apiRequest<MedicalReportSummary[]>('/api/reports');
        if (active) {
          setReports(list);
          if (list.length >= 2) {
            setSelectedIds([list[0].id, list[1].id]);
          }
        }
      } catch (err) {
        if (active) setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
      } finally {
        if (active) setLoadingReports(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [t.common.errorGeneric]);

  const toggleReport = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleCompare = async (withAi = false) => {
    if (selectedIds.length < 2) {
      setError(t.progress.selectAtLeastTwo);
      return;
    }
    setComparing(true);
    setError(null);
    try {
      const data = await apiRequest<ComparisonResult>('/api/reports/compare', {
        method: 'POST',
        body: JSON.stringify({
          report_ids: selectedIds,
          language,
          include_ai_summary: withAi,
        }),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setComparing(false);
    }
  };

  useEffect(() => {
    if (selectedIds.length >= 2 && !result) {
      void handleCompare(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds.length]);

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div>
          <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
            {t.progress.title}
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">{t.progress.subtitle}</p>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <Card>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-ink-primary">
              {t.progress.selectReports}
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                loading={comparing}
                disabled={selectedIds.length < 2}
                onClick={() => void handleCompare(false)}
              >
                {t.dashboard.compareReports}
              </Button>
              <Button
                variant="primary"
                size="sm"
                loading={comparing}
                disabled={selectedIds.length < 2}
                onClick={() => void handleCompare(true)}
              >
                {t.progress.explainTrendBtn}
              </Button>
            </div>
          </div>

          {loadingReports ? (
            <Skeleton className="h-24 w-full" />
          ) : reports.length < 2 ? (
            <EmptyState
              icon={<Activity className="h-6 w-6" />}
              title={t.progress.selectAtLeastTwo}
              description={t.progress.subtitle}
            />
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {reports.map((rep) => {
                const selected = selectedIds.includes(rep.id);
                return (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => toggleReport(rep.id)}
                    className={`flex items-center justify-between rounded-xl border p-3 text-start transition-colors ${
                      selected
                        ? 'border-teal-deep bg-teal-tint/60'
                        : 'border-[#E5DFD2] bg-white hover:border-teal-deep/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink-primary">{rep.title}</p>
                      <p className="text-xs text-ink-muted">
                        {rep.report_date || new Date(rep.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <span
                      className={`ms-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        selected
                          ? 'border-teal-deep bg-teal-deep text-white'
                          : 'border-[#CFC7B5] bg-white'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Card>

        {result && (
          <div className="space-y-6">
            {result.ai_error && (
              <Alert
                tone="warning"
                title={isAiConfigError(result.ai_error) ? t.common.configMissingTitle : undefined}
              >
                {result.ai_error}
              </Alert>
            )}
            {result.ai_summary && (
              <Card className="border-teal-deep/25 bg-teal-tint/35">
                <h2 className="mb-2 text-base font-extrabold text-teal-deep">
                  {t.progress.explainTrendBtn}
                </h2>
                <p className="whitespace-pre-wrap text-sm text-ink-primary leading-relaxed">
                  {result.ai_summary}
                </p>
                <p className="mt-3 text-xs font-medium text-ink-secondary">{result.disclaimer}</p>
              </Card>
            )}

            <Alert tone="info">
              <span className="inline-flex items-center gap-1.5">
                <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t.progress.unmatchedNotice}
              </span>
            </Alert>

            {result.comparable_series.length === 0 ? (
              <Card>
                <p className="text-sm text-ink-secondary">{t.progress.noComparableTests}</p>
              </Card>
            ) : (
              <div className="grid gap-6 lg:grid-cols-2">
                {result.comparable_series.map((series) => (
                  <Card key={`${series.canonical_name}-${series.unit}`}>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-extrabold text-ink-primary">
                          {series.display_name} ({series.unit})
                        </h3>
                        <p className="text-xs text-ink-secondary">{series.delta_summary}</p>
                      </div>
                      <Badge tone="teal">{series.trend_direction}</Badge>
                    </div>

                    <div className="h-60 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={series.points}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5DFD2" />
                          <XAxis dataKey="report_date" tick={{ fontSize: 11, fill: '#455754' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#455754' }} />
                          <Tooltip />
                          <Line
                            type="monotone"
                            dataKey="measured_value_num"
                            name={`${series.display_name} (${series.unit})`}
                            stroke="#0B625B"
                            strokeWidth={3}
                            dot={{ r: 5, fill: '#E99A36', stroke: '#0B625B', strokeWidth: 2 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>

                    {/* Accessible textual/tabular summary */}
                    <div className="mt-4 border-t border-[#EFEAE0] pt-3">
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                        {t.progress.chartSummaryHeading}
                      </p>
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[#EFEAE0] text-ink-muted">
                            <th className="py-1 text-start">Date</th>
                            <th className="py-1 text-start">Report</th>
                            <th className="py-1 text-end">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          {series.points.map((pt) => (
                            <tr key={pt.report_id} className="border-b border-[#F5F1E8]">
                              <td className="py-1.5">{pt.report_date}</td>
                              <td className="py-1.5">{pt.report_title}</td>
                              <td className="py-1.5 text-end font-bold">
                                {pt.measured_value_raw} {pt.unit}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                ))}
              </div>
            )}

            {result.non_comparable_notes.length > 0 && (
              <Card>
                <h3 className="mb-2 text-sm font-bold text-ink-primary">Separated / Unmatched Tests</h3>
                <ul className="list-disc space-y-1 ps-5 text-xs text-ink-secondary">
                  {result.non_comparable_notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
};
