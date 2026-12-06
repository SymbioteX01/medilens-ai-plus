import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../context/LanguageContext';
import { AssistantPage } from './AssistantPage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      email: 'asha@example.com',
      full_name: 'Asha Patil',
      preferred_language: 'en',
      onboarding_completed: true,
      created_at: '2026-12-01T00:00:00Z',
    },
    isAuthenticated: true,
    loading: false,
    logout: vi.fn(),
  }),
}));

describe('AssistantPage saved conversation evidence reload', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders persisted evidence cards in both Text Chat and Voice tab after conversation reload', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/reports')) {
        return new Response(
          JSON.stringify([
            {
              id: 'rep-1',
              title: 'June Blood Panel',
              file_name: 'june.pdf',
              file_type: 'pdf',
              report_date: '2026-06-10',
              extraction_confidence: 0.96,
              extraction_status: 'verified',
              measurements_count: 1,
              has_explanation: false,
              created_at: '2026-06-11T00:00:00Z',
            },
            {
              id: 'rep-2',
              title: 'September Blood Panel',
              file_name: 'sep.pdf',
              file_type: 'pdf',
              report_date: '2026-09-10',
              extraction_confidence: 0.95,
              extraction_status: 'verified',
              measurements_count: 1,
              has_explanation: false,
              created_at: '2026-09-11T00:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/chat/conversations')) {
        return new Response(
          JSON.stringify([
            {
              id: 'conv-hc-1',
              title: 'Hemoglobin trend overview',
              report_id: null,
              report_title: null,
              language: 'en',
              updated_at: '2026-09-12T00:00:00Z',
              message_count: 2,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/chat/conversations/conv-hc-1')) {
        return new Response(
          JSON.stringify({
            id: 'conv-hc-1',
            title: 'Hemoglobin trend overview',
            report_id: null,
            report_title: null,
            language: 'en',
            updated_at: '2026-09-12T00:00:00Z',
            message_count: 2,
            messages: [
              {
                id: 'm1',
                role: 'user',
                content: 'What changed in my hemoglobin?',
                language: 'en',
                emergency_triggered: false,
                referenced_tests: [],
                sources: [],
                evidence_references: [],
                created_at: '2026-09-12T00:00:00Z',
              },
              {
                id: 'm2',
                role: 'assistant',
                content: 'Hemoglobin changed numerically from 10.1 g/dL to 11.9 g/dL.',
                language: 'en',
                emergency_triggered: false,
                referenced_tests: ['Hemoglobin'],
                sources: [
                  {
                    id: 'medlineplus-hb',
                    title: 'Hemoglobin Test',
                    organization: 'MedlinePlus (NIH)',
                    url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/',
                    concept: 'hemoglobin',
                  },
                ],
                evidence_references: [
                  {
                    report_id: 'rep-1',
                    report_title: 'June Blood Panel',
                    report_date: '2026-06-10',
                    has_report_date: true,
                    biomarker: 'Hemoglobin',
                    canonical_name: 'hemoglobin',
                    original_value: '10.1',
                    original_unit: 'g/dL',
                    reference_range: '12.0 - 15.5',
                    confidence: 0.96,
                    is_verified: true,
                  },
                  {
                    report_id: 'rep-2',
                    report_title: 'September Blood Panel',
                    report_date: '2026-09-10',
                    has_report_date: true,
                    biomarker: 'Hemoglobin',
                    canonical_name: 'hemoglobin',
                    original_value: '11.9',
                    original_unit: 'g/dL',
                    reference_range: '12.0 - 15.5',
                    confidence: 0.95,
                    is_verified: true,
                  },
                ],
                created_at: '2026-09-12T00:00:01Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/voice/health-history/context')) {
        return new Response(
          JSON.stringify({
            total_reports: 2,
            reports_with_dates: 2,
            reports_missing_dates: 0,
            unique_biomarkers_count: 1,
            verified_observations_count: 2,
            unverified_observations_count: 0,
            comparable_trends_count: 1,
            top_biomarkers: ['Hemoglobin (Hb)'],
            latest_report_id: 'rep-2',
            latest_report_title: 'September Blood Panel',
            latest_report_date: '2026-09-10',
            insufficient_data_state: null,
            guidance: 'Loaded 2 reports.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/assistant?conversation=conv-hc-1']}>
          <AssistantPage />
        </MemoryRouter>
      </LanguageProvider>,
    );

    // Reloaded Text Chat displays persisted evidence cards & clickable report links
    expect(
      await screen.findByText(/Hemoglobin changed numerically from 10\.1 g\/dL to 11\.9 g\/dL\./i),
    ).toBeInTheDocument();
    expect(screen.getByText(/Supporting Report Evidence/i)).toBeInTheDocument();
    expect(screen.getByText(/Hemoglobin: 10\.1 g\/dL/i)).toBeInTheDocument();
    expect(screen.getByText(/Hemoglobin: 11\.9 g\/dL/i)).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: /Open Report/i });
    expect(links.map((l) => l.getAttribute('href'))).toEqual(['/reports/rep-1', '/reports/rep-2']);

    // Switching to Voice tab also shows the reloaded turns & evidence cards
    fireEvent.click(screen.getByRole('tab', { name: /Voice Agent/i }));
    expect(await screen.findByText(/Hemoglobin: 10\.1 g\/dL/i)).toBeInTheDocument();
    expect(screen.getByText(/Hemoglobin: 11\.9 g\/dL/i)).toBeInTheDocument();
  });
});
