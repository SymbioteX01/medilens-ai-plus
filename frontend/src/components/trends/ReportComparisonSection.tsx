import React from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  GitCompare,
  Minus,
  ShieldAlert,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type {
  BiomarkerComparisonRow,
  TimelineReportItem,
  TrendCompareResponse,
} from '../../types/api';
import { Alert, Badge, Button, Card, EmptyState, Select, Skeleton } from '../ui/Primitives';

interface ReportComparisonSectionProps {
  reports: TimelineReportItem[];
  reportIdA: string;
  reportIdB: string;
  onChangeReportA: (id: string) => void;
  onChangeReportB: (id: string) => void;
  onCompare: () => void;
  comparison: TrendCompareResponse | null;
  loading: boolean;
  error: string | null;
}

const DirectionBadge: React.FC<{ row: BiomarkerComparisonRow; unavailableLabel: string }> = ({
  row,
  unavailableLabel,
}) => {
  if (row.direction === 'unavailable') {
    return (
      <Badge tone="terracotta">
        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
        {unavailableLabel}
      </Badge>
    );
  }
  if (row.direction === 'increased') {
    return (
      <Badge tone="saffron">
        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="tabular-nums">
          +{row.absolute_difference} {row.comparison_unit}
          {row.percent_difference !== null ? ` (+${row.percent_difference}%)` : ''}
        </span>
      </Badge>
    );
  }
  if (row.direction === 'decreased') {
    return (
      <Badge tone="teal">
        <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="tabular-nums">
          {row.absolute_difference} {row.comparison_unit}
          {row.percent_difference !== null ? ` (${row.percent_difference}%)` : ''}
        </span>
      </Badge>
    );
  }
  return (
    <Badge tone="sage">
      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="tabular-nums">0 {row.comparison_unit} (0%)</span>
    </Badge>
  );
};

export const ReportComparisonSection: React.FC<ReportComparisonSectionProps> = ({
  reports,
  reportIdA,
  reportIdB,
  onChangeReportA,
  onChangeReportB,
  onCompare,
  comparison,
  loading,
  error,
}) => {
  const { t } = useLanguage();

  if (reports.length < 2) {
    return (
      <Card>
        <EmptyState
          icon={<GitCompare className="h-6 w-6" />}
          title={t.trends.emptySingleReportTitle}
          description={t.trends.emptySingleReportDesc}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="mb-4">
          <h2 className="text-lg font-extrabold text-ink-primary">{t.trends.compareTitle}</h2>
          <p className="mt-1 text-xs text-ink-secondary">{t.trends.compareSubtitle}</p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Select
            id="compare-report-a"
            label={t.trends.firstReport}
            value={reportIdA}
            onChange={(e) => onChangeReportA(e.target.value)}
          >
            {reports.map((rep) => (
              <option key={rep.id} value={rep.id}>
                {rep.title} ({rep.has_report_date ? rep.report_date_iso : rep.effective_date_iso})
              </option>
            ))}
          </Select>

          <Select
            id="compare-report-b"
            label={t.trends.secondReport}
            value={reportIdB}
            onChange={(e) => onChangeReportB(e.target.value)}
          >
            {reports.map((rep) => (
              <option key={rep.id} value={rep.id}>
                {rep.title} ({rep.has_report_date ? rep.report_date_iso : rep.effective_date_iso})
              </option>
            ))}
          </Select>

          <Button
            variant="primary"
            loading={loading}
            disabled={!reportIdA || !reportIdB || reportIdA === reportIdB}
            onClick={onCompare}
            icon={<GitCompare className="h-4 w-4" />}
          >
            {t.trends.compareBtn}
          </Button>
        </div>

        {reportIdA && reportIdB && reportIdA === reportIdB && (
          <Alert tone="warning" className="mt-4">
            {t.progress.selectAtLeastTwo}
          </Alert>
        )}

        {error && (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        )}
      </Card>

      {loading && <Skeleton className="h-56 w-full" />}

      {!loading && comparison && (
        <Card className="space-y-5">
          {/* Chronological Report Header */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#E3E6E1] bg-ivory-paper p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                {t.trends.earlierReport}
              </p>
              <p className="mt-1 text-sm font-extrabold text-ink-primary">
                {comparison.earlier_report.title}
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                {comparison.earlier_report.report_type} •{' '}
                {comparison.earlier_report.has_report_date
                  ? comparison.earlier_report.report_date_iso
                  : `${comparison.earlier_report.effective_date_iso} (${t.trends.dateMissing})`}
              </p>
            </div>
            <div className="rounded-2xl border border-mint-border bg-mint-soft/55 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-brand">
                {t.trends.laterReport}
              </p>
              <p className="mt-1 text-sm font-extrabold text-ink-primary">
                {comparison.later_report.title}
              </p>
              <p className="text-xs text-ink-secondary tabular-nums">
                {comparison.later_report.report_type} •{' '}
                {comparison.later_report.has_report_date
                  ? comparison.later_report.report_date_iso
                  : `${comparison.later_report.effective_date_iso} (${t.trends.dateMissing})`}
              </p>
            </div>
          </div>

          {comparison.warnings.map((w, idx) => (
            <Alert key={idx} tone="warning">
              {w}
            </Alert>
          ))}

          {comparison.common_biomarkers.length === 0 ? (
            <EmptyState
              icon={<GitCompare className="h-6 w-6" />}
              title={t.trends.emptyNoCommonTitle}
              description={comparison.next_step_guidance || t.trends.emptyNoCommonDesc}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-ink-primary">
                  {t.trends.commonBiomarkers} ({comparison.common_biomarkers.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="sage">{comparison.compatible_count} Compatible</Badge>
                  {comparison.incompatible_count > 0 && (
                    <Badge tone="terracotta">
                      {comparison.incompatible_count} {t.trends.comparisonUnavailable}
                    </Badge>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-[#E3E6E1]">
                <table className="w-full text-xs">
                  <thead className="bg-ivory-paper text-ink-muted">
                    <tr className="border-b border-[#E3E6E1]">
                      <th className="px-3.5 py-3 text-start font-bold">Biomarker</th>
                      <th className="px-3.5 py-3 text-start font-bold">{t.trends.earlierReport}</th>
                      <th className="px-3.5 py-3 text-start font-bold">{t.trends.laterReport}</th>
                      <th className="px-3.5 py-3 text-start font-bold">
                        {t.trends.absoluteDiff} / {t.trends.percentDiff}
                      </th>
                      <th className="px-3.5 py-3 text-start font-bold">Clinical & Unit Notes</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {comparison.common_biomarkers.map((row) => (
                      <tr
                        key={row.canonical_name}
                        className="border-b border-[#ECEFEA] align-top last:border-0"
                      >
                        <td className="px-3.5 py-3 font-bold text-ink-primary">
                          <div>{row.display_name}</div>
                          {row.conversion_applied && (
                            <Badge tone="teal" className="mt-1">
                              {t.trends.convertedBadge}
                            </Badge>
                          )}
                        </td>
                        <td className="px-3.5 py-3 tabular-nums">
                          <p className="font-bold text-ink-primary">
                            {row.earlier_value_raw} {row.earlier_unit || ''}
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Ref: {row.earlier_reference_range || '—'}
                          </p>
                          {row.conversion_applied && row.earlier_converted_num !== null && (
                            <p className="text-[11px] font-medium text-emerald-brand">
                              ≈ {row.earlier_converted_num} {row.comparison_unit}
                            </p>
                          )}
                        </td>
                        <td className="px-3.5 py-3 tabular-nums">
                          <p className="font-bold text-ink-primary">
                            {row.later_value_raw} {row.later_unit || ''}
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Ref: {row.later_reference_range || '—'}
                          </p>
                        </td>
                        <td className="px-3.5 py-3">
                          <DirectionBadge
                            row={row}
                            unavailableLabel={t.trends.comparisonUnavailable}
                          />
                          {row.percent_difference_note && (
                            <p className="mt-1 text-[11px] text-ink-muted">
                              {row.percent_difference_note}
                            </p>
                          )}
                        </td>
                        <td className="space-y-1 px-3.5 py-3 text-[11px] text-ink-secondary">
                          {row.availability_reason && (
                            <p className="font-semibold text-terracotta-dark">
                              {row.availability_reason}
                            </p>
                          )}
                          {row.conversion_note && (
                            <p className="text-emerald-brand">{row.conversion_note}</p>
                          )}
                          {row.reference_ranges_differ && (
                            <p className="flex items-center gap-1 font-medium text-saffron-dark">
                              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {t.trends.referenceRangesDiffer}
                            </p>
                          )}
                          {row.uncertainty_warning && (
                            <p className="text-saffron-dark">{row.uncertainty_warning}</p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {(comparison.earlier_only_biomarkers.length > 0 ||
            comparison.later_only_biomarkers.length > 0) && (
            <div className="grid gap-4 border-t border-[#ECEFEA] pt-4 sm:grid-cols-2">
              {comparison.earlier_only_biomarkers.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-bold text-ink-muted">
                    {t.trends.earlierOnly}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {comparison.earlier_only_biomarkers.map((name) => (
                      <Badge key={name} tone="neutral">
                        {name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              {comparison.later_only_biomarkers.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-bold text-ink-muted">
                    {t.trends.laterOnly}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {comparison.later_only_biomarkers.map((name) => (
                      <Badge key={name} tone="neutral">
                        {name}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-ink-muted">{comparison.disclaimer}</p>
        </Card>
      )}
    </div>
  );
};
