import React from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Building2,
  Calendar,
  ExternalLink,
  Globe,
  ShieldAlert,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { EvidenceClaim, EvidenceSourceMetadata } from '../../types/evidence';
import { Alert, Badge, Button, Modal } from '../ui/Primitives';
import { EvidenceQualityBadge } from './EvidenceQualityBadge';
import { formatAuthorityTierLabel } from './EvidenceSourceCard';

export const EvidenceDetailsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  source: EvidenceSourceMetadata | null;
  associatedClaims?: EvidenceClaim[];
  isSaved?: boolean;
  saving?: boolean;
  onToggleSave?: (source: EvidenceSourceMetadata) => void;
}> = ({
  open,
  onClose,
  source,
  associatedClaims = [],
  isSaved = false,
  saving = false,
  onToggleSave,
}) => {
  const { t, language } = useLanguage();

  if (!source) return null;

  const quality = source.is_fallback
    ? 'limited_supporting_evidence'
    : 'strong_supporting_evidence';

  const hasConflict = associatedClaims.some((c) => c.quality_label === 'conflicting_information');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={source.title}
      subtitle={`${source.organization} • ${formatAuthorityTierLabel(source.authority_tier, t)}`}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <EvidenceQualityBadge quality={quality} />
          <Badge tone="neutral">
            <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{source.organization}</span>
          </Badge>
          {language !== 'en' && (source.source_language || 'en').toLowerCase() === 'en' && (
            <Badge tone="teal">
              <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{t.evidence.englishSourceNotice}</span>
            </Badge>
          )}
        </div>

        <p className="text-sm leading-relaxed text-ink-primary">{source.summary}</p>

        {(source.what_it_is || source.body_role || source.why_measured) && (
          <div className="grid gap-3 rounded-2xl border border-[#E3E6E1] bg-white p-4 text-sm">
            {source.what_it_is && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  {t.report.q1Meaning}
                </p>
                <p className="mt-0.5 text-ink-secondary leading-relaxed">{source.what_it_is}</p>
              </div>
            )}
            {source.body_role && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  {t.report.q2BodyRole}
                </p>
                <p className="mt-0.5 text-ink-secondary leading-relaxed">{source.body_role}</p>
              </div>
            )}
            {source.why_measured && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                  {t.report.q3WhyMeasured}
                </p>
                <p className="mt-0.5 text-ink-secondary leading-relaxed">{source.why_measured}</p>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-4 text-xs text-ink-muted">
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
              {t.evidence.retrievedDate}: {new Date(source.retrieved_at).toLocaleString()}
            </span>
          )}
        </div>

        {hasConflict && (
          <Alert tone="warning" title={t.evidence.qualityConflicting}>
            {associatedClaims.find((c) => c.quality_label === 'conflicting_information')?.quality_rationale}
          </Alert>
        )}

        {associatedClaims.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wide text-ink-muted">
              {t.evidence.claimsHeading}
            </p>
            <ul className="space-y-2">
              {associatedClaims.map((cl) => (
                <li
                  key={cl.claim_id}
                  className="rounded-xl border border-[#E3E6E1] bg-white p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <EvidenceQualityBadge quality={cl.quality_label} />
                  </div>
                  <p className="font-semibold text-ink-primary">{cl.claim_text}</p>
                  <p className="text-ink-muted">{cl.quality_rationale}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(source.limitations || source.interpretation_caution) && (
          <div className="rounded-2xl border border-saffron/40 bg-saffron-soft/60 p-4 text-xs leading-relaxed text-ink-primary">
            <div className="mb-1 flex items-center gap-1.5 font-bold text-saffron-dark">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.evidence.limitationsTitle}</span>
            </div>
            <p>{source.limitations || source.interpretation_caution}</p>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl border border-mint-border bg-mint-soft/50 p-3 text-xs text-ink-secondary">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-teal-deep" aria-hidden="true" />
          <span>{t.brand.disclaimerBanner}</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E6E1] pt-4">
          {onToggleSave && (
            <Button
              type="button"
              variant={isSaved ? 'primary' : 'outline'}
              size="sm"
              loading={saving}
              icon={isSaved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
              onClick={() => onToggleSave(source)}
            >
              {isSaved ? t.evidence.savedReference : t.evidence.saveReference}
            </Button>
          )}
          <a
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-brand px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-emerald-hover"
          >
            <span>{t.evidence.openOriginalSource}</span>
            <ExternalLink className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </a>
        </div>
      </div>
    </Modal>
  );
};
