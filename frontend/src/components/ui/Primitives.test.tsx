import React, { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '../../context/AuthContext';
import { LanguageProvider } from '../../context/LanguageContext';
import { LoginPage } from '../../pages/LoginPage';
import { ReportsPage } from '../../pages/ReportsPage';
import { ErrorState, Input, Modal, ProgressBar, SegmentedTabs, Toast } from './Primitives';

describe('UI Primitives & Form/Empty-State Interactions', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('links Input error and hint via aria-describedby and aria-invalid', () => {
    const { rerender } = render(
      <Input label="Patient Email" name="email" hint="We never share your email." />,
    );
    const input = screen.getByLabelText('Patient Email');
    expect(input).toHaveAttribute('aria-invalid', 'false');
    const hintEl = screen.getByText('We never share your email.');
    expect(input.getAttribute('aria-describedby')).toBe(hintEl.id);

    rerender(
      <Input
        label="Patient Email"
        name="email"
        hint="We never share your email."
        error="Please enter a valid email address."
      />,
    );
    const errEl = screen.getByRole('alert');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input.getAttribute('aria-describedby')).toBe(errEl.id);
    expect(screen.queryByText('We never share your email.')).toBeNull();
  });

  it('supports keyboard ArrowRight and ArrowLeft navigation in SegmentedTabs', () => {
    const Wrapper: React.FC = () => {
      const [active, setActive] = useState<'a' | 'b' | 'c'>('a');
      return (
        <SegmentedTabs
          ariaLabel="Report filter"
          activeId={active}
          onChange={setActive}
          items={[
            { id: 'a', label: 'All' },
            { id: 'b', label: 'Verified' },
            { id: 'c', label: 'Explained' },
          ]}
        />
      );
    };

    render(<Wrapper />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    tabs[0].focus();
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tabs[1], { key: 'End' });
    expect(tabs[2]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tabs[2], { key: 'ArrowLeft' });
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
  });

  it('closes Modal on Escape and renders ProgressBar, Toast, and ErrorState retry', () => {
    const onClose = vi.fn();
    const onDismiss = vi.fn();
    const onRetry = vi.fn();

    render(
      <>
        <Modal open title="Reference Range Info" onClose={onClose}>
          <p>Details inside modal</p>
        </Modal>
        <ProgressBar value={140} label="OCR Progress" />
        <Toast message="Saved verified field" onDismiss={onDismiss} />
        <ErrorState message="Server unreachable" onRetry={onRetry} retryLabel="Retry Sync" />
      </>,
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '100');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Retry Sync' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows inline field validation errors on LoginPage and clears them on input', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    const signInButtons = screen.getAllByRole('button', { name: 'Sign In' });
    const submitBtn = signInButtons.find((btn) => btn.getAttribute('type') === 'submit');
    expect(submitBtn).toBeDefined();
    fireEvent.click(submitBtn!);
    expect(await screen.findByText('Please enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters long.')).toBeInTheDocument();

    const emailInput = screen.getByLabelText('Email Address');
    expect(emailInput).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(emailInput, { target: { value: 'asha@example.com' } });
    expect(screen.queryByText('Please enter a valid email address.')).toBeNull();
  });

  it('shows filter-reset empty state when ReportsPage search finds no matches', async () => {
    localStorage.setItem('medilens_access_token', 'token_123');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
          ? input.toString()
          : input.url;
      if (url.endsWith('/api/profile/me')) {
        return new Response(
          JSON.stringify({
            id: 'user-1',
            email: 'asha@example.com',
            full_name: 'Asha Patil',
            preferred_language: 'en',
            onboarding_completed: true,
            created_at: '2026-12-05T00:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/reports')) {
        return new Response(
          JSON.stringify([
            {
              id: 'rep-1',
              title: 'Annual CBC Panel',
              file_name: 'cbc.pdf',
              file_type: 'pdf',
              document_type: 'digital_pdf',
              report_category: 'lab_report',
              page_count: 1,
              report_date: '2026-11-10',
              extraction_confidence: 0.96,
              extraction_status: 'verified',
              measurements_count: 6,
              sections_count: 0,
              has_explanation: true,
              created_at: '2026-11-10T10:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(
      <MemoryRouter initialEntries={['/reports']}>
        <LanguageProvider>
          <AuthProvider>
            <Routes>
              <Route path="/reports" element={<ReportsPage />} />
            </Routes>
          </AuthProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Annual CBC Panel')).toBeInTheDocument();

    const searchInput = screen.getByRole('textbox', { name: 'Recent Medical Reports' });
    fireEvent.change(searchInput, { target: { value: 'nonexistent-panel' } });

    await waitFor(() => {
      expect(screen.queryByText('Annual CBC Panel')).toBeNull();
    });
    expect(screen.queryByText('No medical reports uploaded yet')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('Annual CBC Panel')).toBeInTheDocument();
  });
});
