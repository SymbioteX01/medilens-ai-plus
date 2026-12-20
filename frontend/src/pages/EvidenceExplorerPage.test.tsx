import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { LanguageProvider } from '../context/LanguageContext';
import { EvidenceExplorerPage } from './EvidenceExplorerPage';

const MOCK_RULES = [
  {
    label: 'strong_supporting_evidence',
    display_name: 'Strong Supporting Evidence',
    summary: 'Directly backed by an institutional monograph.',
    assignment_criteria: 'Concept-specific NIH/MedlinePlus source without conflicts.',
    recommended_user_action: 'Discuss with your physician.',
  },
];

const MOCK_SOURCES = [
  {
    source_id: 'medlineplus-hb',
    title: 'Hemoglobin Test',
    organization: 'MedlinePlus (NIH)',
    authority_tier: 'government_nih_nlm',
    url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/',
    concept: 'hemoglobin',
    canonical_terms: ['hemoglobin'],
    summary: 'Measures iron-containing protein in red blood cells.',
    what_it_is: 'An iron-containing protein inside red blood cells.',
    body_role: 'Carries oxygen throughout the body.',
    why_measured: 'Evaluates anemia or elevated red cell levels.',
    interpretation_caution: 'Ranges vary by age and sex.',
    publication_date: null,
    last_reviewed_date: null,
    retrieved_at: null,
    source_language: 'en',
    availability_status: 'available',
    is_fallback: false,
    limitations: 'Ranges vary by age and sex.',
  },
  {
    source_id: 'pubmed-38900112',
    title: 'HbA1c Clinical Review',
    organization: 'PubMed / Diabetes Care',
    authority_tier: 'peer_reviewed_reference',
    url: 'https://pubmed.ncbi.nlm.nih.gov/38900112/',
    concept: 'hba1c',
    canonical_terms: ['hba1c'],
    summary: 'Peer-reviewed review of HbA1c monitoring.',
    publication_date: '2025 Jan',
    last_reviewed_date: null,
    retrieved_at: '2026-12-20T12:00:00Z',
    source_language: 'en',
    availability_status: 'available',
    is_fallback: false,
    limitations: 'Research literature summary.',
  },
];

describe('EvidenceExplorerPage interactions, filtering, saving, error & RTL states', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    localStorage.setItem('medilens_access_token', 'test_token');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockBackend({
    failInitial = false,
  }: { failInitial?: boolean } = {}) {
    let savedList: Array<Record<string, unknown>> = [];
    let failedOnce = failInitial;

    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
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
            full_name: 'Rohan Kulkarni',
            preferred_language: localStorage.getItem('medilens_preferred_language') || 'en',
            onboarding_completed: true,
            created_at: '2026-12-01T00:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/evidence/sources')) {
        if (failedOnce) {
          failedOnce = false;
          return new Response(JSON.stringify({ detail: 'Temporary evidence service error' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            query: null,
            total_sources: MOCK_SOURCES.length,
            sources: MOCK_SOURCES,
            quality_rules: MOCK_RULES,
            fallback_active: false,
            availability_note: null,
            disclaimer: 'Educational understanding only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/evidence/search')) {
        return new Response(
          JSON.stringify({
            query: 'HbA1c',
            total_sources: 1,
            sources: [MOCK_SOURCES[1]],
            quality_rules: MOCK_RULES,
            fallback_active: true,
            availability_note: 'Using cached NIH fallback.',
            disclaimer: 'Educational understanding only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/evidence/saved') && method === 'GET') {
        return new Response(JSON.stringify(savedList), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/evidence/saved') && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        const item = {
          id: 'saved-1',
          report_id: null,
          source_id: body.source_id,
          concept: body.concept,
          claim_text: null,
          evidence_quality: body.evidence_quality || 'strong_supporting_evidence',
          notes: null,
          source: MOCK_SOURCES.find((s) => s.source_id === body.source_id) || MOCK_SOURCES[0],
          created_at: '2026-12-20T12:05:00Z',
        };
        savedList = [item];
        return new Response(JSON.stringify(item), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/evidence/saved/') && method === 'DELETE') {
        savedList = [];
        return new Response(JSON.stringify({ message: 'Removed' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
  }

  it('supports browsing, filtering, modal inspection, live search fallback banner, and saving/removing', async () => {
    mockBackend();
    render(
      <MemoryRouter initialEntries={['/evidence']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/evidence" element={<EvidenceExplorerPage />} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Hemoglobin Test')).toBeInTheDocument();
    expect(screen.getByText('HbA1c Clinical Review')).toBeInTheDocument();

    // Open quality legend
    fireEvent.click(screen.getByRole('button', { name: 'How Evidence Quality Is Classified' }));
    expect(screen.getByText('Concept-specific NIH/MedlinePlus source without conflicts.')).toBeInTheDocument();

    // Open source details modal
    const inspectButtons = screen.getAllByRole('button', { name: 'Inspect Evidence' });
    fireEvent.click(inspectButtons[0]);
    expect(await screen.findByText('Carries oxygen throughout the body.')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // Save first reference and verify Saved References tab updates & can remove
    const saveButtons = screen.getAllByRole('button', { name: 'Save Reference' });
    fireEvent.click(saveButtons[0]);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('tab', { name: /Saved References/i }));
    expect(await screen.findByText('Hemoglobin Test')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Saved' }));
    expect(await screen.findByText('No saved medical references yet')).toBeInTheDocument();

    // Switch back and run live search showing fallback alert banner
    fireEvent.click(screen.getByRole('tab', { name: /Evidence Library/i }));
    const searchInput = screen.getByRole('textbox', {
      name: /Search medical terms/i,
    });
    fireEvent.change(searchInput, { target: { value: 'HbA1c' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search Sources' }));

    expect(await screen.findByText('Using cached NIH fallback.')).toBeInTheDocument();
    expect(screen.getByText('HbA1c Clinical Review')).toBeInTheDocument();
  });

  it('shows actionable error state with retry and supports Urdu RTL layout', async () => {
    localStorage.setItem('medilens_preferred_language', 'ur');
    mockBackend({ failInitial: true });

    render(
      <MemoryRouter initialEntries={['/evidence']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/evidence" element={<EvidenceExplorerPage />} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    expect(document.documentElement.dir).toBe('rtl');
    expect(await screen.findByRole('alert')).toHaveTextContent('Temporary evidence service error');

    fireEvent.click(screen.getByRole('button', { name: 'دوبارہ کوشش کریں' }));
    expect(await screen.findByText('Hemoglobin Test')).toBeInTheDocument();
  });
});
