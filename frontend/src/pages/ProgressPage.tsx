import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarClock,
  GitCompare,
  Plus,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../services/apiClient';
import type {
  BiomarkerCatalogItem,
  BiomarkerCatalogResponse,
  BiomarkerTrendResponse,
  HealthTimelineResponse,
  TrendCompareResponse,
  TrendExplainResponse,
} from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Button, Card, EmptyState, Skeleton } from '../components/ui/Primitives';
import { HealthTimelineSection } from '../components/trends/HealthTimelineSection';
import { BiomarkerTrendExplorer } from '../components/trends/BiomarkerTrendExplorer';
import { ReportComparisonSection } from '../components/trends/ReportComparisonSection';
import { TrendAiExplanationPanel } from '../components/trends/TrendAiExplanationPanel';

type ActiveTab = 'timeline' | 'explorer' | 'compare';

export const ProgressPage: React.FC = () => {
  const { t, language } = useLanguage();

  const [activeTab, setActiveTab] = useState<ActiveTab>('timeline');
  const [loadingInit, setLoadingInit] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [timelineData, setTimelineData] = useState<HealthTimelineResponse | null>(null);
  const [catalog, setCatalog] = useState<BiomarkerCatalogItem[]>([]);

  const [selectedCanonical, setSelectedCanonical] = useState<string>('');
  const [biomarkerTrend, setBiomarkerTrend] = useState<BiomarkerTrendResponse | null>(null);
  const [loadingBiomarker, setLoadingBiomarker] = useState(false);

  const [reportIdA, setReportIdA] = useState<string>('');
  const [reportIdB, setReportIdB] = useState<string>('');
  const [comparison, setComparison] = useState<TrendCompareResponse | null>(null);
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);

  const [aiExplanation, setAiExplanation] = useState<TrendExplainResponse | null>(null);
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const loadBiomarkerTrend = useCallback(async (canon: string) => {
    if (!canon) return;
    setLoadingBiomarker(true);
    try {
      const data = await apiRequest<BiomarkerTrendResponse>(
        `/api/trends/biomarkers/${encodeURIComponent(canon)}`,
      );
      setBiomarkerTrend(data);
    } catch (err) {
      setInitError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setLoadingBiomarker(false);
    }
  }, [t.common.errorGeneric]);

  const runComparison = useCallback(
    async (idA: string, idB: string) => {
      if (!idA || !idB || idA === idB) return;
      setLoadingCompare(true);
      setCompareError(null);
      try {
        const data = await apiRequest<TrendCompareResponse>('/api/trends/compare', {
          method: 'POST',
          body: JSON.stringify({ report_id_a: idA, report_id_b: idB }),
        });
        setComparison(data);
      } catch (err) {
        setCompareError(err instanceof ApiError ? err.message : t.common.errorGeneric);
      } finally {
        setLoadingCompare(false);
      }
    },
    [t.common.errorGeneric],
  );

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      setLoadingInit(true);
      setInitError(null);
      try {
        const [tl, cat] = await Promise.all([
          apiRequest<HealthTimelineResponse>('/api/trends/timeline'),
          apiRequest<BiomarkerCatalogResponse>('/api/trends/biomarkers'),
        ]);
        if (!active) return;

        setTimelineData(tl);
        setCatalog(cat.biomarkers);

        if (cat.biomarkers.length > 0) {
          const defaultCanon = cat.biomarkers[0].canonical_name;
          setSelectedCanonical(defaultCanon);
          void loadBiomarkerTrend(defaultCanon);
        }

        if (tl.timeline.length >= 2) {
          const firstId = tl.timeline[0].id;
          const lastId = tl.timeline[tl.timeline.length - 1].id;
          setReportIdA(firstId);
          setReportIdB(lastId);
          void runComparison(firstId, lastId);
        }
      } catch (err) {
        if (active) setInitError(err instanceof ApiError ? err.message : t.common.errorGeneric);
      } finally {
        if (active) setLoadingInit(false);
      }
    };

    void loadInitial();
    return () => {
      active = false;
    };
  }, [loadBiomarkerTrend, runComparison, t.common.errorGeneric]);

  const handleSelectBiomarker = (canon: string) => {
    setSelectedCanonical(canon);
    setAiExplanation(null);
    setAiError(null);
    void loadBiomarkerTrend(canon);
  };

  const handleGenerateAiExplanation = async () => {
    setLoadingAi(true);
    setAiError(null);
    try {
      const payload: {
        language: string;
        canonical_name?: string;
        report_ids?: string[];
      } = { language };

      if (activeTab === 'explorer' && selectedCanonical) {
        payload.canonical_name = selectedCanonical;
      } else if (activeTab === 'compare' && reportIdA && reportIdB && reportIdA !== reportIdB) {
        payload.report_ids = [reportIdA, reportIdB];
      }

      const data = await apiRequest<TrendExplainResponse>('/api/trends/explain', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAiExplanation(data);
    } catch (err) {
      setAiError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setLoadingAi(false);
    }
  };

  const aiContextLabel =
    activeTab === 'explorer' && biomarkerTrend
      ? biomarkerTrend.display_name
      : activeTab === 'compare' && comparison
      ? `${comparison.earlier_report.title} vs ${comparison.later_report.title}`
      : t.trends.tabTimeline;

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Page Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
              {t.trends.pageTitle}
            </h1>
            <p className="mt-1.5 max-w-3xl text-sm text-ink-secondary">
              {t.trends.pageSubtitle}
            </p>
          </div>
          <Link to="/reports/upload" className="shrink-0">
            <Button variant="primary" size="md" icon={<Plus className="h-4 w-4" />}>
              {t.trends.uploadReportCta}
            </Button>
          </Link>
        </div>

        {initError && <Alert tone="error">{initError}</Alert>}

        {/* Summary Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card padding="sm">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.trends.summaryReports}
            </p>
            {loadingInit ? (
              <Skeleton className="mt-2 h-8 w-16" />
            ) : (
              <p className="mt-2 text-3xl font-extrabold text-teal-deep">
                {timelineData?.total_reports ?? 0}
              </p>
            )}
          </Card>

          <Card padding="sm">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.trends.summaryBiomarkers}
            </p>
            {loadingInit ? (
              <Skeleton className="mt-2 h-8 w-20" />
            ) : (
              <p className="mt-2 text-3xl font-extrabold text-ink-primary">
                {timelineData?.total_biomarkers_extracted ?? 0}
              </p>
            )}
          </Card>

          <Card padding="sm">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.trends.summaryComparable}
            </p>
            {loadingInit ? (
              <Skeleton className="mt-2 h-8 w-16" />
            ) : (
              <p className="mt-2 text-3xl font-extrabold text-sage-deep">
                {timelineData?.comparable_biomarkers_count ?? 0}
              </p>
            )}
          </Card>

          <Card padding="sm">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.trends.summaryMissingDates}
            </p>
            {loadingInit ? (
              <Skeleton className="mt-2 h-8 w-16" />
            ) : (
              <p
                className={`mt-2 text-3xl font-extrabold ${
                  (timelineData?.reports_missing_dates ?? 0) > 0
                    ? 'text-saffron-dark'
                    : 'text-ink-primary'
                }`}
              >
                {timelineData?.reports_missing_dates ?? 0}
              </p>
            )}
          </Card>
        </div>

        {loadingInit ? (
          <div className="space-y-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
        ) : timelineData && timelineData.total_reports === 0 ? (
          <Card>
            <EmptyState
              icon={<UploadCloud className="h-7 w-7" />}
              title={t.trends.emptyNoReportsTitle}
              description={t.trends.emptyNoReportsDesc}
              action={
                <Link to="/reports/upload">
                  <Button icon={<Plus className="h-4 w-4" />}>
                    {t.trends.uploadReportCta}
                  </Button>
                </Link>
              }
            />
          </Card>
        ) : (
          <>
            {timelineData?.insufficient_data_state === 'single_report' && (
              <Alert tone="info" title={t.trends.emptySingleReportTitle}>
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <span>{t.trends.emptySingleReportDesc}</span>
                  <Link to="/reports/upload" className="shrink-0">
                    <Button variant="outline" size="sm" icon={<Plus className="h-3.5 w-3.5" />}>
                      {t.trends.uploadReportCta}
                    </Button>
                  </Link>
                </div>
              </Alert>
            )}

            {timelineData?.insufficient_data_state === 'no_common_biomarkers' && (
              <Alert tone="warning" title={t.trends.emptyNoCommonTitle}>
                {timelineData.next_step_guidance || t.trends.emptyNoCommonDesc}
              </Alert>
            )}

            {timelineData?.insufficient_data_state === 'missing_dates' &&
              timelineData.next_step_guidance && (
                <Alert tone="warning">{timelineData.next_step_guidance}</Alert>
              )}

            {/* Navigation Tabs */}
            <div
              className="flex flex-wrap gap-2 rounded-2xl border border-[#E5DFD2] bg-white p-2 shadow-card"
              role="tablist"
              aria-label={t.trends.pageTitle}
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'timeline'}
                onClick={() => {
                  setActiveTab('timeline');
                  setAiExplanation(null);
                  setAiError(null);
                }}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                  activeTab === 'timeline'
                    ? 'bg-teal-deep text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-ivory-soft/70 hover:text-ink-primary'
                }`}
              >
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
                <span>{t.trends.tabTimeline}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'explorer'}
                onClick={() => {
                  setActiveTab('explorer');
                  setAiExplanation(null);
                  setAiError(null);
                }}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                  activeTab === 'explorer'
                    ? 'bg-teal-deep text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-ivory-soft/70 hover:text-ink-primary'
                }`}
              >
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
                <span>{t.trends.tabExplorer}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'compare'}
                onClick={() => {
                  setActiveTab('compare');
                  setAiExplanation(null);
                  setAiError(null);
                }}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                  activeTab === 'compare'
                    ? 'bg-teal-deep text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-ivory-soft/70 hover:text-ink-primary'
                }`}
              >
                <GitCompare className="h-4 w-4" aria-hidden="true" />
                <span>{t.trends.tabCompare}</span>
              </button>
            </div>

            {/* Active Tab View */}
            {activeTab === 'timeline' && timelineData && (
              <HealthTimelineSection timeline={timelineData.timeline} />
            )}

            {activeTab === 'explorer' && (
              <BiomarkerTrendExplorer
                catalog={catalog}
                selectedCanonical={selectedCanonical}
                onSelectBiomarker={handleSelectBiomarker}
                trend={biomarkerTrend}
                loading={loadingBiomarker}
              />
            )}

            {activeTab === 'compare' && timelineData && (
              <ReportComparisonSection
                reports={timelineData.timeline}
                reportIdA={reportIdA}
                reportIdB={reportIdB}
                onChangeReportA={setReportIdA}
                onChangeReportB={setReportIdB}
                onCompare={() => void runComparison(reportIdA, reportIdB)}
                comparison={comparison}
                loading={loadingCompare}
                error={compareError}
              />
            )}

            {/* Grounded AI Educational Explanation */}
            <TrendAiExplanationPanel
              explanation={aiExplanation}
              loading={loadingAi}
              error={aiError}
              disabled={(timelineData?.total_reports ?? 0) < 2}
              contextLabel={aiContextLabel}
              onGenerate={() => void handleGenerateAiExplanation()}
            />
          </>
        )}
      </div>
    </AppShell>
  );
};
