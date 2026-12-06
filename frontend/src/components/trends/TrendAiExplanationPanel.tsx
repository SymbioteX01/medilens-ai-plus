import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { isAiConfigError } from '../../services/apiClient';
import type { TrendExplainResponse } from '../../types/api';
import { Alert, Badge, Button, Card, Skeleton } from '../ui/Primitives';

interface TrendAiExplanationPanelProps {
  explanation: TrendExplainResponse | null;
  loading: boolean;
  error: string | null;
  disabled?: boolean;
  contextLabel?: string;
  onGenerate: () => void;
}

export const TrendAiExplanationPanel: React.FC<TrendAiExplanationPanelProps> = ({
  explanation,
  loading,
  error,
  disabled = false,
  contextLabel,
  onGenerate,
}) => {
  const { t } = useLanguage();

  return (
    <Card className="ai-simple-surface border-saffron/45">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-brand text-white">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="text-lg font-extrabold text-ink-primary">{t.trends.aiTitle}</h2>
            {contextLabel && <Badge tone="teal">{contextLabel}</Badge>}
          </div>
          <p className="mt-1.5 text-xs text-ink-secondary">{t.trends.aiSubtitle}</p>
        </div>
        <Button
          variant="primary"
          size="md"
          loading={loading}
          disabled={disabled}
          onClick={onGenerate}
          icon={<Sparkles className="h-4 w-4" />}
          className="shrink-0"
        >
          {loading ? t.trends.aiGenerating : t.trends.aiExplainBtn}
        </Button>
      </div>

      {error && (
        <Alert
          tone="warning"
          title={isAiConfigError(error) ? t.common.configMissingTitle : undefined}
          className="mt-4"
        >
          {error}
        </Alert>
      )}

      {loading && (
        <div className="mt-5 space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}

      {!loading && explanation && (
        <div className="mt-5 space-y-5 border-t border-saffron/30 pt-5">
          {!explanation.evidence_sufficient ? (
            <Alert tone="warning" title={t.trends.aiInsufficientTitle}>
              <p>{explanation.insufficient_evidence_reason || explanation.summary}</p>
            </Alert>
          ) : (
            <div className="rounded-2xl border border-[#E3E6E1] bg-white p-4 shadow-sm">
              <p className="text-sm font-medium leading-relaxed text-ink-primary">
                {explanation.summary}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone="sage">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span className="tabular-nums">
                    {explanation.included_observations_count} verified observations analyzed
                  </span>
                </Badge>
                {explanation.excluded_unverified_count > 0 && (
                  <Badge tone="saffron">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    <span className="tabular-nums">
                      {explanation.excluded_unverified_count} {t.trends.aiExcludedNote}
                    </span>
                  </Badge>
                )}
              </div>
            </div>
          )}

          {explanation.what_changed.length > 0 && (
            <div className="rounded-2xl border border-[#E3E6E1] bg-white p-4">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-ink-primary">
                <TrendingUp className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                {t.trends.aiWhatChanged}
              </h3>
              <ul className="list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-ink-secondary">
                {explanation.what_changed.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {explanation.stable_values.length > 0 && (
            <div className="rounded-2xl border border-[#E3E6E1] bg-white p-4">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-ink-primary">
                <CheckCircle2 className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                {t.trends.aiStableValues}
              </h3>
              <ul className="list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-ink-secondary">
                {explanation.stable_values.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {explanation.discuss_with_doctor.length > 0 && (
            <div className="rounded-2xl border border-[#E3E6E1] bg-white p-4">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-ink-primary">
                <HelpCircle className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                {t.trends.aiDiscussDoctor}
              </h3>
              <ul className="list-disc space-y-1.5 ps-5 text-xs leading-relaxed text-ink-secondary">
                {explanation.discuss_with_doctor.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {(explanation.data_limitations.length > 0 ||
            explanation.excluded_unverified_notes.length > 0) && (
            <div className="rounded-2xl border border-saffron/45 bg-saffron-soft p-4">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold text-ink-primary">
                <ShieldAlert className="h-4 w-4 text-saffron-dark" aria-hidden="true" />
                {t.trends.aiLimitations}
              </h3>
              <ul className="list-disc space-y-1 ps-5 text-xs text-ink-secondary">
                {explanation.data_limitations.map((item, i) => (
                  <li key={`lim-${i}`}>{item}</li>
                ))}
                {explanation.excluded_unverified_notes.map((note, i) => (
                  <li key={`excl-${i}`} className="text-saffron-dark">
                    {note}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {explanation.sources.length > 0 && (
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-muted">
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                {t.report.sourcesTitle}
              </p>
              <div className="flex flex-wrap gap-2">
                {explanation.sources.map((src) => (
                  <a
                    key={src.id}
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-xl border border-[#E3E6E1] bg-white px-3 py-1.5 text-xs font-semibold text-emerald-brand hover:underline"
                  >
                    {src.title} ({src.organization})
                  </a>
                ))}
              </div>
            </div>
          )}

          <p className="text-xs font-medium text-ink-secondary">{explanation.disclaimer}</p>
        </div>
      )}
    </Card>
  );
};
