import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  Eye,
  Globe2,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n';
import { apiRequest, ApiError, clearStoredTokens } from '../services/apiClient';
import { AppShell } from '../components/layout/AppShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Select,
  Toast,
} from '../components/ui/Primitives';

const TEXT_SCALE_KEY = 'medilens_text_scale';

export const ProfilePage: React.FC = () => {
  const { user, logout, updateLanguagePreference, refreshUser } = useAuth();
  const { t, language, meta, setLanguage } = useLanguage();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [selectedLang, setSelectedLang] = useState<LanguageCode>(language);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [largeText, setLargeText] = useState<boolean>(() => {
    return localStorage.getItem(TEXT_SCALE_KEY) === 'large';
  });

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    setSelectedLang(language);
  }, [language]);

  const handleToggleLargeText = (next: boolean) => {
    setLargeText(next);
    if (next) {
      localStorage.setItem(TEXT_SCALE_KEY, 'large');
      document.documentElement.setAttribute('data-text-scale', 'large');
    } else {
      localStorage.removeItem(TEXT_SCALE_KEY);
      document.documentElement.removeAttribute('data-text-scale');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await apiRequest('/api/profile/me', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName.trim(),
          preferred_language: selectedLang,
        }),
      });
      await updateLanguagePreference(selectedLang, true);
      await refreshUser();
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim() !== 'DELETE') return;
    setDeletingAccount(true);
    setError(null);
    try {
      await apiRequest('/api/profile/me', { method: 'DELETE' });
      clearStoredTokens();
      window.location.href = '/';
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
      setDeletingAccount(false);
    }
  };

  return (
    <AppShell headerTitle={t.profile.title}>
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div>
          <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">{t.profile.title}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{t.brand.corePromise}</p>
        </div>

        {error && <Alert tone="error">{error}</Alert>}
        {saved && <Toast message={t.profile.savedSuccess} onDismiss={() => setSaved(false)} />}

        {/* Profile & Language Form */}
        <form onSubmit={handleSave} className="space-y-6">
          <Card>
            <div className="mb-4 flex items-center gap-2.5 text-lg font-extrabold text-ink-primary">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                <User className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2>{t.profile.accountDetails}</h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t.auth.fullName}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
              <Input label={t.auth.email} value={user?.email || ''} disabled />
            </div>
          </Card>

          {/* 13-Language Visual Grid & Dropdown */}
          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                  <Globe2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold text-ink-primary">
                    {t.profile.languagePreference}
                  </h2>
                  <p className="text-xs text-ink-secondary">{t.auth.onboardingSubtitle}</p>
                </div>
              </div>
              <Badge tone="teal">
                {meta.nativeName} {meta.dir === 'rtl' ? '• RTL' : ''}
              </Badge>
            </div>

            <div className="mb-4">
              <Select
                id="profile-lang"
                label={t.profile.languagePreference}
                value={selectedLang}
                onChange={(e) => {
                  const code = e.target.value as LanguageCode;
                  setSelectedLang(code);
                  setLanguage(code);
                }}
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} — {l.englishName}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3">
              {SUPPORTED_LANGUAGES.map((lang) => {
                const active = lang.code === selectedLang;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    dir={lang.dir}
                    lang={lang.code}
                    onClick={() => {
                      setSelectedLang(lang.code);
                      setLanguage(lang.code);
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-start transition-all ${
                      active
                        ? 'border-emerald-brand bg-mint-soft ring-2 ring-emerald-brand/15'
                        : 'border-[#E3E6E1] bg-ivory-paper hover:border-emerald-brand/40'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink-primary">
                        {lang.nativeName}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {lang.englishName}
                        {lang.dir === 'rtl' ? ' • RTL' : ''}
                      </p>
                    </div>
                    {active && (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-brand text-white">
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex justify-end">
              <Button type="submit" loading={saving}>
                {t.profile.saveChanges}
              </Button>
            </div>
          </Card>
        </form>

        {/* Accessibility */}
        <Card>
          <div className="mb-3 flex items-center gap-2.5 text-lg font-extrabold text-ink-primary">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
              <Eye className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2>Accessibility & Readability</h2>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E3E6E1] bg-ivory-paper p-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink-primary">Comfortable Large Text</p>
              <p className="mt-0.5 text-xs text-ink-secondary">
                Increases interface text size across reports, lab values, and explanations.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={largeText}
              onClick={() => handleToggleLargeText(!largeText)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
                largeText ? 'bg-emerald-brand' : 'bg-[#CFD6CF]'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  largeText ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-1 rtl:-translate-x-1'
                }`}
              />
            </button>
          </div>
        </Card>

        {/* Privacy & Session Security */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <div className="mb-3 flex items-center gap-2.5 text-lg font-extrabold text-ink-primary">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2>{t.dashboard.privacyCardTitle}</h2>
            </div>
            <p className="text-sm leading-relaxed text-ink-secondary">
              {t.dashboard.privacyCardDesc}
            </p>
            <p className="mt-2 text-xs text-ink-muted">{t.voice.privacyNote}</p>
            <Link
              to="/privacy"
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-emerald-brand hover:underline"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>{t.nav.privacy}</span>
            </Link>
          </Card>

          <Card>
            <div className="mb-3 flex items-center gap-2.5 text-lg font-extrabold text-ink-primary">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <h2>{t.profile.sessionSecurity}</h2>
            </div>
            <p className="mb-4 text-sm text-ink-secondary">{t.auth.resetSubtitle}</p>
            <div className="flex flex-wrap gap-2.5">
              <Link to="/forgot-password">
                <Button variant="outline" size="sm" icon={<KeyRound className="h-4 w-4" />}>
                  {t.auth.resetPassword}
                </Button>
              </Link>
              <Button
                variant="outline"
                size="sm"
                icon={<LogOut className="h-4 w-4 rtl:rotate-180" />}
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
              >
                {t.profile.logoutBtn}
              </Button>
            </div>
          </Card>
        </div>

        {/* Account Management / Danger Zone */}
        <Card className="border-terracotta/35 bg-terracotta-soft/35">
          <div className="mb-2 flex items-center gap-2 text-lg font-extrabold text-terracotta-dark">
            <Trash2 className="h-5 w-5" aria-hidden="true" />
            <h2>{t.profile.dangerZone}</h2>
          </div>
          <p className="mb-4 text-sm text-ink-secondary">{t.profile.deleteAccountWarning}</p>

          <div className="space-y-3">
            <Input
              label={t.profile.confirmDeleteAccount}
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
            />
            <Button
              variant="danger"
              loading={deletingAccount}
              disabled={deleteConfirmText.trim() !== 'DELETE'}
              onClick={handleDeleteAccount}
            >
              {t.profile.deleteAccountBtn}
            </Button>
          </div>
        </Card>
      </div>
    </AppShell>
  );
};
