import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  FileText,
  Lock,
  MessageSquare,
  Plus,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGE_MAP } from '../i18n';
import { apiRequest } from '../services/apiClient';
import type { ConversationSummary, MedicalReportSummary } from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
} from '../components/ui/Primitives';

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { t, language } = useLanguage();
  const [reports, setReports] = useState<MedicalReportSummary[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [repList, chatList] = await Promise.all([
          apiRequest<MedicalReportSummary[]>('/api/reports'),
          apiRequest<ConversationSummary[]>('/api/chat/conversations'),
        ]);
        if (active) {
          setReports(repList);
          setConversations(chatList);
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

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
        {/* Welcome Header */}
        <div className="flex flex-col justify-between gap-4 rounded-3xl border border-[#DFD8C8] bg-gradient-to-r from-teal-deep to-teal-muted p-6 text-white shadow-card sm:flex-row sm:items-center sm:p-8">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                {t.dashboard.preferredLanguage}: {langMeta.nativeName}
              </span>
            </div>
            <h1 className="text-2xl font-extrabold sm:text-3xl">
              {t.dashboard.greeting}, {user?.full_name || 'Member'}
            </h1>
            <p className="text-sm text-ivory-warm">{t.brand.corePromise}</p>
          </div>
          <Link to="/reports/upload" className="shrink-0">
            <Button variant="secondary" size="lg" icon={<Plus className="h-5 w-5" />}>
              {t.dashboard.uploadCta}
            </Button>
          </Link>
        </div>

        {error && <Alert tone="error">{error}</Alert>}

        {/* Top Summary Stats (real DB counts only) */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.dashboard.totalReports}
            </p>
            {loading ? (
              <Skeleton className="mt-2 h-8 w-16" />
            ) : (
              <p className="mt-2 text-3xl font-extrabold text-teal-deep">{reports.length}</p>
            )}
          </Card>

          <Card>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.dashboard.latestReport}
            </p>
            {loading ? (
              <Skeleton className="mt-2 h-8 w-40" />
            ) : latestReport ? (
              <div className="mt-2">
                <p className="truncate text-base font-bold text-ink-primary">{latestReport.title}</p>
                <p className="text-xs text-ink-muted">
                  {latestReport.measurements_count > 0
                    ? `${latestReport.measurements_count} measurements`
                    : `${latestReport.sections_count ?? 0} clinical sections`}{' '}
                  • {Math.round(latestReport.extraction_confidence * 100)}% confidence
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-ink-muted">—</p>
            )}
          </Card>

          <Card>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.dashboard.privacyCardTitle}
            </p>
            <p className="mt-2 text-xs text-ink-secondary leading-relaxed">
              {t.dashboard.privacyCardDesc}
            </p>
            <Link
              to="/profile"
              className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-teal-deep hover:underline"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.nav.profile}</span>
            </Link>
          </Card>
        </div>

        {/* Main Content Grid */}
        <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
          {/* Recent Reports */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-extrabold text-ink-primary">
                {t.dashboard.recentReports}
              </h2>
              {reports.length >= 2 && (
                <Link
                  to="/progress"
                  className="text-sm font-bold text-teal-deep hover:underline"
                >
                  {t.dashboard.compareReports}
                </Link>
              )}
            </div>

            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-24 w-full" />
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
                {reports.map((rep) => (
                  <Card key={rep.id} padding="sm" className="hover:border-teal-deep/40 transition-colors">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-tint text-teal-deep">
                          <FileText className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div>
                          <h3 className="font-bold text-ink-primary">{rep.title}</h3>
                          <p className="text-xs text-ink-muted">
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

          {/* Right Sidebar: Shortcuts, Timeline & Recent Chats */}
          <div className="space-y-6">
            <Card>
              <h2 className="mb-3 text-base font-extrabold text-ink-primary">
                {t.dashboard.shortcutsTitle}
              </h2>
              <div className="grid gap-2.5">
                <Link to="/reports/upload">
                  <Button variant="primary" className="w-full justify-start" icon={<UploadCloud className="h-4 w-4" />}>
                    {t.dashboard.uploadCta}
                  </Button>
                </Link>
                <Link to="/assistant">
                  <Button variant="outline" className="w-full justify-start" icon={<MessageSquare className="h-4 w-4" />}>
                    {t.dashboard.openAssistant}
                  </Button>
                </Link>
                <Link to="/progress">
                  <Button variant="outline" className="w-full justify-start" icon={<Activity className="h-4 w-4" />}>
                    {t.dashboard.compareReports}
                  </Button>
                </Link>
              </div>
            </Card>

            <Card>
              <h2 className="mb-3 text-base font-extrabold text-ink-primary">
                {t.dashboard.healthTimeline}
              </h2>
              {reports.length === 0 ? (
                <p className="text-xs text-ink-muted">{t.dashboard.emptyDesc}</p>
              ) : (
                <ol className="space-y-3 border-s-2 border-teal-tint ps-4">
                  {reports.slice(0, 5).map((r) => (
                    <li key={r.id} className="relative">
                      <span
                        className="absolute -start-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-teal-deep"
                        aria-hidden="true"
                      />
                      <Link to={`/reports/${r.id}`} className="block hover:text-teal-deep">
                        <p className="text-sm font-semibold text-ink-primary">{r.title}</p>
                        <p className="text-xs text-ink-muted">
                          {r.report_date || new Date(r.created_at).toLocaleDateString()}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-extrabold text-ink-primary">
                  {t.dashboard.recentChats}
                </h2>
                <Link to="/assistant" className="text-xs font-bold text-teal-deep hover:underline">
                  {t.nav.assistant}
                </Link>
              </div>
              {conversations.length === 0 ? (
                <p className="text-xs text-ink-muted">{t.chat.emptyState}</p>
              ) : (
                <ul className="space-y-2">
                  {conversations.slice(0, 4).map((c) => (
                    <li key={c.id}>
                      <Link
                        to={`/assistant?conversation=${c.id}`}
                        className="block rounded-xl border border-[#EFEAE0] bg-ivory-soft/50 p-3 hover:border-teal-deep/35"
                      >
                        <p className="truncate text-sm font-semibold text-ink-primary">{c.title}</p>
                        <p className="text-xs text-ink-muted">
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
