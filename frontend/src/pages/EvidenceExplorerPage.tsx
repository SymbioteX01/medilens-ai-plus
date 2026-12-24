import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Info,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError } from '../services/apiClient';
import type {
  EvidenceExploreResponse,
  EvidenceQualityLabel,
  EvidenceQualityRuleInfo,
  EvidenceSourceMetadata,
  SavedEvidenceItem,
  SourceAuthorityTier,
} from '../types/evidence';
import { AppShell } from '../components/layout/AppShell';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  SegmentedTabs,
  Select,
  Skeleton,
} from '../components/ui/Primitives';
import { EvidenceDetailsModal } from '../components/evidence/EvidenceDetailsModal';
import { EvidenceQualityBadge } from '../components/evidence/EvidenceQualityBadge';
import { EvidenceSourceCard } from '../components/evidence/EvidenceSourceCard';

type ExplorerTab = 'library' | 'saved';

const QUICK_TOPICS = [
  'Hemoglobin',
  'HbA1c',
  'Cholesterol',
  'TSH',
  'Creatinine',
  'Gastritis',
];

export const EvidenceExplorerPage: React.FC = () => {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [tab, setTab] = useState<ExplorerTab>('library');
  const [query, setQuery] = useState(initialQuery);
  const [authorityFilter, setAuthorityFilter] = useState<string>('all');
  const [qualityFilter, setQualityFilter] = useState<string>('all');
  const [showLegend, setShowLegend] = useState(false);

  const [sources, setSources] = useState<EvidenceSourceMetadata[]>([]);
  const [rules, setRules] = useState<EvidenceQualityRuleInfo[]>([]);
  const [savedItems, setSavedItems] = useState<SavedEvidenceItem[]>([]);
  const [fallbackActive, setFallbackActive] = useState(false);
  const [availabilityNote, setAvailabilityNote] = useState<string | null>(null);
  const [disclaimer, setDisclaimer] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<EvidenceSourceMetadata | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const endpoint = initialQuery.trim()
        ? `/api/evidence/search?q=${encodeURIComponent(initialQuery.trim())}&include_external=true`
        : '/api/evidence/sources';

      const [exploreRes, savedRes] = await Promise.all([
        apiRequest<EvidenceExploreResponse>(endpoint),
        apiRequest<SavedEvidenceItem[]>('/api/evidence/saved'),
      ]);
      setSources(exploreRes.sources);
      setRules(exploreRes.quality_rules);
      setFallbackActive(exploreRes.fallback_active);
      setAvailabilityNote(exploreRes.availability_note || null);
      setDisclaimer(exploreRes.disclaimer);
      setSavedItems(savedRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [initialQuery, t.common.errorGeneric]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const executeSearch = async (term: string) => {
    const clean = term.trim();
    setSearching(true);
    setError(null);
    try {
      const endpoint = clean
        ? `/api/evidence/search?q=${encodeURIComponent(clean)}&include_external=true`
        : '/api/evidence/sources';
      const exploreRes = await apiRequest<EvidenceExploreResponse>(endpoint);
      setSources(exploreRes.sources);
      setRules(exploreRes.quality_rules);
      setFallbackActive(exploreRes.fallback_active);
      setAvailabilityNote(exploreRes.availability_note || null);
      setDisclaimer(exploreRes.disclaimer);
      if (clean) setSearchParams({ q: clean });
      else setSearchParams({});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setSearching(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSearch(query);
  };

  const savedMap = useMemo(() => {
    const map = new Map<string, SavedEvidenceItem>();
    for (const item of savedItems) {
      map.set(item.source_id, item);
    }
    return map;
  }, [savedItems]);

  const handleToggleSave = async (src: EvidenceSourceMetadata) => {
    const existing = savedMap.get(src.source_id);
    setSavingId(src.source_id);
    try {
      if (existing) {
        await apiRequest(`/api/evidence/saved/${existing.id}`, { method: 'DELETE' });
        setSavedItems((prev) => prev.filter((item) => item.id !== existing.id));
      } else {
        const created = await apiRequest<SavedEvidenceItem>('/api/evidence/saved', {
          method: 'POST',
          body: JSON.stringify({
            source_id: src.source_id,
            concept: src.concept,
            evidence_quality: src.is_fallback
              ? 'limited_supporting_evidence'
              : 'strong_supporting_evidence',
          }),
        });
        setSavedItems((prev) => [created, ...prev]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setSavingId(null);
    }
  };

  const handleRemoveSaved = async (savedId: string, sourceId: string) => {
    setSavingId(sourceId);
    try {
      await apiRequest(`/api/evidence/saved/${savedId}`, { method: 'DELETE' });
      setSavedItems((prev) => prev.filter((item) => item.id !== savedId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setSavingId(null);
    }
  };

  const getSourceQuality = (src: EvidenceSourceMetadata): EvidenceQualityLabel => {
    if (src.availability_status === 'unavailable') return 'source_unavailable';
    return src.is_fallback ? 'limited_supporting_evidence' : 'strong_supporting_evidence';
  };

  const filteredSources = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sources.filter((src) => {
      if (
        authorityFilter !== 'all' &&
        src.authority_tier !== (authorityFilter as SourceAuthorityTier)
      ) {
        return false;
      }
      if (qualityFilter !== 'all' && getSourceQuality(src) !== qualityFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = `${src.title} ${src.organization} ${src.concept} ${src.canonical_terms.join(' ')} ${src.summary}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [authorityFilter, qualityFilter, query, sources]);

  const filteredSaved = useMemo(() => {
    const q = query.trim().toLowerCase();
    return savedItems.filter((item) => {
      if (qualityFilter !== 'all' && item.evidence_quality !== qualityFilter) {
        return false;
      }
      if (
        authorityFilter !== 'all' &&
        item.source &&
        item.source.authority_tier !== (authorityFilter as SourceAuthorityTier)
      ) {
        return false;
      }
      if (!q) return true;
      const srcText = item.source
        ? `${item.source.title} ${item.source.organization} ${item.source.summary}`
        : '';
      return `${item.concept} ${item.claim_text || ''} ${srcText}`.toLowerCase().includes(q);
    });
  }, [authorityFilter, qualityFilter, query, savedItems]);

  const clearAllFilters = () => {
    setQuery('');
    setAuthorityFilter('all');
    setQualityFilter('all');
    void executeSearch('');
  };

  return (
    <AppShell headerTitle={t.evidence.pageTitle} headerSubtitle={t.evidence.navTitle}>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-mint-border bg-mint-soft/75 px-3 py-1 text-xs font-bold text-teal-deep">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.evidence.navTitle}</span>
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink-primary sm:text-3xl">
              {t.evidence.pageTitle}
            </h1>
            <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
              {t.evidence.pageSubtitle}
            </p>
          </div>

          <SegmentedTabs
            ariaLabel={t.evidence.pageTitle}
            activeId={tab}
            onChange={setTab}
            items={[
              {
                id: 'library',
                label: t.evidence.allSourcesTab,
                badge: sources.length,
                icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
              },
              {
                id: 'saved',
                label: t.evidence.savedSourcesTab,
                badge: savedItems.length,
                icon: <Bookmark className="h-4 w-4" aria-hidden="true" />,
              },
            ]}
          />
        </div>

        {/* Search & Institutional Filters */}
        <Card padding="sm" className="space-y-4">
          <form onSubmit={handleSubmit} className="grid gap-3 md:grid-cols-[1fr_auto_auto_auto]">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <Input
                aria-label={t.evidence.searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.evidence.searchPlaceholder}
                className={query ? 'pe-10 ps-10' : 'ps-10'}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    void executeSearch('');
                  }}
                  aria-label={t.common.close}
                  className="absolute end-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:bg-ivory-soft"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <Select
              aria-label={t.evidence.allAuthorities}
              value={authorityFilter}
              onChange={(e) => setAuthorityFilter(e.target.value)}
            >
              <option value="all">{t.evidence.allAuthorities}</option>
              <option value="government_nih_nlm">{t.evidence.tierGovernment}</option>
              <option value="peer_reviewed_reference">{t.evidence.tierPeerReviewed}</option>
              <option value="national_clinical_guideline">{t.evidence.tierGuidelines}</option>
            </Select>

            <Select
              aria-label={t.evidence.qualityLegendTitle}
              value={qualityFilter}
              onChange={(e) => setQualityFilter(e.target.value)}
            >
              <option value="all">{t.evidence.qualityLegendTitle}</option>
              <option value="strong_supporting_evidence">{t.evidence.qualityStrong}</option>
              <option value="limited_supporting_evidence">{t.evidence.qualityLimited}</option>
              <option value="insufficient_evidence">{t.evidence.qualityInsufficient}</option>
              <option value="conflicting_information">{t.evidence.qualityConflicting}</option>
              <option value="unverified">{t.evidence.qualityUnverified}</option>
              <option value="source_unavailable">{t.evidence.qualityUnavailable}</option>
            </Select>

            <Button type="submit" loading={searching} icon={<Search className="h-4 w-4" />}>
              {t.evidence.searchBtn}
            </Button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => {
                    setQuery(topic);
                    void executeSearch(topic);
                  }}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    query.toLowerCase() === topic.toLowerCase()
                      ? 'border-emerald-brand bg-mint-soft text-teal-deep'
                      : 'border-[#CFD6CF] bg-white text-ink-secondary hover:border-emerald-brand/50'
                  }`}
                >
                  {topic}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowLegend((prev) => !prev)}
              aria-expanded={showLegend}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-deep hover:underline"
            >
              <Info className="h-4 w-4" aria-hidden="true" />
              <span>{t.evidence.qualityLegendTitle}</span>
              {showLegend ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {showLegend && rules.length > 0 && (
            <div className="grid gap-3 border-t border-[#E3E6E1] pt-4 sm:grid-cols-2 lg:grid-cols-3">
              {rules.map((rule) => (
                <div
                  key={rule.label}
                  className="rounded-xl border border-[#E3E6E1] bg-ivory-paper p-3 text-xs space-y-1.5"
                >
                  <EvidenceQualityBadge quality={rule.label} />
                  <p className="font-bold text-ink-primary">{rule.display_name}</p>
                  <p className="text-ink-secondary leading-relaxed">{rule.assignment_criteria}</p>
                </div>
              ))}
            </div>
          )}
        </Card>

        {fallbackActive && (
          <Alert tone="info">
            {availabilityNote || t.evidence.fallbackNotice}
          </Alert>
        )}

        {error && (
          <ErrorState message={error} onRetry={loadInitial} retryLabel={t.common.retry} />
        )}

        {loading || searching ? (
          <div className="grid gap-4 md:grid-cols-2" role="status" aria-busy="true" aria-live="polite">
            <span className="sr-only">{t.common.loading}</span>
            {[0, 1, 2, 3].map((idx) => (
              <Card key={idx} padding="sm" className="space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-16 w-full" />
              </Card>
            ))}
          </div>
        ) : tab === 'saved' ? (
          filteredSaved.length === 0 ? (
            <EmptyState
              icon={<Bookmark className="h-7 w-7" />}
              title={savedItems.length === 0 ? t.evidence.noSavedTitle : t.evidence.noResultsTitle}
              description={savedItems.length === 0 ? t.evidence.noSavedDesc : t.evidence.noResultsDesc}
              action={
                savedItems.length === 0 ? (
                  <Button variant="outline" onClick={() => setTab('library')}>
                    {`${t.evidence.allSourcesTab} (${sources.length})`}
                  </Button>
                ) : (
                  <Button variant="outline" onClick={clearAllFilters}>
                    {t.evidence.clearFilters}
                  </Button>
                )
              }
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {filteredSaved.map((item) => {
                const src: EvidenceSourceMetadata = item.source || {
                  source_id: item.source_id,
                  title: item.concept,
                  organization: 'NIH / MedlinePlus',
                  authority_tier: 'government_nih_nlm',
                  url: 'https://medlineplus.gov/lab-tests/',
                  concept: item.concept,
                  canonical_terms: [item.concept],
                  summary: item.claim_text || item.concept,
                  availability_status: 'cached_fallback',
                  is_fallback: true,
                };
                return (
                  <EvidenceSourceCard
                    key={item.id}
                    source={src}
                    quality={item.evidence_quality}
                    isSaved
                    saving={savingId === src.source_id}
                    onInspect={setSelectedSource}
                    onRemoveSaved={() => handleRemoveSaved(item.id, src.source_id)}
                  />
                );
              })}
            </div>
          )
        ) : filteredSources.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-7 w-7" />}
            title={t.evidence.noResultsTitle}
            description={t.evidence.noResultsDesc}
            action={
              <Button variant="outline" onClick={clearAllFilters}>
                {t.evidence.clearFilters}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredSources.map((src) => (
              <EvidenceSourceCard
                key={src.source_id}
                source={src}
                quality={getSourceQuality(src)}
                isSaved={savedMap.has(src.source_id)}
                saving={savingId === src.source_id}
                onInspect={setSelectedSource}
                onToggleSave={handleToggleSave}
              />
            ))}
          </div>
        )}

        {disclaimer && (
          <Alert tone="info">{disclaimer}</Alert>
        )}
      </div>

      <EvidenceDetailsModal
        open={Boolean(selectedSource)}
        onClose={() => setSelectedSource(null)}
        source={selectedSource}
        isSaved={selectedSource ? savedMap.has(selectedSource.source_id) : false}
        saving={selectedSource ? savingId === selectedSource.source_id : false}
        onToggleSave={handleToggleSave}
      />
    </AppShell>
  );
};
