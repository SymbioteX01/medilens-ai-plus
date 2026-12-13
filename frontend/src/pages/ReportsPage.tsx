import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  FileText,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../services/apiClient';
import type { MedicalReportSummary } from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  SegmentedTabs,
  Skeleton,
} from '../components/ui/Primitives';

type ReportFilter = 'all' | 'verified' | 'needs_review' | 'explained';

export const ReportsPage: React.FC = () => {
  const { t } = useLanguage();
  const [reports, setReports] = useState<MedicalReportSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ReportFilter>('all');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const list = await apiRequest<MedicalReportSummary[]>('/api/reports');
        if (active) setReports(list);
      } catch {
        if (active) setError(t.common.errorGeneric);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [t.common.errorGeneric]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (filter === 'verified' && r.extraction_status !== 'verified') return false;
      if (filter === 'needs_review' && r.extraction_status === 'verified') return false;
      if (filter === 'explained' && !r.has_explanation) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.file_name.toLowerCase().includes(q) ||
        (r.report_category_label || '').toLowerCase().includes(q)
      );
    });
  }, [reports, query, filter]);

  return (
    <AppShell headerTitle={t.dashboard.recentReports}>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
              {t.dashboard.recentReports}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">{t.dashboard.privacyCardDesc}</p>
          </div>
          <Link to="/reports/upload" className="shrink-0">
            <Button icon={<UploadCloud className="h-4 w-4" />}>{t.dashboard.uploadCta}</Button>
          </Link>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              aria-label={t.dashboard.recentReports}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.upload.reportTitlePlaceholder}
              className={query ? 'pe-10 ps-10' : 'ps-10'}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t.common.close}
                className="absolute end-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-ivory-soft hover:text-ink-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <SegmentedTabs
            ariaLabel={t.dashboard.recentReports}
            activeId={filter}
            onChange={setFilter}
            items={[
              { id: 'all', label: t.dashboard.totalReports, badge: reports.length },
              {
                id: 'verified',
                label: t.trends.statusVerified,
                badge: reports.filter((r) => r.extraction_status === 'verified').length,
              },
              {
                id: 'needs_review',
                label: t.trends.statusNeedsReview,
                badge: reports.filter((r) => r.extraction_status !== 'verified').length,
              },
              {
                id: 'explained',
                label: t.report.aiExplanation,
                badge: reports.filter((r) => r.has_explanation).length,
              },
            ]}
          />
        </div>

        {loading ? (
          <div
            className="space-y-3"
            role="status"
            aria-busy="true"
            aria-live="polite"
          >
            <span className="sr-only">{t.common.loading}</span>
            {[0, 1, 2].map((idx) => (
              <Card key={idx} padding="sm">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Skeleton className="h-5 w-48 max-w-full" />
                      <Skeleton className="h-3.5 w-64 max-w-full" />
                      <div className="flex gap-2">
                        <Skeleton className="h-5 w-20 rounded-full" />
                        <Skeleton className="h-5 w-24 rounded-full" />
                      </div>
                    </div>
                  </div>
                  <Skeleton className="hidden h-9 w-24 rounded-xl sm:block" />
                </div>
              </Card>
            ))}
          </div>
        ) : reports.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-7 w-7" />}
            title={t.dashboard.emptyTitle}
            description={t.dashboard.emptyDesc}
            action={
              <Link to="/reports/upload">
                <Button icon={<Plus className="h-4 w-4" />}>{t.dashboard.uploadCta}</Button>
              </Link>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Search className="h-7 w-7" />}
            title={t.dashboard.recentReports}
            description={`${reports.length} ${t.dashboard.totalReports}`}
            action={
              <Button
                variant="outline"
                icon={<RotateCcw className="h-4 w-4" />}
                onClick={() => {
                  setQuery('');
                  setFilter('all');
                }}
              >
                {t.common.retry}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3">
            {filtered.map((rep) => (
              <Card key={rep.id} padding="sm" interactive>
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-bold text-ink-primary">{rep.title}</h2>
                      <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                        {rep.report_date || new Date(rep.created_at).toLocaleDateString()} •{' '}
                        {rep.file_type.toUpperCase()}
                        {rep.page_count && rep.page_count > 1 ? ` (${rep.page_count} pages)` : ''} •{' '}
                        {rep.measurements_count > 0
                          ? `${rep.measurements_count} values`
                          : `${rep.sections_count ?? 0} clinical sections`}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {rep.report_category_label && (
                          <Badge tone="neutral">{rep.report_category_label}</Badge>
                        )}
                        <Badge
                          tone={
                            rep.extraction_status === 'verified'
                              ? 'sage'
                              : rep.extraction_status === 'needs_review'
                              ? 'saffron'
                              : 'terracotta'
                          }
                        >
                          {Math.round(rep.extraction_confidence * 100)}% confidence
                        </Badge>
                        {rep.has_explanation && (
                          <Badge tone="teal">
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            Explained
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  <Link to={`/reports/${rep.id}`} className="shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />}
                    >
                      {t.dashboard.viewReport}
                    </Button>
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
};
