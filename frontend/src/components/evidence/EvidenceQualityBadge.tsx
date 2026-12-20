import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudOff,
  HelpCircle,
  Info,
  Scale,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { EvidenceQualityLabel } from '../../types/evidence';
import { Badge } from '../ui/Primitives';

export const EvidenceQualityBadge: React.FC<{
  quality: EvidenceQualityLabel;
  className?: string;
}> = ({ quality, className = '' }) => {
  const { t } = useLanguage();

  switch (quality) {
    case 'strong_supporting_evidence':
      return (
        <Badge tone="sage" className={className}>
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.evidence.qualityStrong}</span>
        </Badge>
      );
    case 'limited_supporting_evidence':
      return (
        <Badge tone="teal" className={className}>
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.evidence.qualityLimited}</span>
        </Badge>
      );
    case 'conflicting_information':
      return (
        <Badge tone="terracotta" className={className}>
          <Scale className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.evidence.qualityConflicting}</span>
        </Badge>
      );
    case 'unverified':
      return (
        <Badge tone="saffron" className={className}>
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.evidence.qualityUnverified}</span>
        </Badge>
      );
    case 'source_unavailable':
      return (
        <Badge tone="neutral" className={className}>
          <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.evidence.qualityUnavailable}</span>
        </Badge>
      );
    case 'insufficient_evidence':
    default:
      return (
        <Badge tone="saffron" className={className}>
          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t.evidence.qualityInsufficient}</span>
        </Badge>
      );
  }
};
