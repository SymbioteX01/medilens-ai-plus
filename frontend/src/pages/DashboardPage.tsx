import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  HeartHandshake,
  Lock,
  MessageSquare,
  Mic,
  Plus,
  Sparkles,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGE_MAP } from '../i18n';
import { apiRequest } from '../services/apiClient';
import type {
  BiomarkerCatalogItem,
  BiomarkerCatalogResponse,
  ConversationSummary,
  MedicalReportSummary,
} from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
} from '../components/ui/Primitives';
import { UploadBannerIllustration } from '../components/illustrations/IndianHealthIllustrations';

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const [reports, setReports] = useState<MedicalReportSummary[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [biomarkers, setBiomarkers] = useState<BiomarkerCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [repList, chatList, bioRes] = await Promise.all([
          apiRequest<MedicalReportSummary[]>('/api/reports'),
          apiRequest<ConversationSummary[]>('/api/chat/conversations'),
          apiRequest<BiomarkerCatalogResponse>('/api/trends/biomarkers').catch(() => ({
            biomarkers: [],
          })),
        ]);
        if (active) {
          setReports(repList);
          setConversations(chatList);
          setBiomarkers(bioRes.biomarkers || []);
        }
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

  const latestReport = reports[0] || null;
  const langMeta = LANGUAGE_MAP[language];
  const glanceBiomarkers = biomarkers.filter((b) => b.latest_value_raw).slice(0, 3);

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Personalized Greeting Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
              {t.dashboard.greeting}, {user?.full_name || 'Member'}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">{t.brand.corePromise}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="teal">
              {t.dashboard.preferredLanguage}: {langMeta.nativeName}
            </Badge>
          </div>
        </div>

        {/* Hero Upload Banner (Soft Mint Surface) */}
        <div className="mint-hero-surface relative overflow-hidden rounded-3xl border border-mint-border p-6 shadow-card sm:p-8">
          <div className="grid items-center gap-6 md:grid-cols-[1fr_180px]">
            <div className="space-y-3">
              <Badge tone="sage">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.nav.uploadReport}</span>
              </Badge>
              <h2 className="text-xl font-extrabold text-ink-primary sm:text-2xl">
                {t.upload.title}
              </h2>
              <p className="max-w-xl text-sm text-ink-secondary leading-relaxed">
                {t.upload.subtitle} {t.upload.dropHint}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link to="/reports/upload">
                  <Button size="lg" icon={<UploadCloud className="h-5 w-5" />}>
                    {t.dashboard.uploadCta}
                  </Button>
                </Link>
                <Link to="/assistant?companion=history">
                  <Button variant="outline" size="lg" icon={<HeartHandshake className="h-5 w-5 text-emerald-brand" />}>
                    {t.voice.modeHealthCompanion}
                  </Button>
                </Link>
              </div>
            </div>
            <div className="hidden justify-end md:flex">
              <UploadBannerIllustration className="h-32 w-auto" />
            </div>
          </div>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        {/* Real Health Overview Cards (Zero Fabricated Metrics) */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card padding="sm">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.dashboard.totalReports}
            </p>
            {loading ? (
              <Skeleton className="mt-2 h-8 w-16" />
            ) : (
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <p className="text-3xl font-extrabold text-emerald-brand tabular-nums">
                  {reports.length}
                </p>
                {reports.length > 0 && (
                  <Link
                    to="/reports"
                    className="text-xs font-bold text-teal-deep hover:underline"
                  >
                    {t.dashboard.viewReport}
                  </Link>
                )}
              </div>
            )}
          </Card>

          <Card padding="sm">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.dashboard.latestReport}
            </p>
            {loading ? (
              <Skeleton className="mt-2 h-8 w-40" />
            ) : latestReport ? (
              <Link to={`/reports/${latestReport.id}`} className="mt-2 block group">
                <p className="truncate text-base font-bold text-ink-primary group-hover:text-emerald-brand">
                  {latestReport.title}
                </p>
                <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
                  {latestReport.measurements_count > 0
                    ? `${latestReport.measurements_count} measurements`
                    : `${latestReport.sections_count ?? 0} clinical sections`}{' '}
                  • {Math.round(latestReport.extraction_confidence * 100)}% confidence
                </p>
              </Link>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">—</p>
            )}
          </Card>

          <Card padding="sm">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.dashboard.privacyCardTitle}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
              {t.dashboard.privacyCardDesc}
            </p>
            <Link
              to="/profile"
              className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-emerald-brand hover:underline"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.nav.profile}</span>
            </Link>
          </Card>
        </div>

        {/* Real Extracted Biomarkers Preview (only shown when user has real measurements) */}
        {!loading && glanceBiomarkers.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold text-ink-primary">{t.trends.pageTitle}</h2>
              <Link
                to="/progress"
                className="inline-flex items-center gap-1 text-sm font-bold text-emerald-brand hover:underline"
              >
                <span>{t.trends.tabExplorer}</span>
                <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {glanceBiomarkers.map((bio) => (
                <Link key={bio.canonical_name} to="/progress" className="block">
                  <Card interactive padding="sm" className="h-full">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-ink-secondary">{bio.display_name}</p>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-mint-soft text-emerald-brand">
                        <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>
                    <p className="mt-2 text-2xl font-extrabold text-ink-primary tabular-nums">
                      {bio.latest_value_raw}{' '}
                      <span className="text-xs font-semibold text-ink-muted">
                        {bio.latest_unit || ''}
                      </span>
                    </p>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <Badge tone={bio.verified_observation_count > 0 ? 'sage' : 'saffron'}>
                        {bio.verified_observation_count > 0 ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            {t.trends.verifiedBadge}
                          </>
                        ) : (
                          t.trends.unverifiedBadge
                        )}
                      </Badge>
                      {bio.latest_date && (
                        <span className="text-ink-muted tabular-nums">{bio.latest_date}</span>
                      )}
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Main Content Grid */}
        <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
          {/* Recent Reports */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-extrabold text-ink-primary">
                {t.dashboard.recentReports}
              </h2>
              <div className="flex items-center gap-3">
                {reports.length >= 2 && (
                  <Link
                    to="/progress"
                    className="text-sm font-bold text-emerald-brand hover:underline"
                  >
                    {t.dashboard.compareReports}
                  </Link>
                )}
                {reports.length > 0 && (
                  <Link
                    to="/reports"
                    className="inline-flex items-center gap-1 text-sm font-bold text-teal-deep hover:underline"
                  >
                    <span>{t.trends.openReport}</span>
                    <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>

            {loading ? (
              <div
                className="space-y-3"
                role="status"
                aria-busy="true"
                aria-live="polite"
              >
                <span className="sr-only">{t.common.loading}</span>
                {[0, 1].map((idx) => (
                  <Card key={idx} padding="sm">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <Skeleton className="h-11 w-11 shrink-0 rounded-xl" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <Skeleton className="h-5 w-44 max-w-full" />
                          <Skeleton className="h-3.5 w-56 max-w-full" />
                        </div>
                      </div>
                      <Skeleton className="hidden h-9 w-24 rounded-xl sm:block" />
                    </div>
                  </Card>
                ))}
              </div>
            ) : reports.length === 0 ? (
              <EmptyState
                icon={<UploadCloud className="h-7 w-7" />}
                title={t.dashboard.emptyTitle}
                description={t.dashboard.emptyDesc}
                action={
                  <Link to="/reports/upload">
                    <Button icon={<Plus className="h-4 w-4" />}>{t.dashboard.uploadCta}</Button>
                  </Link>
                }
              />
            ) : (
              <div className="space-y-3">
                {reports.slice(0, 6).map((rep) => (
                  <Card
                    key={rep.id}
                    padding="sm"
                    interactive
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                          <FileText className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate font-bold text-ink-primary">{rep.title}</h3>
                          <p className="text-xs text-ink-muted tabular-nums">
                            {rep.report_date || new Date(rep.created_at).toLocaleDateString()} •{' '}
                            {rep.file_type.toUpperCase()}
                            {rep.page_count && rep.page_count > 1 ? ` (${rep.page_count} pages)` : ''} •{' '}
                            {rep.measurements_count > 0
                              ? `${rep.measurements_count} values`
                              : `${rep.sections_count ?? 0} clinical sections`}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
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

          {/* Right Sidebar: Companion & Voice Entry, Quick Actions, Timeline & Recent Chats */}
          <div className="space-y-5">
            {/* Health Companion & Voice Agent Entry Cards */}
            <Card className="border-mint-border bg-mint-soft/45" padding="sm">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-brand text-white">
                  <HeartHandshake className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-extrabold text-ink-primary">
                    {t.voice.modeHealthCompanion}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                    {t.voice.modeCompanionDesc}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link to="/assistant?companion=history">
                      <Button size="sm" icon={<MessageSquare className="h-3.5 w-3.5" />}>
                        {t.dashboard.openAssistant}
                      </Button>
                    </Link>
                    <Link to="/assistant?mode=voice&companion=history">
                      <Button variant="outline" size="sm" icon={<Mic className="h-3.5 w-3.5" />}>
                        {t.voice.tabVoice}
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </Card>

            {/* Quick Actions */}
            <Card padding="sm">
              <h2 className="mb-3 text-base font-extrabold text-ink-primary">
                {t.dashboard.shortcutsTitle}
              </h2>
              <div className="grid gap-2">
                <Link to="/reports/upload">
                  <Button
                    variant="primary"
                    className="w-full justify-start"
                    icon={<UploadCloud className="h-4 w-4" />}
                  >
                    {t.dashboard.uploadCta}
                  </Button>
                </Link>
                <Link to="/progress">
                  <Button
                    variant="outline"
                    className="w-full justify-start"
                    icon={<Activity className="h-4 w-4" />}
                  >
                    {t.trends.pageTitle}
                  </Button>
                </Link>
                <Link to="/assistant">
                  <Button
                    variant="outline"
                    className="w-full justify-start"
                    icon={<MessageSquare className="h-4 w-4" />}
                  >
                    {t.nav.assistant}
                  </Button>
                </Link>
                <Link to="/evidence">
                  <Button
                    variant="outline"
                    className="w-full justify-start"
                    icon={<BookOpen className="h-4 w-4" />}
                  >
                    {t.evidence.navTitle}
                  </Button>
                </Link>
              </div>
            </Card>

            {/* Health Progress Timeline Preview */}
            <Card padding="sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-extrabold text-ink-primary">
                  {t.dashboard.healthTimeline}
                </h2>
                <Link to="/progress" className="text-xs font-bold text-emerald-brand hover:underline">
                  {t.trends.tabTimeline}
                </Link>
              </div>
              {reports.length === 0 ? (
                <p className="text-xs text-ink-muted">{t.dashboard.emptyDesc}</p>
              ) : (
                <ol className="space-y-3 border-s-2 border-mint-soft ps-4">
                  {reports.slice(0, 5).map((r) => (
                    <li key={r.id} className="relative">
                      <span
                        className="absolute -start-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-brand"
                        aria-hidden="true"
                      />
                      <Link to={`/reports/${r.id}`} className="block hover:text-emerald-brand">
                        <p className="truncate text-sm font-semibold text-ink-primary">{r.title}</p>
                        <p className="text-xs text-ink-muted tabular-nums">
                          {r.report_date || new Date(r.created_at).toLocaleDateString()}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            {/* Recent AI Conversations */}
            <Card padding="sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-extrabold text-ink-primary">
                  {t.dashboard.recentChats}
                </h2>
                <Link to="/assistant" className="text-xs font-bold text-emerald-brand hover:underline">
                  {t.nav.assistant}
                </Link>
              </div>
              {conversations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CFD6CF] bg-ivory-paper p-3.5 text-center">
                  <p className="text-xs text-ink-muted">{t.chat.emptyState}</p>
                  <Link to="/assistant" className="mt-2.5 inline-block">
                    <Button variant="outline" size="sm" icon={<MessageSquare className="h-3.5 w-3.5" />}>
                      {t.chat.newChat}
                    </Button>
                  </Link>
                </div>
              ) : (
                <ul className="space-y-2">
                  {conversations.slice(0, 4).map((c) => (
                    <li key={c.id}>
                      <Link
                        to={`/assistant?conversation=${c.id}`}
                        className="block rounded-xl border border-[#ECEFEA] bg-ivory-paper p-3 transition-colors hover:border-emerald-brand/40"
                      >
                        <p className="truncate text-sm font-semibold text-ink-primary">{c.title}</p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {c.message_count} messages • {c.report_title || t.chat.noReportContext}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
};
