import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { MediLensLogo } from '../illustrations/IndianHealthIllustrations';

export const Footer: React.FC = () => {
  const { t } = useLanguage();

  return (
    <footer className="border-t border-[#E3E6E1] bg-ivory-soft">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-3">
          <div className="space-y-3">
            <MediLensLogo />
            <p className="text-sm text-ink-secondary">{t.brand.tagline}</p>
            <p className="text-xs font-semibold text-teal-deep">{t.brand.corePromise}</p>
          </div>

          <div className="space-y-2 text-sm">
            <p className="font-bold text-ink-primary">{t.nav.home}</p>
            <ul className="space-y-1.5 text-ink-secondary">
              <li>
                <a href="/#how-it-works" className="hover:text-emerald-brand">
                  {t.nav.howItWorks}
                </a>
              </li>
              <li>
                <a href="/#features" className="hover:text-emerald-brand">
                  {t.nav.features}
                </a>
              </li>
              <li>
                <a href="/#languages" className="hover:text-emerald-brand">
                  {t.nav.languages}
                </a>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-emerald-brand">
                  {t.nav.privacy}
                </Link>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-[#E3E6E1] bg-white p-4 text-xs text-ink-secondary leading-relaxed shadow-card">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-teal-deep">
              <ShieldCheck className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
              <span>{t.nav.safety}</span>
            </div>
            <p>{t.brand.disclaimerBanner}</p>
          </div>
        </div>

        <div className="mt-8 border-t border-[#E3E6E1] pt-6 text-xs text-ink-muted">
          {t.landing.footerLegal}
        </div>
      </div>
    </footer>
  );
};
