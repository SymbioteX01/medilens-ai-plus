import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

describe('MediLens AI+ UI & Language Switching', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
  });

  it('renders landing page hero headline and switches to Urdu RTL', async () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: /Understand Your Health\. In Your Language\./i }),
    ).toBeInTheDocument();

    const selectors = screen.getAllByLabelText('Select preferred language');
    fireEvent.change(selectors[0], { target: { value: 'ur' } });

    expect(document.documentElement.lang).toBe('ur');
    expect(document.documentElement.dir).toBe('rtl');
    expect(
      screen.getByRole('heading', { name: /اپنی صحت کو سمجھیں۔ اپنی زبان میں۔/ }),
    ).toBeInTheDocument();

    fireEvent.change(selectors[0], { target: { value: 'mr' } });
    expect(document.documentElement.lang).toBe('mr');
    expect(document.documentElement.dir).toBe('ltr');
  });

  it('extracts Supabase recovery token from URL hash on /reset-password without showing manual token field', () => {
    window.history.pushState({}, '', '/reset-password#access_token=sb_recovery_jwt_123&type=recovery');
    render(<App />);
    expect(screen.getByRole('heading', { name: /Set a new password/i })).toBeInTheDocument();
    expect(screen.queryByLabelText(/Recovery Token/i)).not.toBeInTheDocument();
    window.history.pushState({}, '', '/');
  });

  it('shows email verification guidance on registration when requires_email_verification is true', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: null,
          refresh_token: null,
          token_type: 'bearer',
          requires_email_verification: true,
          message: 'Account created! Please check your email and click the verification link.',
          user: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    window.history.pushState({}, '', '/register');
    render(<App />);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Priya Nair' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'priya@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'StrongPass!123' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'StrongPass!123' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(await screen.findByText(/Verify your email address/i)).toBeInTheDocument();
    expect(screen.getByText(/Please check your email/i)).toBeInTheDocument();

    fetchSpy.mockRestore();
    window.history.pushState({}, '', '/');
  });
});
