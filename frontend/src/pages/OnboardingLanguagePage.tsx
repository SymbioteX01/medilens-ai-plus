import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Globe2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n';
import { apiRequest } from '../services/apiClient';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Button, Card, Input } from '../components/ui/Primitives';

export const OnboardingLanguagePage: React.FC = () => {
  const { t, language, setLanguage } = useLanguage();
  const { user, updateLanguagePreference, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [selected, setSelected] = useState<LanguageCode>(language);
  const [fullName, setFullName] = useState<string>(user?.full_name || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelect = (code: LanguageCode) => {
    setSelected(code);
    setLanguage(code);
  };

  const handleContinue = async () => {
    setSaving(true);
    setError(null);
    try {
      const trimmedName = fullName.trim();
      if (trimmedName && user && trimmedName !== user.full_name) {
        await apiRequest('/api/profile/me', {
          method: 'PATCH',
          body: JSON.stringify({
            full_name: trimmedName,
            preferred_language: selected,
          }),
        });
        await refreshUser();
      }
      await updateLanguagePreference(selected, true);
      navigate('/dashboard', { replace: true });
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell variant="public">
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <Card padding="lg">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-soft text-emerald-brand">
              <Globe2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
              {t.auth.onboardingTitle}
            </h1>
            <p className="mx-auto mt-2 max-w-xl text-sm text-ink-secondary">
              {t.auth.onboardingSubtitle}
            </p>
          </div>

          {error && (
            <Alert tone="error" className="mb-6">
              {error}
            </Alert>
          )}

          {/* 13-Language Selection Grid (Reference Panel Style) */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SUPPORTED_LANGUAGES.map((lang) => {
              const active = lang.code === selected;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleSelect(lang.code)}
                  dir={lang.dir}
                  lang={lang.code}
                  className={`flex items-start justify-between gap-2 rounded-2xl border p-4 text-start transition-all ${
                    active
                      ? 'border-emerald-brand bg-mint-soft ring-2 ring-emerald-brand/15'
                      : 'border-[#E3E6E1] bg-white hover:border-emerald-brand/40 hover:bg-ivory-paper'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-base font-extrabold text-ink-primary">{lang.nativeName}</p>
                    <p className="text-xs font-semibold text-ink-muted">
                      {lang.englishName}
                      {lang.dir === 'rtl' ? ' • RTL' : ''}
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                      {lang.sampleGreeting}
                    </p>
                  </div>
                  {active && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-brand text-white">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Optional Profile Name Setup */}
          <div className="mt-7 rounded-2xl border border-[#E3E6E1] bg-ivory-paper p-4 sm:p-5">
            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <Input
                label={t.auth.fullName}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Rahul Verma"
              />
              <Button
                size="lg"
                loading={saving}
                onClick={handleContinue}
                icon={<ArrowRight className="h-4 w-4 rtl:rotate-180" />}
              >
                {t.auth.continueBtn}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </AppShell>
  );
};
