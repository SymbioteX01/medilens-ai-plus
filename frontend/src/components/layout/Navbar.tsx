import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { MediLensLogo } from '../illustrations/IndianHealthIllustrations';
import { LanguageSelector } from './LanguageSelector';
import { Button } from '../ui/Primitives';

export const Navbar: React.FC = () => {
  const { t } = useLanguage();
  const { isAuthenticated, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const isLanding = location.pathname === '/';

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#E3E6E1] bg-ivory-paper/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link to={isAuthenticated ? '/dashboard' : '/'} className="shrink-0">
          <MediLensLogo />
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-6 md:flex" aria-label="Primary navigation">
          {isLanding && !isAuthenticated ? (
            <>
              <a
                href="#how-it-works"
                className="text-sm font-semibold text-ink-secondary transition-colors hover:text-emerald-brand"
              >
                {t.nav.howItWorks}
              </a>
              <a
                href="#features"
                className="text-sm font-semibold text-ink-secondary transition-colors hover:text-emerald-brand"
              >
                {t.nav.features}
              </a>
              <a
                href="#languages"
                className="text-sm font-semibold text-ink-secondary transition-colors hover:text-emerald-brand"
              >
                {t.nav.languages}
              </a>
              <a
                href="#safety"
                className="text-sm font-semibold text-ink-secondary transition-colors hover:text-emerald-brand"
              >
                {t.nav.safety}
              </a>
              <a
                href="#faq"
                className="text-sm font-semibold text-ink-secondary transition-colors hover:text-emerald-brand"
              >
                {t.nav.faq}
              </a>
            </>
          ) : isAuthenticated ? (
            <>
              <Link
                to="/dashboard"
                className={`text-sm font-semibold transition-colors ${
                  location.pathname === '/dashboard'
                    ? 'text-emerald-brand'
                    : 'text-ink-secondary hover:text-emerald-brand'
                }`}
              >
                {t.nav.dashboard}
              </Link>
              <Link
                to="/reports/upload"
                className={`text-sm font-semibold transition-colors ${
                  location.pathname === '/reports/upload'
                    ? 'text-emerald-brand'
                    : 'text-ink-secondary hover:text-emerald-brand'
                }`}
              >
                {t.nav.uploadReport}
              </Link>
              <Link
                to="/assistant"
                className={`text-sm font-semibold transition-colors ${
                  location.pathname === '/assistant'
                    ? 'text-emerald-brand'
                    : 'text-ink-secondary hover:text-emerald-brand'
                }`}
              >
                {t.nav.assistant}
              </Link>
              <Link
                to="/progress"
                className={`text-sm font-semibold transition-colors ${
                  location.pathname === '/progress' || location.pathname === '/trends'
                    ? 'text-emerald-brand'
                    : 'text-ink-secondary hover:text-emerald-brand'
                }`}
              >
                {t.nav.progress}
              </Link>
              <Link
                to="/profile"
                className={`text-sm font-semibold transition-colors ${
                  location.pathname === '/profile'
                    ? 'text-emerald-brand'
                    : 'text-ink-secondary hover:text-emerald-brand'
                }`}
              >
                {t.nav.profile}
              </Link>
            </>
          ) : (
            <Link
              to="/"
              className="text-sm font-semibold text-ink-secondary transition-colors hover:text-emerald-brand"
            >
              {t.nav.home}
            </Link>
          )}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <LanguageSelector compact />
          {isAuthenticated ? (
            <Button variant="outline" size="sm" onClick={handleLogout}>
              {t.nav.logout}
            </Button>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost" size="sm">
                  {t.nav.login}
                </Button>
              </Link>
              <Link to="/register">
                <Button variant="primary" size="sm">
                  {t.nav.getStarted}
                </Button>
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu toggle */}
        <div className="flex items-center gap-2 md:hidden">
          <LanguageSelector compact />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="rounded-xl border border-[#CFD6CF] bg-white p-2 text-ink-primary"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-[#E3E6E1] bg-white px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-2" aria-label="Mobile navigation">
            {isAuthenticated ? (
              <>
                <Link
                  to="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-primary hover:bg-mint-soft/50"
                >
                  {t.nav.dashboard}
                </Link>
                <Link
                  to="/reports/upload"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-primary hover:bg-mint-soft/50"
                >
                  {t.nav.uploadReport}
                </Link>
                <Link
                  to="/assistant"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-primary hover:bg-mint-soft/50"
                >
                  {t.nav.assistant}
                </Link>
                <Link
                  to="/progress"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-primary hover:bg-mint-soft/50"
                >
                  {t.nav.progress}
                </Link>
                <Link
                  to="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-primary hover:bg-mint-soft/50"
                >
                  {t.nav.profile}
                </Link>
                <Button variant="outline" onClick={handleLogout} className="mt-2 w-full">
                  {t.nav.logout}
                </Button>
              </>
            ) : (
              <>
                <Link
                  to="/"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-primary hover:bg-mint-soft/50"
                >
                  {t.nav.home}
                </Link>
                <Link
                  to="/privacy"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-xl px-3 py-2.5 text-sm font-semibold text-ink-primary hover:bg-mint-soft/50"
                >
                  {t.nav.privacy}
                </Link>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Link to="/login" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" className="w-full">
                      {t.nav.login}
                    </Button>
                  </Link>
                  <Link to="/register" onClick={() => setMobileOpen(false)}>
                    <Button variant="primary" className="w-full">
                      {t.nav.getStarted}
                    </Button>
                  </Link>
                </div>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
};
