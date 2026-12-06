import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  ShieldAlert,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLanguage } from '../../context/LanguageContext';
import type {
  BiomarkerCatalogItem,
  BiomarkerObservationItem,
  BiomarkerTrendResponse,
} from '../../types/api';
import { Alert, Badge, Card, EmptyState, Select, Skeleton } from '../ui/Primitives';

interface BiomarkerTrendExplorerProps {
  catalog: BiomarkerCatalogItem[];
  selectedCanonical: string;
  onSelectBiomarker: (canonicalName: string) => void;
  trend: BiomarkerTrendResponse | null;
  loading: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: BiomarkerObservationItem }>;
}

const ObservationTooltip: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || !payload.length) return null;
  const pt = payload[0].payload;
  return (
    <div className="max-w-xs rounded-2xl border border-[#E3E6E1] bg-white p-3.5 text-xs shadow-elevated">
      <p className="font-extrabold text-ink-primary">{pt.biomarker_name}</p>
      <p className="mt-0.5 text-[11px] font-semibold text-emerald-brand">{pt.report_title}</p>
      <p className="text-[11px] text-ink-muted tabular-nums">
        {pt.has_report_date
          ? pt.report_date_iso || pt.report_date
          : `${pt.effective_date_iso} (upload date fallback)`}
      </p>
      <div className="mt-2 space-y-1 border-t border-[#ECEFEA] pt-2">
        <p className="text-ink-primary tabular-nums">
          <span className="font-semibold">Original value:</span>{' '}
          <span className="font-bold">
            {pt.original_value_raw} {pt.original_unit || ''}
          </span>
        </p>
        {pt.conversion_applied && pt.normalized_value_num !== null && (
          <p className="text-emerald-brand tabular-nums">
            <span className="font-semibold">Plotted as:</span> {pt.normalized_value_num}{' '}
            {pt.normalized_unit}
          </p>
        )}
        <p className="text-ink-secondary tabular-nums">
          <span className="font-semibold">Ref range:</span>{' '}
          {pt.reference_range_raw || 'Not printed'}
        </p>
        <p className="text-ink-secondary tabular-nums">
          <span className="font-semibold">Confidence:</span>{' '}
          {Math.round(pt.extraction_confidence * 100)}% (
          {pt.is_verified ? 'Verified' : 'Unverified / Uncertain'})
        </p>
      </div>
    </div>
  );
};

export const BiomarkerTrendExplorer: React.FC<BiomarkerTrendExplorerProps> = ({
  catalog,
  selectedCanonical,
  onSelectBiomarker,
  trend,
  loading,
}) => {
  const { t } = useLanguage();

  const yDomain = useMemo<[number, number] | ['auto', 'auto']>(() => {
    if (!trend || trend.chartable_points.length === 0) return ['auto', 'auto'];
    const vals = trend.chartable_points
      .map((p) => p.normalized_value_num)
      .filter((v): v is number => v !== null);
    if (trend.reference_band?.ref_low !== null && trend.reference_band?.ref_low !== undefined) {
      vals.push(trend.reference_band.ref_low);
    }
    if (trend.reference_band?.ref_high !== null && trend.reference_band?.ref_high !== undefined) {
      vals.push(trend.reference_band.ref_high);
    }
    if (vals.length === 0) return ['auto', 'auto'];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max((max - min) * 0.15, max * 0.08, 0.5);
    return [Number(Math.max(0, min - pad).toFixed(2)), Number((max + pad).toFixed(2))];
  }, [trend]);

  if (catalog.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={<Activity className="h-6 w-6" />}
          title={t.trends.emptyNoReportsTitle}
          description={t.trends.emptyNoReportsDesc}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-extrabold text-ink-primary">{t.trends.explorerTitle}</h2>
            <p className="mt-1 text-xs text-ink-secondary">{t.trends.explorerSubtitle}</p>
          </div>
          <div className="w-full sm:w-72">
            <Select
              id="biomarker-select"
              label={t.trends.selectBiomarker}
              value={selectedCanonical}
              onChange={(e) => onSelectBiomarker(e.target.value)}
            >
              {catalog.map((item) => (
                <option key={item.canonical_name} value={item.canonical_name}>
                  {item.display_name} ({item.observation_count})
                </option>
              ))}
            </Select>
          </div>
        </div>

        {/* Quick Biomarker Pills */}
        <div className="mb-5 flex flex-wrap gap-2">
          {catalog.map((item) => {
            const active = item.canonical_name === selectedCanonical;
            return (
              <button
                key={item.canonical_name}
                type="button"
                onClick={() => onSelectBiomarker(item.canonical_name)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-emerald-brand bg-emerald-brand text-white shadow-sm'
                    : 'border-[#E3E6E1] bg-ivory-paper text-ink-primary hover:border-emerald-brand/50'
                }`}
              >
                <span>{item.display_name}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-ink-muted'
                  }`}
                >
                  {item.observation_count}
                </span>
                {item.has_unit_conflict && (
                  <AlertTriangle
                    className={`h-3 w-3 ${active ? 'text-saffron-soft' : 'text-saffron-dark'}`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : trend ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEFEA] pb-3">
              <div>
                <h3 className="text-xl font-extrabold text-ink-primary">
                  {trend.display_name}
                  {trend.chart_unit ? ` (${trend.chart_unit})` : ''}
                </h3>
                <p className="mt-0.5 text-xs text-ink-secondary">{trend.reference_range_note}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {trend.reference_band && (
                  <Badge tone="sage">
                    {t.trends.referenceBandLabel}:{' '}
                    <span className="tabular-nums">
                      {trend.reference_band.ref_low ?? '—'} to {trend.reference_band.ref_high ?? '—'}{' '}
                      {trend.reference_band.unit}
                    </span>
                  </Badge>
                )}
                {trend.unverified_count > 0 && (
                  <Badge tone="saffron">
                    {trend.unverified_count} {t.trends.unverifiedBadge}
                  </Badge>
                )}
              </div>
            </div>

            {trend.insufficient_data_reason && trend.next_step_guidance && (
              <Alert
                tone={trend.insufficient_data_reason === 'missing_dates' ? 'info' : 'warning'}
              >
                {trend.next_step_guidance}
              </Alert>
            )}

            {trend.chartable_points.length > 0 ? (
              <div className="h-72 w-full rounded-2xl border border-[#E3E6E1] bg-ivory-paper p-3">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={trend.chartable_points}
                    margin={{ top: 12, right: 20, left: 4, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E3E6E1" />
                    <XAxis
                      dataKey="effective_date_iso"
                      tick={{ fontSize: 11, fill: '#435B59' }}
                    />
                    <YAxis
                      domain={yDomain}
                      tick={{ fontSize: 11, fill: '#435B59' }}
                      unit={trend.chart_unit ? ` ${trend.chart_unit}` : ''}
                      width={75}
                    />
                    <Tooltip content={<ObservationTooltip />} />
                    {trend.reference_band &&
                      trend.reference_band.ref_low !== null &&
                      trend.reference_band.ref_high !== null && (
                        <ReferenceArea
                          y1={trend.reference_band.ref_low}
                          y2={trend.reference_band.ref_high}
                          fill="#E5F5EE"
                          fillOpacity={0.7}
                          stroke="#087F5B"
                          strokeOpacity={0.35}
                          strokeDasharray="4 4"
                        />
                      )}
                    {trend.reference_band &&
                      trend.reference_band.ref_low === null &&
                      trend.reference_band.ref_high !== null && (
                        <ReferenceLine
                          y={trend.reference_band.ref_high}
                          stroke="#087F5B"
                          strokeDasharray="4 4"
                          label={{
                            value: `< ${trend.reference_band.ref_high}`,
                            position: 'insideTopRight',
                            fill: '#087F5B',
                            fontSize: 11,
                          }}
                        />
                      )}
                    {trend.reference_band &&
                      trend.reference_band.ref_high === null &&
                      trend.reference_band.ref_low !== null && (
                        <ReferenceLine
                          y={trend.reference_band.ref_low}
                          stroke="#087F5B"
                          strokeDasharray="4 4"
                          label={{
                            value: `> ${trend.reference_band.ref_low}`,
                            position: 'insideBottomRight',
                            fill: '#087F5B',
                            fontSize: 11,
                          }}
                        />
                      )}
                    <Line
                      type="monotone"
                      dataKey="normalized_value_num"
                      name={trend.display_name}
                      stroke="#087F5B"
                      strokeWidth={3}
                      dot={(dotProps) => {
                        const { cx, cy, payload } = dotProps as {
                          cx?: number;
                          cy?: number;
                          payload?: BiomarkerObservationItem;
                        };
                        if (cx === undefined || cy === undefined || !payload) return <g />;
                        return (
                          <circle
                            key={payload.measurement_id}
                            cx={cx}
                            cy={cy}
                            r={6}
                            fill={payload.is_verified ? '#087F5B' : '#FFFFFF'}
                            stroke={payload.is_verified ? '#FFFFFF' : '#A66E0E'}
                            strokeWidth={2.5}
                            strokeDasharray={payload.is_verified ? undefined : '2 2'}
                          />
                        );
                      }}
                      activeDot={{ r: 7, fill: '#0B625B', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={<ShieldAlert className="h-6 w-6" />}
                title={t.trends.comparisonUnavailable}
                description={trend.next_step_guidance || t.trends.incompatibleUnitsTitle}
              />
            )}

            {/* Incompatible / Non-Numeric Observations kept strictly separate */}
            {trend.incompatible_observations.length > 0 && (
              <div className="rounded-2xl border border-saffron/45 bg-saffron-soft/65 p-4">
                <h4 className="flex items-center gap-2 text-sm font-bold text-ink-primary">
                  <Info className="h-4 w-4 text-saffron-dark" aria-hidden="true" />
                  {t.trends.incompatibleUnitsTitle}
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs text-ink-secondary">
                  {trend.incompatible_observations.map((obs) => (
                    <li key={obs.measurement_id} className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-ink-primary tabular-nums">
                        {obs.original_value_raw} {obs.original_unit || '(unit missing)'}
                      </span>
                      <span>•</span>
                      <span>
                        {obs.report_title} ({obs.effective_date_iso})
                      </span>
                      <Link
                        to={`/reports/${obs.report_id}`}
                        className="font-semibold text-emerald-brand hover:underline"
                      >
                        {t.trends.openReport}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Historical Observations Log */}
            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                {t.trends.observationsTableTitle}
              </h4>
              <div className="overflow-x-auto rounded-2xl border border-[#E3E6E1]">
                <table className="w-full text-xs">
                  <thead className="bg-ivory-paper text-ink-muted">
                    <tr className="border-b border-[#E3E6E1]">
                      <th className="px-3.5 py-3 text-start font-bold">Date</th>
                      <th className="px-3.5 py-3 text-start font-bold">Source Report</th>
                      <th className="px-3.5 py-3 text-start font-bold">Original Value</th>
                      <th className="px-3.5 py-3 text-start font-bold">Printed Ref Range</th>
                      <th className="px-3.5 py-3 text-start font-bold">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {trend.observations.map((obs) => (
                      <tr key={obs.measurement_id} className="border-b border-[#ECEFEA] last:border-0">
                        <td className="whitespace-nowrap px-3.5 py-3 tabular-nums">
                          <span className="font-medium text-ink-primary">
                            {obs.has_report_date
                              ? obs.report_date_iso || obs.report_date
                              : obs.effective_date_iso}
                          </span>
                          {!obs.has_report_date && (
                            <span className="ms-1.5 text-[10px] font-semibold text-saffron-dark">
                              (upload)
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-3">
                          <Link
                            to={`/reports/${obs.report_id}`}
                            className="inline-flex items-center gap-1 font-semibold text-emerald-brand hover:underline"
                          >
                            <span>{obs.report_title}</span>
                            <ExternalLink className="h-3 w-3 rtl:rotate-180" aria-hidden="true" />
                          </Link>
                        </td>
                        <td className="px-3.5 py-3 tabular-nums">
                          <span className="font-bold text-ink-primary">
                            {obs.original_value_raw} {obs.original_unit || ''}
                          </span>
                          {obs.conversion_applied && obs.normalized_value_num !== null && (
                            <span className="ms-2 inline-flex items-center rounded-md bg-mint-soft px-1.5 py-0.5 text-[10px] font-semibold text-teal-deep">
                              {t.trends.convertedBadge}: {obs.normalized_value_num}{' '}
                              {obs.normalized_unit}
                            </span>
                          )}
                        </td>
                        <td className="px-3.5 py-3 text-ink-secondary tabular-nums">
                          {obs.reference_range_raw || '—'}
                        </td>
                        <td className="px-3.5 py-3">
                          {obs.is_verified ? (
                            <Badge tone="sage">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span className="tabular-nums">
                                {t.trends.verifiedBadge} ({Math.round(obs.extraction_confidence * 100)}%)
                              </span>
                            </Badge>
                          ) : (
                            <Badge tone="saffron">
                              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                              <span className="tabular-nums">
                                {t.trends.unverifiedBadge} ({Math.round(obs.extraction_confidence * 100)}%)
                              </span>
                            </Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-[11px] text-ink-muted">{trend.disclaimer}</p>
          </div>
        ) : null}
      </Card>
    </div>
  );
};
