import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import App from '../App';

describe('LoginPage post-confirmation authenticated redirects', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('redirects an authenticated user with incomplete onboarding to /onboarding/language', async () => {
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
            onboarding_completed: false,
            created_at: '2026-12-05T00:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    window.history.replaceState(
      {},
      '',
      '/login#access_token=verified_token_1&refresh_token=refresh_1&type=signup',
    );
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Choose Your Preferred Language/i }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.pathname).toBe('/onboarding/language');
    });
  });

  it('redirects an authenticated user with completed onboarding to /dashboard', async () => {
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
            id: 'user-2',
            email: 'rohan@example.com',
            full_name: 'Rohan Kulkarni',
            preferred_language: 'en',
            onboarding_completed: true,
            created_at: '2026-12-05T00:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/reports') || url.endsWith('/api/chat/conversations')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not found', { status: 404 });
    });

    window.history.replaceState(
      {},
      '',
      '/login#access_token=verified_token_2&refresh_token=refresh_2&type=signup',
    );
    render(<App />);

    expect(
      await screen.findByRole('heading', { name: /Namaste, Rohan Kulkarni/i }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(window.location.pathname).toBe('/dashboard');
    });
  });
});
