import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileText,
  GitCompare,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { TimelineReportItem } from '../../types/api';
import { Badge, Button, Card } from '../ui/Primitives';

interface HealthTimelineSectionProps {
  timeline: TimelineReportItem[];
  onExploreBiomarker?: (biomarkerName: string) => void;
}

export const HealthTimelineSection: React.FC<HealthTimelineSectionProps> = ({ timeline }) => {
  const { t } = useLanguage();

  const statusBadge = (item: TimelineReportItem) => {
    const pct = Math.round(item.extraction_confidence * 100);
    if (item.extraction_status === 'verified') {
      return (
        <Badge tone="sage">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">
            {t.trends.statusVerified} ({pct}%)
          </span>
        </Badge>
      );
    }
    if (item.extraction_status === 'needs_review') {
      return (
        <Badge tone="saffron">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">
            {t.trends.statusNeedsReview} ({pct}%)
          </span>
        </Badge>
      );
    }
    return (
      <Badge tone="terracotta">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="tabular-nums">
          {t.trends.statusLowConfidence} ({pct}%)
        </span>
      </Badge>
    );
  };

  return (
    <Card>
      <div className="mb-5">
        <h2 className="text-lg font-extrabold text-ink-primary">{t.trends.timelineTitle}</h2>
        <p className="mt-1 text-xs text-ink-secondary">{t.trends.timelineSubtitle}</p>
      </div>

      <ol className="relative space-y-5 border-s-2 border-mint-soft ps-6">
        {timeline.map((item) => (
          <li key={item.id} className="relative">
            <span
              className={`absolute -start-[31px] top-5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white shadow-sm ${
                item.has_report_date ? 'bg-emerald-brand' : 'bg-saffron'
              }`}
              aria-hidden="true"
            />
            <div className="rounded-2xl border border-[#E3E6E1] bg-ivory-paper p-4 transition-colors hover:border-emerald-brand/40">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-extrabold text-ink-primary">
                        {item.title}
                      </h3>
                      <p className="text-xs font-semibold text-teal-deep">{item.report_type}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                    <span className="inline-flex items-center gap-1 font-medium tabular-nums">
                      <Calendar className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                      {item.has_report_date
                        ? item.report_date_iso || item.report_date
                        : item.effective_date_iso}
                    </span>
                    {!item.has_report_date && (
                      <Badge tone="saffron">{t.trends.dateMissing}</Badge>
                    )}
                    <Badge tone="neutral">
                      {item.biomarkers_count} {t.trends.biomarkersExtracted}
                    </Badge>
                    <Badge tone={item.trend_comparisons_available > 0 ? 'teal' : 'neutral'}>
                      <GitCompare className="h-3 w-3" aria-hidden="true" />
                      {item.trend_comparisons_available} {t.trends.trendMatches}
                    </Badge>
                    {statusBadge(item)}
                    {item.has_explanation && (
                      <Badge tone="teal">
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        AI Explained
                      </Badge>
                    )}
                  </div>

                  {item.comparable_biomarker_names.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.comparable_biomarker_names.slice(0, 6).map((name) => (
                        <span
                          key={name}
                          className="rounded-lg border border-[#E3E6E1] bg-white px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary"
                        >
                          {name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <Link to={`/reports/${item.id}`} className="shrink-0">
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />}
                  >
                    {t.trends.openReport}
                  </Button>
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
};
