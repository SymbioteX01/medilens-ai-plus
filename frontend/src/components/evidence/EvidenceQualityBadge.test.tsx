import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LanguageProvider } from '../../context/LanguageContext';
import type { EvidenceQualityLabel } from '../../types/evidence';
import { EvidenceQualityBadge } from './EvidenceQualityBadge';

describe('EvidenceQualityBadge', () => {
  it('renders all six evidence classification labels accurately in English', () => {
    const cases: Array<[EvidenceQualityLabel, string]> = [
      ['strong_supporting_evidence', 'Strong Evidence'],
      ['limited_supporting_evidence', 'Limited Evidence'],
      ['insufficient_evidence', 'Insufficient Evidence'],
      ['conflicting_information', 'Conflicting Info'],
      ['unverified', 'Unverified OCR'],
      ['source_unavailable', 'Source Unavailable'],
    ];

    render(
      <LanguageProvider>
        <div>
          {cases.map(([label]) => (
            <EvidenceQualityBadge key={label} quality={label} />
          ))}
        </div>
      </LanguageProvider>,
    );

    for (const [, expectedText] of cases) {
      expect(screen.getByText(expectedText)).toBeInTheDocument();
    }
  });
});
