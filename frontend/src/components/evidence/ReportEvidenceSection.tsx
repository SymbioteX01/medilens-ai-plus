import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { apiRequest, ApiError } from '../../services/apiClient';
import type {
  EvidenceClaim,
  EvidenceSourceMetadata,
  ReportEvidenceResponse,
  SavedEvidenceItem,
} from '../../types/evidence';
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Skeleton } from '../ui/Primitives';
import { EvidenceDetailsModal } from './EvidenceDetailsModal';
import { EvidenceQualityBadge } from './EvidenceQualityBadge';

export const ReportEvidenceSection: React.FC<{
  reportId: string;
}> = ({ reportId }) => {
  const { t, language } = useLanguage();

  const [evidence, setEvidence] = useState<ReportEvidenceResponse | null>(null);
  const [savedItems, setSavedItems] = useState<SavedEvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingSourceId, setSavingSourceId] = useState<string | null>(null);
  const [inspectedSource, setInspectedSource] = useState<EvidenceSourceMetadata | null>(null);

  const loadEvidence = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [evData, savedList] = await Promise.all([
        apiRequest<ReportEvidenceResponse>(
          `/api/evidence/reports/${reportId}?language=${encodeURIComponent(language)}`,
        ),
        apiRequest<SavedEvidenceItem[]>('/api/evidence/saved').catch(() => [] as SavedEvidenceItem[]),
      ]);
      setEvidence(evData);
      setSavedItems(savedList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [language, reportId, t.common.errorGeneric]);

  useEffect(() => {
    void loadEvidence();
  }, [loadEvidence]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const updated = await apiRequest<ReportEvidenceResponse>(
        `/api/evidence/reports/${reportId}/refresh?language=${encodeURIComponent(language)}`,
        { method: 'POST' },
      );
      setEvidence(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setRefreshing(false);
    }
  };

  const sourcesById = useMemo(() => {
    const map = new Map<string, EvidenceSourceMetadata>();
    for (const src of evidence?.sources || []) {
      map.set(src.source_id, src);
    }
    return map;
  }, [evidence]);

  const savedBySourceId = useMemo(() => {
    const map = new Map<string, SavedEvidenceItem>();
    for (const item of savedItems) {
      map.set(item.source_id, item);
    }
    return map;
  }, [savedItems]);

  const handleToggleSave = async (
    source: EvidenceSourceMetadata,
    claim?: EvidenceClaim,
  ) => {
    const existing = savedBySourceId.get(source.source_id);
    setSavingSourceId(source.source_id);
    try {
      if (existing) {
        await apiRequest(`/api/evidence/saved/${existing.id}`, { method: 'DELETE' });
        setSavedItems((prev) => prev.filter((item) => item.id !== existing.id));
      } else {
        const created = await apiRequest<SavedEvidenceItem>('/api/evidence/saved', {
          method: 'POST',
          body: JSON.stringify({
            source_id: source.source_id,
            concept: source.concept,
            report_id: reportId,
            claim_text: claim?.claim_text || null,
            evidence_quality: claim?.quality_label || 'strong_supporting_evidence',
          }),
        });
        setSavedItems((prev) => [created, ...prev]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setSavingSourceId(null);
    }
  };

  if (loading) {
    return (
      <Card padding="md" className="space-y-4">
        <div role="status" aria-busy="true" aria-live="polite" className="space-y-3">
          <span className="sr-only">{t.common.loading}</span>
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      </Card>
    );
  }

  if (error && !evidence) {
    return <ErrorState message={error} onRetry={loadEvidence} retryLabel={t.common.retry} />;
  }

  if (!evidence) return null;

  const claimsForInspected = inspectedSource
    ? evidence.claims.filter((c) => c.supporting_source_ids.includes(inspectedSource.source_id))
    : [];

  return (
    <div className="space-y-5">
      <Card padding="md">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <BookOpen className="h-5 w-5 text-emerald-brand" aria-hidden="true" />
              <h2 className="text-lg font-extrabold text-ink-primary">
                {t.evidence.reportEvidenceTitle}
              </h2>
              <EvidenceQualityBadge quality={evidence.overall_quality} />
            </div>
            <p className="text-sm text-ink-secondary">{evidence.overall_rationale}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={refreshing}
              icon={<RefreshCw className="h-4 w-4" />}
              onClick={handleRefresh}
            >
              {t.evidence.refreshEvidence}
            </Button>
            <Link to="/evidence">
              <Button
                type="button"
                variant="soft"
                size="sm"
                icon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />}
              >
                {t.evidence.navTitle}
              </Button>
            </Link>
          </div>
        </div>

        {error && (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        )}

        {evidence.fallback_used && (
          <Alert tone="info" className="mt-4">
            {t.evidence.fallbackNotice}
          </Alert>
        )}

        {evidence.uncertain_findings.length > 0 && (
          <Alert tone="warning" title={t.evidence.uncertaintyLabel} className="mt-4">
            <ul className="list-disc space-y-1 ps-4 text-xs">
              {evidence.uncertain_findings.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </Alert>
        )}
      </Card>

      {evidence.claims.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-7 w-7" />}
          title={t.evidence.noResultsTitle}
          description={t.evidence.noResultsDesc}
          action={
            <Link to="/evidence">
              <Button variant="outline">{t.evidence.navTitle}</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {evidence.claims.map((claim) => {
            const linkedSources = claim.supporting_source_ids
              .map((sid) => sourcesById.get(sid))
              .filter((s): s is EvidenceSourceMetadata => Boolean(s));

            return (
              <Card key={claim.claim_id} padding="sm" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <EvidenceQualityBadge quality={claim.quality_label} />
                  <Badge tone="neutral">{claim.support_type.replace(/_/g, ' ')}</Badge>
                </div>

                {/* A. Original Documented Measurement / Section */}
                {claim.preserved_measurements.length > 0 && (
                  <div className="rounded-xl border border-[#DCE5E0] bg-mint-soft/40 p-3 text-xs">
                    <p className="font-bold uppercase tracking-wide text-teal-deep">
                      {t.evidence.originalFindingLabel}
                    </p>
                    <p className="mt-1 font-semibold text-ink-primary tabular-nums">
                      {claim.preserved_measurements.join(' • ')}
                    </p>
                    {claim.preserved_reference_ranges && claim.preserved_reference_ranges.length > 0 && (
                      <p className="mt-0.5 text-ink-secondary tabular-nums">
                        {t.report.referenceRange}: {claim.preserved_reference_ranges.join(' • ')}
                      </p>
                    )}
                  </div>
                )}

                {/* B. AI Explanation Claim */}
                <div className="rounded-xl border border-[#E3E6E1] bg-ivory-paper p-3 text-sm">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    {t.evidence.aiClaimLabel}
                  </p>
                  <p className="mt-1 text-ink-primary leading-relaxed">{claim.claim_text}</p>
                </div>

                {/* C. Supporting External Institutional Sources */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                    {t.evidence.supportingSourcesLabel}
                  </p>
                  {linkedSources.length === 0 ? (
                    <p className="text-xs italic text-ink-muted">{t.evidence.noResultsTitle}</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {linkedSources.map((src) => {
                        const saved = savedBySourceId.has(src.source_id);
                        return (
                          <div
                            key={src.source_id}
                            className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[#CFD6CF] bg-white px-3 py-1.5 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => setInspectedSource(src)}
                              className="font-bold text-teal-deep hover:underline"
                            >
                              {src.title}
                            </button>
                            <span className="text-ink-muted">({src.organization})</span>
                            <button
                              type="button"
                              disabled={savingSourceId === src.source_id}
                              onClick={() => handleToggleSave(src, claim)}
                              aria-label={saved ? t.evidence.removeSaved : t.evidence.saveReference}
                              className="rounded-md p-1 text-emerald-brand hover:bg-mint-soft/70"
                            >
                              {saved ? (
                                <BookmarkCheck className="h-3.5 w-3.5" />
                              ) : (
                                <Bookmark className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={t.evidence.openOriginalSource}
                              className="rounded-md p-1 text-ink-muted hover:text-teal-deep"
                            >
                              <ExternalLink className="h-3.5 w-3.5 rtl:rotate-180" />
                            </a>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* D. Uncertainty / Quality Rationale */}
                <div className="rounded-xl border border-[#E3E6E1] bg-white px-3 py-2 text-xs text-ink-secondary">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-saffron-dark"
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <p className="font-semibold text-ink-primary">{t.evidence.uncertaintyLabel}</p>
                      <p>{claim.quality_rationale}</p>
                      {claim.uncertainty_flags.length > 0 && (
                        <p className="text-saffron-dark font-medium">
                          {claim.uncertainty_flags.join(' • ')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <EvidenceDetailsModal
        open={Boolean(inspectedSource)}
        onClose={() => setInspectedSource(null)}
        source={inspectedSource}
        associatedClaims={claimsForInspected}
        isSaved={inspectedSource ? savedBySourceId.has(inspectedSource.source_id) : false}
        saving={inspectedSource ? savingSourceId === inspectedSource.source_id : false}
        onToggleSave={(src) => handleToggleSave(src)}
      />
    </div>
  );
};
