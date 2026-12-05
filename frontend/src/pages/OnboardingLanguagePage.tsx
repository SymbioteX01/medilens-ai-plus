import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Globe2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Button, Card } from '../components/ui/Primitives';

export const OnboardingLanguagePage: React.FC = () => {
  const { t, language, setLanguage } = useLanguage();
  const { updateLanguagePreference } = useAuth();
  const navigate = useNavigate();

  const [selected, setSelected] = useState<LanguageCode>(language);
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
      await updateLanguagePreference(selected, true);
      navigate('/dashboard', { replace: true });
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
        <Card padding="lg">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-tint text-teal-deep">
              <Globe2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
              {t.auth.onboardingTitle}
            </h1>
            <p className="mt-2 text-sm text-ink-secondary">{t.auth.onboardingSubtitle}</p>
          </div>

          {error && (
            <Alert tone="error" className="mb-6">
              {error}
            </Alert>
          )}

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
                      ? 'border-teal-deep bg-teal-tint/65 ring-2 ring-teal-deep/20'
                      : 'border-[#DFD8C8] bg-white hover:border-teal-deep/40'
                  }`}
                >
                  <div>
                    <p className="text-base font-bold text-ink-primary">{lang.nativeName}</p>
                    <p className="text-xs font-medium text-ink-muted">
                      {lang.englishName}
                      {lang.dir === 'rtl' ? ' • RTL' : ''}
                    </p>
                    <p className="mt-1.5 text-xs text-ink-secondary">{lang.sampleGreeting}</p>
                  </div>
                  {active && (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-deep text-white">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-8 flex justify-end">
            <Button size="lg" loading={saving} onClick={handleContinue}>
              {t.auth.continueBtn}
            </Button>
          </div>
        </Card>
      </div>
    </AppShell>
  );
};
