import React from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { CheckCircle2, ExternalLink, FileText, AlertTriangle } from 'lucide-react';
import type { HealthHistoryEvidenceRef } from '../../types/api';

const SafeLink: React.FC<{ to: string; className?: string; children: React.ReactNode }> = ({
  to,
  className,
  children,
}) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link to={to} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} className={className}>
      {children}
    </a>
  );
};

export const EvidenceCard: React.FC<{
  evidence: HealthHistoryEvidenceRef;
  openReportLabel: string;
}> = ({ evidence, openReportLabel }) => {
  return (
    <div className="flex items-start justify-between gap-2.5 rounded-xl border border-[#DDE5E0] bg-white p-2.5 text-xs shadow-sm transition-colors hover:border-emerald-brand/40">
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-brand" aria-hidden="true" />
          <p className="truncate font-bold text-ink-primary tabular-nums">
            {evidence.biomarker}: {evidence.original_value} {evidence.original_unit || ''}
          </p>
        </div>
        <p className="truncate text-[11px] text-ink-secondary">
          {evidence.report_title} • {evidence.report_date || 'Date missing'}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {evidence.reference_range && (
            <span className="text-ink-muted tabular-nums">Ref: {evidence.reference_range}</span>
          )}
          {evidence.is_verified ? (
            <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-brand">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Verified
            </span>
          ) : (
            <span className="inline-flex items-center gap-0.5 font-semibold text-saffron-dark">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Unverified
            </span>
          )}
        </div>
      </div>
      <SafeLink
        to={`/reports/${evidence.report_id}`}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-mint-soft px-2.5 py-1.5 text-[11px] font-bold text-teal-deep transition-colors hover:bg-mint-soft/75 hover:underline"
      >
        <span>{openReportLabel}</span>
        <ExternalLink className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
      </SafeLink>
    </div>
  );
};
