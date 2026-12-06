import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../context/LanguageContext';
import { ProgressPage } from './ProgressPage';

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

const renderProgressPage = () =>
  render(
    <LanguageProvider>
      <MemoryRouter>
        <ProgressPage />
      </MemoryRouter>
    </LanguageProvider>,
  );

describe('Health Trend Intelligence (ProgressPage)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';

    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows empty state when user has 0 reports', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/trends/timeline')) {
        return new Response(
          JSON.stringify({
            total_reports: 0,
            reports_with_dates: 0,
            reports_missing_dates: 0,
            total_biomarkers_extracted: 0,
            unique_biomarkers_count: 0,
            comparable_biomarkers_count: 0,
            insufficient_data_state: 'no_reports',
            next_step_guidance: 'Upload at least two medical lab reports.',
            timeline: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/trends/biomarkers')) {
        return new Response(JSON.stringify({ biomarkers: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    });

    renderProgressPage();

    expect(await screen.findByText(/No medical reports uploaded yet/i)).toBeInTheDocument();
  });

  it('shows single-report guidance when user has only 1 report', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/trends/timeline')) {
        return new Response(
          JSON.stringify({
            total_reports: 1,
            reports_with_dates: 1,
            reports_missing_dates: 0,
            total_biomarkers_extracted: 2,
            unique_biomarkers_count: 2,
            comparable_biomarkers_count: 0,
            insufficient_data_state: 'single_report',
            next_step_guidance: 'Upload a second report.',
            timeline: [
              {
                id: 'rep-1',
                title: 'August CBC',
                report_type: 'Complete Blood Count (CBC)',
                file_name: 'aug.pdf',
                file_type: 'pdf',
                report_date: '2026-08-01',
                report_date_iso: '2026-08-01',
                has_report_date: true,
                effective_date_iso: '2026-08-01',
                biomarkers_count: 2,
                trend_comparisons_available: 0,
                comparable_biomarker_names: [],
                extraction_status: 'verified',
                extraction_confidence: 0.96,
                has_explanation: false,
                created_at: '2026-08-02T10:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/trends/biomarkers/')) {
        return new Response(
          JSON.stringify({
            canonical_name: 'hemoglobin',
            display_name: 'Hemoglobin (Hb)',
            observations: [],
            chart_unit: 'g/dL',
            chartable_points: [],
            incompatible_observations: [],
            reference_band: null,
            reference_range_note: 'Single point.',
            missing_dates_count: 0,
            unverified_count: 0,
            insufficient_data_reason: 'single_observation',
            next_step_guidance: 'Only 1 compatible observation is available.',
            disclaimer: 'Educational only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/trends/biomarkers')) {
        return new Response(
          JSON.stringify({
            biomarkers: [
              {
                canonical_name: 'hemoglobin',
                display_name: 'Hemoglobin (Hb)',
                observation_count: 1,
                verified_observation_count: 1,
                units_seen: ['g/dL'],
                has_compatible_trend: false,
                has_unit_conflict: false,
                latest_value_raw: '10.5',
                latest_unit: 'g/dL',
                latest_date: '2026-08-01',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    renderProgressPage();

    expect(
      await screen.findByText(/Upload a second report to unlock trends/i),
    ).toBeInTheDocument();
    expect(screen.getByText('August CBC')).toBeInTheDocument();
  });

  it('renders timeline, biomarker explorer, two-report comparison, and grounded AI trend explanation', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/trends/timeline')) {
        return new Response(
          JSON.stringify({
            total_reports: 2,
            reports_with_dates: 2,
            reports_missing_dates: 0,
            total_biomarkers_extracted: 4,
            unique_biomarkers_count: 2,
            comparable_biomarkers_count: 1,
            insufficient_data_state: null,
            next_step_guidance: null,
            timeline: [
              {
                id: 'rep-1',
                title: 'July CBC',
                report_type: 'Complete Blood Count (CBC)',
                file_name: 'july.pdf',
                file_type: 'pdf',
                report_date: '2026-07-01',
                report_date_iso: '2026-07-01',
                has_report_date: true,
                effective_date_iso: '2026-07-01',
                biomarkers_count: 2,
                trend_comparisons_available: 1,
                comparable_biomarker_names: ['Hemoglobin (Hb)'],
                extraction_status: 'verified',
                extraction_confidence: 0.96,
                has_explanation: true,
                created_at: '2026-07-02T10:00:00Z',
              },
              {
                id: 'rep-2',
                title: 'September CBC',
                report_type: 'Complete Blood Count (CBC)',
                file_name: 'sep.pdf',
                file_type: 'pdf',
                report_date: '2026-09-01',
                report_date_iso: '2026-09-01',
                has_report_date: true,
                effective_date_iso: '2026-09-01',
                biomarkers_count: 2,
                trend_comparisons_available: 1,
                comparable_biomarker_names: ['Hemoglobin (Hb)'],
                extraction_status: 'verified',
                extraction_confidence: 0.95,
                has_explanation: false,
                created_at: '2026-09-02T10:00:00Z',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/api/trends/biomarkers/hemoglobin')) {
        return new Response(
          JSON.stringify({
            canonical_name: 'hemoglobin',
            display_name: 'Hemoglobin (Hb)',
            chart_unit: 'g/dL',
            observations: [
              {
                measurement_id: 'm1',
                biomarker_name: 'Hemoglobin',
                canonical_name: 'hemoglobin',
                original_value_raw: '10.0',
                original_value_num: 10.0,
                original_unit: 'g/dL',
                normalized_value_num: 10.0,
                normalized_unit: 'g/dL',
                conversion_applied: false,
                conversion_note: null,
                reference_range_raw: '12.0 - 15.5',
                ref_low: 12.0,
                ref_high: 15.5,
                abnormality_flag: 'outside_range',
                report_id: 'rep-1',
                report_title: 'July CBC',
                report_type: 'Complete Blood Count (CBC)',
                report_date: '2026-07-01',
                report_date_iso: '2026-07-01',
                has_report_date: true,
                effective_date_iso: '2026-07-01',
                extraction_confidence: 0.96,
                is_uncertain: false,
                is_verified: true,
                report_extraction_status: 'verified',
              },
              {
                measurement_id: 'm2',
                biomarker_name: 'Hemoglobin',
                canonical_name: 'hemoglobin',
                original_value_raw: '11.5',
                original_value_num: 11.5,
                original_unit: 'g/dL',
                normalized_value_num: 11.5,
                normalized_unit: 'g/dL',
                conversion_applied: false,
                conversion_note: null,
                reference_range_raw: '12.0 - 15.5',
                ref_low: 12.0,
                ref_high: 15.5,
                abnormality_flag: 'outside_range',
                report_id: 'rep-2',
                report_title: 'September CBC',
                report_type: 'Complete Blood Count (CBC)',
                report_date: '2026-09-01',
                report_date_iso: '2026-09-01',
                has_report_date: true,
                effective_date_iso: '2026-09-01',
                extraction_confidence: 0.95,
                is_uncertain: false,
                is_verified: true,
                report_extraction_status: 'verified',
              },
            ],
            chartable_points: [
              {
                measurement_id: 'm1',
                biomarker_name: 'Hemoglobin',
                canonical_name: 'hemoglobin',
                original_value_raw: '10.0',
                original_value_num: 10.0,
                original_unit: 'g/dL',
                normalized_value_num: 10.0,
                normalized_unit: 'g/dL',
                conversion_applied: false,
                conversion_note: null,
                reference_range_raw: '12.0 - 15.5',
                ref_low: 12.0,
                ref_high: 15.5,
                abnormality_flag: 'outside_range',
                report_id: 'rep-1',
                report_title: 'July CBC',
                report_type: 'Complete Blood Count (CBC)',
                report_date: '2026-07-01',
                report_date_iso: '2026-07-01',
                has_report_date: true,
                effective_date_iso: '2026-07-01',
                extraction_confidence: 0.96,
                is_uncertain: false,
                is_verified: true,
                report_extraction_status: 'verified',
              },
              {
                measurement_id: 'm2',
                biomarker_name: 'Hemoglobin',
                canonical_name: 'hemoglobin',
                original_value_raw: '11.5',
                original_value_num: 11.5,
                original_unit: 'g/dL',
                normalized_value_num: 11.5,
                normalized_unit: 'g/dL',
                conversion_applied: false,
                conversion_note: null,
                reference_range_raw: '12.0 - 15.5',
                ref_low: 12.0,
                ref_high: 15.5,
                abnormality_flag: 'outside_range',
                report_id: 'rep-2',
                report_title: 'September CBC',
                report_type: 'Complete Blood Count (CBC)',
                report_date: '2026-09-01',
                report_date_iso: '2026-09-01',
                has_report_date: true,
                effective_date_iso: '2026-09-01',
                extraction_confidence: 0.95,
                is_uncertain: false,
                is_verified: true,
                report_extraction_status: 'verified',
              },
            ],
            incompatible_observations: [],
            reference_band: {
              ref_low: 12.0,
              ref_high: 15.5,
              unit: 'g/dL',
              is_consistent_across_reports: true,
              source_note: 'Consistent lab reference range.',
            },
            reference_range_note: 'Consistent lab reference range.',
            missing_dates_count: 0,
            unverified_count: 0,
            insufficient_data_reason: null,
            next_step_guidance: null,
            disclaimer: 'Educational understanding only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/api/trends/biomarkers')) {
        return new Response(
          JSON.stringify({
            biomarkers: [
              {
                canonical_name: 'hemoglobin',
                display_name: 'Hemoglobin (Hb)',
                observation_count: 2,
                verified_observation_count: 2,
                units_seen: ['g/dL'],
                has_compatible_trend: true,
                has_unit_conflict: false,
                latest_value_raw: '11.5',
                latest_unit: 'g/dL',
                latest_date: '2026-09-01',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/api/trends/compare')) {
        return new Response(
          JSON.stringify({
            earlier_report: {
              id: 'rep-1',
              title: 'July CBC',
              report_type: 'Complete Blood Count (CBC)',
              file_name: 'july.pdf',
              file_type: 'pdf',
              report_date: '2026-07-01',
              report_date_iso: '2026-07-01',
              has_report_date: true,
              effective_date_iso: '2026-07-01',
              biomarkers_count: 2,
              trend_comparisons_available: 1,
              comparable_biomarker_names: ['Hemoglobin (Hb)'],
              extraction_status: 'verified',
              extraction_confidence: 0.96,
              has_explanation: true,
              created_at: '2026-07-02T10:00:00Z',
            },
            later_report: {
              id: 'rep-2',
              title: 'September CBC',
              report_type: 'Complete Blood Count (CBC)',
              file_name: 'sep.pdf',
              file_type: 'pdf',
              report_date: '2026-09-01',
              report_date_iso: '2026-09-01',
              has_report_date: true,
              effective_date_iso: '2026-09-01',
              biomarkers_count: 2,
              trend_comparisons_available: 1,
              comparable_biomarker_names: ['Hemoglobin (Hb)'],
              extraction_status: 'verified',
              extraction_confidence: 0.95,
              has_explanation: false,
              created_at: '2026-09-02T10:00:00Z',
            },
            common_biomarkers: [
              {
                canonical_name: 'hemoglobin',
                display_name: 'Hemoglobin (Hb)',
                earlier_test_name: 'Hemoglobin',
                later_test_name: 'Hemoglobin',
                earlier_value_raw: '10.0',
                earlier_value_num: 10.0,
                earlier_unit: 'g/dL',
                earlier_reference_range: '12.0 - 15.5',
                earlier_confidence: 0.96,
                earlier_is_verified: true,
                later_value_raw: '11.5',
                later_value_num: 11.5,
                later_unit: 'g/dL',
                later_reference_range: '12.0 - 15.5',
                later_confidence: 0.95,
                later_is_verified: true,
                comparison_status: 'comparable_exact',
                comparison_unit: 'g/dL',
                conversion_applied: false,
                conversion_note: null,
                earlier_converted_num: 10.0,
                later_converted_num: 11.5,
                absolute_difference: 1.5,
                percent_difference: 15.0,
                percent_difference_note: null,
                direction: 'increased',
                reference_ranges_differ: false,
                availability_reason: null,
                uncertainty_warning: null,
              },
              {
                canonical_name: 'vitamin_d',
                display_name: 'Vitamin D',
                earlier_test_name: 'Vitamin D',
                later_test_name: 'Vitamin D',
                earlier_value_raw: '24',
                earlier_value_num: 24,
                earlier_unit: 'ng/mL',
                earlier_reference_range: '30 - 100',
                earlier_confidence: 0.92,
                earlier_is_verified: true,
                later_value_raw: '60',
                later_value_num: 60,
                later_unit: '%',
                later_reference_range: null,
                later_confidence: 0.85,
                later_is_verified: false,
                comparison_status: 'unavailable_incompatible_units',
                comparison_unit: null,
                conversion_applied: false,
                conversion_note: null,
                earlier_converted_num: null,
                later_converted_num: null,
                absolute_difference: null,
                percent_difference: null,
                percent_difference_note: null,
                direction: 'unavailable',
                reference_ranges_differ: true,
                availability_reason: 'Comparison unavailable: incompatible units (ng/mL vs %).',
                uncertainty_warning: null,
              },
            ],
            compatible_count: 1,
            incompatible_count: 1,
            earlier_only_biomarkers: [],
            later_only_biomarkers: [],
            insufficient_data_reason: null,
            next_step_guidance: null,
            warnings: [],
            disclaimer: 'Educational understanding only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/api/trends/explain')) {
        return new Response(
          JSON.stringify({
            scope: 'overview',
            canonical_name: null,
            language: 'en',
            evidence_sufficient: true,
            insufficient_evidence_reason: null,
            summary: 'Verified records show Hemoglobin rose numerically from 10.0 to 11.5 g/dL.',
            what_changed: ['Hemoglobin increased numerically by +1.5 g/dL (+15%).'],
            stable_values: ['No other verified longitudinal series remained unchanged.'],
            discuss_with_doctor: ['Discuss whether follow-up testing is recommended.'],
            data_limitations: ['1 unverified observation was excluded.'],
            included_observations_count: 2,
            excluded_unverified_count: 1,
            excluded_unverified_notes: ['Vitamin D in September CBC excluded (unverified).'],
            sources: [
              {
                id: 'medlineplus-hb',
                title: 'Hemoglobin Test',
                organization: 'MedlinePlus (NIH)',
                url: 'https://medlineplus.gov/lab-tests/hemoglobin-test/',
                concept: 'hemoglobin',
              },
            ],
            disclaimer: 'MediLens AI+ provides educational report understanding only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      return new Response('Not found', { status: 404 });
    });

    renderProgressPage();

    // Timeline tab renders chronologically
    expect(await screen.findByText('July CBC')).toBeInTheDocument();
    expect(screen.getByText('September CBC')).toBeInTheDocument();

    // Switch to Biomarker Explorer tab
    fireEvent.click(screen.getByRole('tab', { name: /Biomarker Explorer/i }));
    expect(await screen.findByText(/Historical Observations Log/i)).toBeInTheDocument();
    expect(screen.getByText('10.0 g/dL')).toBeInTheDocument();
    expect(screen.getByText('11.5 g/dL')).toBeInTheDocument();

    // Switch to Compare Two Reports tab
    fireEvent.click(screen.getByRole('tab', { name: /Compare Two Reports/i }));
    expect(await screen.findByText(/\+1\.5 g\/dL \(\+15%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/incompatible units \(ng\/mL vs %\)/i)).toBeInTheDocument();

    // Trigger Grounded AI Trend Explanation
    fireEvent.click(screen.getByRole('button', { name: /Explain Verified Trends/i }));
    await waitFor(() =>
      expect(
        screen.getByText(/Verified records show Hemoglobin rose numerically/i),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText(/2 verified observations analyzed/i)).toBeInTheDocument();
    expect(screen.getByText(/1 Excluded unverified/i)).toBeInTheDocument();
  });
});
