import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { useLanguage } from '../../context/LanguageContext';

export const AppShell: React.FC<{
  children: React.ReactNode;
  showDisclaimerStrip?: boolean;
}> = ({ children, showDisclaimerStrip = true }) => {
  const { t } = useLanguage();

  return (
    <div className="flex min-h-screen flex-col bg-ivory-paper text-ink-primary">
      <Navbar />
      {showDisclaimerStrip && (
        <div className="border-b border-saffron/25 bg-saffron-soft/75 px-4 py-2 text-center text-xs font-medium text-ink-primary">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-saffron-dark shrink-0" aria-hidden="true" />
            <span>{t.brand.disclaimerShort}</span>
          </span>
        </div>
      )}
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
};
