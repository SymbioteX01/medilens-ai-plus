import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '../context/LanguageContext';
import { SUPPORTED_LANGUAGES, TRANSLATIONS } from './index';
import { DashboardPage } from '../pages/DashboardPage';
import { UploadReportPage } from '../pages/UploadReportPage';
import { ProfilePage } from '../pages/ProfilePage';
import { OnboardingLanguagePage } from '../pages/OnboardingLanguagePage';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-ml',
      email: 'priya@example.com',
      full_name: 'Priya Sharma',
      preferred_language: 'en',
      onboarding_completed: true,
      created_at: '2026-12-01T00:00:00Z',
    },
    isAuthenticated: true,
    isLoading: false,
    logout: vi.fn(),
    refreshUser: vi.fn(),
    updateLanguagePreference: vi.fn().mockResolvedValue(undefined),
  }),
}));

describe('13-Language Responsive UI & Urdu RTL Persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/trends/biomarkers')) {
        return new Response(JSON.stringify({ biomarkers: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/reports') || url.endsWith('/api/chat/conversations')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(SUPPORTED_LANGUAGES)(
    'renders Dashboard, Upload, and Settings cleanly in $englishName ($code)',
    async (lang) => {
      localStorage.setItem('medilens_preferred_language', lang.code);
      const dict = TRANSLATIONS[lang.code];

      const { unmount: unmountDash } = render(
        <LanguageProvider>
          <MemoryRouter initialEntries={['/dashboard']}>
            <DashboardPage />
          </MemoryRouter>
        </LanguageProvider>,
      );

      expect(document.documentElement.lang).toBe(lang.code);
      expect(document.documentElement.dir).toBe(lang.dir);
      expect(
        await screen.findByRole('heading', { name: new RegExp(dict.dashboard.greeting, 'i') }),
      ).toBeInTheDocument();
      expect(screen.getByText(dict.dashboard.emptyTitle)).toBeInTheDocument();
      unmountDash();

      const { unmount: unmountUpload } = render(
        <LanguageProvider>
          <MemoryRouter initialEntries={['/reports/upload']}>
            <UploadReportPage />
          </MemoryRouter>
        </LanguageProvider>,
      );
      expect(
        screen.getByRole('heading', { name: dict.upload.title }),
      ).toBeInTheDocument();
      unmountUpload();

      const { unmount: unmountProfile } = render(
        <LanguageProvider>
          <MemoryRouter initialEntries={['/profile']}>
            <ProfilePage />
          </MemoryRouter>
        </LanguageProvider>,
      );
      expect(
        screen.getByRole('heading', { name: dict.profile.title }),
      ).toBeInTheDocument();
      unmountProfile();
    },
  );

  it('persists selected language across reloads and enforces RTL for Urdu', () => {
    const { unmount } = render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/onboarding/language']}>
          <OnboardingLanguagePage />
        </MemoryRouter>
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /اردو/i }));
    expect(document.documentElement.lang).toBe('ur');
    expect(document.documentElement.dir).toBe('rtl');
    expect(localStorage.getItem('medilens_preferred_language')).toBe('ur');
    unmount();

    // Re-mount simulates session reload
    render(
      <LanguageProvider>
        <MemoryRouter initialEntries={['/reports/upload']}>
          <UploadReportPage />
        </MemoryRouter>
      </LanguageProvider>,
    );
    expect(document.documentElement.lang).toBe('ur');
    expect(document.documentElement.dir).toBe('rtl');
    expect(
      screen.getByRole('heading', { name: TRANSLATIONS.ur.upload.title }),
    ).toBeInTheDocument();
  });
});
