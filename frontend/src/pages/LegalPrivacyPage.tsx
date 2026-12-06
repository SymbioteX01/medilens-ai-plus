import React from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Card } from '../components/ui/Primitives';

export const LegalPrivacyPage: React.FC = () => {
  const { t } = useLanguage();

  return (
    <AppShell headerTitle={t.nav.privacy}>
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-2">
          <h1 className="text-3xl font-extrabold text-ink-primary">{t.nav.privacy}</h1>
          <p className="text-sm text-ink-secondary">{t.brand.tagline}</p>
        </div>

        <Alert tone="warning" title={t.nav.safety}>
          {t.brand.disclaimerBanner}
        </Alert>

        <Card className="space-y-4 text-sm leading-relaxed text-ink-secondary">
          <div className="flex items-center gap-2 text-base font-bold text-ink-primary">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2>Data Protection & Access Control</h2>
          </div>
          <p>
            Every medical report, extracted measurement, explanation, and AI conversation is tied
            directly to your authenticated account. Backend endpoints enforce user ownership checks
            and database Row Level Security policies.
          </p>
          <p>
            Uploaded report files are stored in private storage and accessed only through
            authenticated endpoints—never via unauthenticated public file links.
          </p>
        </Card>

        <Card className="space-y-4 text-sm leading-relaxed text-ink-secondary">
          <div className="flex items-center gap-2 text-base font-bold text-ink-primary">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2>Responsible Medical AI Commitments</h2>
          </div>
          <ul className="list-disc space-y-2 ps-5">
            <li>{t.landing.safetyPoint1}</li>
            <li>{t.landing.safetyPoint2}</li>
            <li>{t.landing.safetyPoint3}</li>
            <li>{t.landing.safetyPoint4}</li>
          </ul>
        </Card>
      </div>
    </AppShell>
  );
};
