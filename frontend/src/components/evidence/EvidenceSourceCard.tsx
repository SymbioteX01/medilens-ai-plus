import React from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Building2,
  Calendar,
  ExternalLink,
  Eye,
  Globe,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { EvidenceQualityLabel, EvidenceSourceMetadata } from '../../types/evidence';
import { Badge, Button, Card } from '../ui/Primitives';
import { EvidenceQualityBadge } from './EvidenceQualityBadge';

export function formatAuthorityTierLabel(
  tier: EvidenceSourceMetadata['authority_tier'],
  t: ReturnType<typeof useLanguage>['t'],
): string {
  switch (tier) {
    case 'government_nih_nlm':
      return t.evidence.tierGovernment;
    case 'peer_reviewed_reference':
      return t.evidence.tierPeerReviewed;
    case 'national_clinical_guideline':
      return t.evidence.tierGuidelines;
    default:
      return t.evidence.allAuthorities;
  }
}

export const EvidenceSourceCard: React.FC<{
  source: EvidenceSourceMetadata;
  quality?: EvidenceQualityLabel;
  isSaved?: boolean;
  saving?: boolean;
  onInspect: (source: EvidenceSourceMetadata) => void;
  onToggleSave?: (source: EvidenceSourceMetadata) => void;
  onRemoveSaved?: () => void;
}> = ({
  source,
  quality,
  isSaved = false,
  saving = false,
  onInspect,
  onToggleSave,
  onRemoveSaved,
}) => {
  const { t, language } = useLanguage();
  const effectiveQuality: EvidenceQualityLabel =
    quality || (source.is_fallback ? 'limited_supporting_evidence' : 'strong_supporting_evidence');

  const showEnglishSourceBadge =
    language !== 'en' && (source.source_language || 'en').toLowerCase() === 'en';

  return (
    <Card padding="sm" interactive className="flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">
              <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{source.organization}</span>
            </Badge>
            <Badge tone="teal">{formatAuthorityTierLabel(source.authority_tier, t)}</Badge>
          </div>
          <EvidenceQualityBadge quality={effectiveQuality} />
        </div>

        <div>
          <h3 className="text-base font-extrabold text-ink-primary leading-snug">
            {source.title}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary line-clamp-3">
            {source.summary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {source.publication_date
                ? `${t.evidence.publishedDate}: ${source.publication_date}`
                : source.last_reviewed_date
                ? `${t.evidence.reviewedDate}: ${source.last_reviewed_date}`
                : t.evidence.dateNotPublished}
            </span>
          </span>
          {source.retrieved_at && (
            <span className="tabular-nums">
              {t.evidence.retrievedDate}: {new Date(source.retrieved_at).toLocaleDateString()}
            </span>
          )}
          {showEnglishSourceBadge && (
            <span className="inline-flex items-center gap-1 font-medium text-teal-deep">
              <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{t.evidence.englishSourceNotice}</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E6E1] pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="soft"
            size="sm"
            icon={<Eye className="h-3.5 w-3.5" />}
            onClick={() => onInspect(source)}
          >
            {t.evidence.inspectDetails}
          </Button>
          {onRemoveSaved ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={saving}
              icon={<Trash2 className="h-3.5 w-3.5 text-terracotta" />}
              onClick={onRemoveSaved}
            >
              {t.evidence.removeSaved}
            </Button>
          ) : (
            onToggleSave && (
              <Button
                type="button"
                variant={isSaved ? 'primary' : 'outline'}
                size="sm"
                loading={saving}
                icon={
                  isSaved ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )
                }
                onClick={() => onToggleSave(source)}
              >
                {isSaved ? t.evidence.savedReference : t.evidence.saveReference}
              </Button>
            )
          )}
        </div>

        <a
          href={source.url}
          target="_blank"
          rel="noopener noreferrer"
          title={`${t.evidence.openOriginalSource}: ${source.title}`}
          className="inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-bold text-teal-deep transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-brand focus-visible:ring-offset-1"
        >
          <span>{t.evidence.openOriginalSource}</span>
          <ExternalLink className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
        </a>
      </div>
    </Card>
  );
};
