import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../../context/AuthContext';
import { LanguageProvider } from '../../context/LanguageContext';
import { ReportEvidenceSection } from './ReportEvidenceSection';

describe('ReportEvidenceSection integration', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    localStorage.setItem('medilens_access_token', 'tok');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('separates original report values, AI claims, sources, uncertainty, and supports refresh', async () => {
    let refreshed = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
          ? input.toString()
          : input.url;
      const method = (init?.method || 'GET').toUpperCase();

      if (url.endsWith('/api/profile/me')) {
        return new Response(
          JSON.stringify({
            id: 'u-1',
            email: 'demo@example.com',
            full_name: 'Asha Patil',
            preferred_language: 'en',
            onboarding_completed: true,
            created_at: '2026-12-01T00:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/evidence/reports/rep-1/refresh') && method === 'POST') {
        refreshed = true;
        return new Response(
          JSON.stringify({
            report_id: 'rep-1',
            report_title: 'Synthetic CBC',
            language: 'en',
            overall_quality: 'strong_supporting_evidence',
            overall_rationale: 'Refreshed from MedlinePlus and PubMed.',
            claims: [
              {
                claim_id: 'rep-1-meas-1',
                claim_text: 'Hemoglobin carries oxygen in red blood cells.',
                claim_category: 'measurement_explanation',
                support_type: 'directly_supported',
                quality_label: 'strong_supporting_evidence',
                quality_rationale: 'Directly supported by Hemoglobin Test.',
                supporting_source_ids: ['medlineplus-hb'],
                related_concepts: ['hemoglobin'],
                uncertainty_flags: [],
                preserved_measurements: ['Hemoglobin: 10.5 g/dL'],
                preserved_reference_ranges: ['12.0 - 15.5'],
                language: 'en',
                is_directly_supported: true,
              },
            ],
            sources: [
              {
                source_id: 'medlineplus-hb',
                title: 'Hemoglobin Test',
                organization: 'MedlinePlus (NIH)',
                authority_tier: 'government_nih_nlm',
                url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/',
                concept: 'hemoglobin',
                canonical_terms: ['hemoglobin'],
                summary: 'Official NIH reference.',
                availability_status: 'available',
                is_fallback: false,
              },
            ],
            uncertain_findings: [],
            fallback_used: false,
            disclaimer: 'Educational use only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/evidence/reports/rep-1')) {
        return new Response(
          JSON.stringify({
            report_id: 'rep-1',
            report_title: 'Synthetic CBC',
            language: 'en',
            overall_quality: 'limited_supporting_evidence',
            overall_rationale: 'Evaluated 2 claims; 1 reading needs visual verification.',
            claims: [
              {
                claim_id: 'rep-1-meas-1',
                claim_text: 'Hemoglobin carries oxygen in red blood cells.',
                claim_category: 'measurement_explanation',
                support_type: 'directly_supported',
                quality_label: 'strong_supporting_evidence',
                quality_rationale: 'Directly supported by Hemoglobin Test.',
                supporting_source_ids: ['medlineplus-hb'],
                related_concepts: ['hemoglobin'],
                uncertainty_flags: [],
                preserved_measurements: ['Hemoglobin: 10.5 g/dL'],
                preserved_reference_ranges: ['12.0 - 15.5'],
                language: 'en',
                is_directly_supported: true,
              },
              {
                claim_id: 'rep-1-meas-2',
                claim_text: 'Reported Platelet Count is 150000 /cumm.',
                claim_category: 'documented_measurement',
                support_type: 'unverified_or_uncertain',
                quality_label: 'unverified',
                quality_rationale: 'Uncertain OCR reading awaiting verification.',
                supporting_source_ids: [],
                related_concepts: ['platelet_count'],
                uncertainty_flags: ['Platelet Count requires visual verification against original report.'],
                preserved_measurements: ['Platelet Count: 150000 /cumm'],
                preserved_reference_ranges: ['Not clearly printed'],
                language: 'en',
                is_directly_supported: false,
              },
            ],
            sources: [
              {
                source_id: 'medlineplus-hb',
                title: 'Hemoglobin Test',
                organization: 'MedlinePlus (NIH)',
                authority_tier: 'government_nih_nlm',
                url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/',
                concept: 'hemoglobin',
                canonical_terms: ['hemoglobin'],
                summary: 'Official NIH reference.',
                availability_status: 'available',
                is_fallback: false,
              },
            ],
            uncertain_findings: ['Platelet Count requires visual verification against original report.'],
            fallback_used: false,
            disclaimer: 'Educational use only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/evidence/saved') && method === 'GET') {
        return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(
      <MemoryRouter>
        <LanguageProvider>
          <AuthProvider>
            <ReportEvidenceSection reportId="rep-1" />
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Hemoglobin: 10.5 g/dL')).toBeInTheDocument();
    expect(screen.getByText('Hemoglobin carries oxygen in red blood cells.')).toBeInTheDocument();
    expect(screen.getByText('Strong Evidence')).toBeInTheDocument();
    expect(screen.getByText('Unverified OCR')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh External Sources' }));
    await waitFor(() => expect(refreshed).toBe(true));
    expect(await screen.findByText('Refreshed from MedlinePlus and PubMed.')).toBeInTheDocument();
  });
});
