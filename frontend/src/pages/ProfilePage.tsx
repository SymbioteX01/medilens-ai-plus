import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, ShieldCheck, Trash2, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n';
import { apiRequest, ApiError, clearStoredTokens } from '../services/apiClient';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Button, Card, Input } from '../components/ui/Primitives';

export const ProfilePage: React.FC = () => {
  const { user, logout, updateLanguagePreference, refreshUser } = useAuth();
  const { t, language } = useLanguage();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [selectedLang, setSelectedLang] = useState<LanguageCode>(language);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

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
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">{t.profile.title}</h1>

        {error && <Alert tone="error">{error}</Alert>}
        {saved && <Alert tone="success">{t.profile.savedSuccess}</Alert>}

        <Card>
          <div className="mb-4 flex items-center gap-2 text-lg font-extrabold text-ink-primary">
            <User className="h-5 w-5 text-teal-deep" aria-hidden="true" />
            <h2>{t.profile.accountDetails}</h2>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <Input
              label={t.auth.fullName}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
            <Input label={t.auth.email} value={user?.email || ''} disabled />

            <div className="space-y-1.5">
              <label
                htmlFor="profile-lang"
                className="block text-sm font-semibold text-ink-primary"
              >
                {t.profile.languagePreference}
              </label>
              <select
                id="profile-lang"
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value as LanguageCode)}
                className="w-full rounded-xl border border-[#D7D0C0] bg-white px-3.5 py-2.5 text-sm font-medium text-ink-primary focus:border-teal-deep focus:outline-none"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} — {l.englishName}
                  </option>
                ))}
              </select>
            </div>

            <Button type="submit" loading={saving}>
              {t.profile.saveChanges}
            </Button>
          </form>
        </Card>

        <Card>
          <div className="mb-3 flex items-center gap-2 text-lg font-extrabold text-ink-primary">
            <ShieldCheck className="h-5 w-5 text-teal-deep" aria-hidden="true" />
            <h2>{t.profile.sessionSecurity}</h2>
          </div>
          <p className="mb-4 text-sm text-ink-secondary">{t.dashboard.privacyCardDesc}</p>
          <Button
            variant="outline"
            icon={<LogOut className="h-4 w-4" />}
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            {t.profile.logoutBtn}
          </Button>
        </Card>

        <Card className="border-terracotta/35 bg-terracotta-soft/30">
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
