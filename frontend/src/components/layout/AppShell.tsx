import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  Bell,
  BookOpen,
  FileText,
  HeartHandshake,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Settings,
  ShieldAlert,
  UploadCloud,
  User,
  X,
} from 'lucide-react';
import { Navbar } from './Navbar';
import { Footer } from './Footer';
import { LanguageSelector } from './LanguageSelector';
import { MediLensLogo } from '../illustrations/IndianHealthIllustrations';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { LANGUAGE_MAP } from '../../i18n';

interface AppShellProps {
  children: React.ReactNode;
  showDisclaimerStrip?: boolean;
  /** Optional layout variant: 'auto' uses sidebar workspace when authenticated on app routes */
  variant?: 'auto' | 'public';
  /** Optional header title/subtitle shown in the authenticated top bar */
  headerTitle?: string;
  headerSubtitle?: string;
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  showDisclaimerStrip = true,
  variant = 'auto',
  headerTitle,
  headerSubtitle,
}) => {
  const { t, language } = useLanguage();
  const { isAuthenticated, user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // Close mobile drawer when route changes
  useEffect(() => {
    setDrawerOpen(false);
    setNotifOpen(false);
  }, [location.pathname, location.search]);

  // Allow Escape key to dismiss mobile drawer and notification popover
  useEffect(() => {
    if (!drawerOpen && !notifOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, notifOpen]);

  // Apply persisted accessibility text scale if chosen in Settings
  useEffect(() => {
    const scale = localStorage.getItem('medilens_text_scale');
    if (scale === 'large') {
      document.documentElement.setAttribute('data-text-scale', 'large');
    } else {
      document.documentElement.removeAttribute('data-text-scale');
    }
  }, []);

  const isPublicRoute =
    variant === 'public' ||
    !isAuthenticated ||
    location.pathname === '/' ||
    location.pathname === '/login' ||
    location.pathname === '/register' ||
    location.pathname === '/forgot-password' ||
    location.pathname === '/reset-password' ||
    location.pathname.startsWith('/onboarding');

  const navItems = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const modeParam = params.get('mode');
    const companionParam = params.get('companion');

    return [
      {
        to: '/dashboard',
        label: t.nav.dashboard,
        icon: LayoutDashboard,
        active: location.pathname === '/dashboard',
      },
      {
        to: '/reports',
        label: t.dashboard.recentReports,
        icon: FileText,
        active:
          location.pathname === '/reports' ||
          (location.pathname.startsWith('/reports/') && location.pathname !== '/reports/upload'),
      },
      {
        to: '/reports/upload',
        label: t.nav.uploadReport,
        icon: UploadCloud,
        active: location.pathname === '/reports/upload',
      },
      {
        to: '/progress',
        label: t.trends.pageTitle,
        icon: Activity,
        active: location.pathname === '/progress' || location.pathname === '/trends',
      },
      {
        to: '/evidence',
        label: t.evidence.navTitle,
        icon: BookOpen,
        active: location.pathname === '/evidence',
      },
      {
        to: '/assistant?companion=history',
        label: t.voice.modeHealthCompanion,
        icon: HeartHandshake,
        active: location.pathname === '/assistant' && companionParam === 'history' && modeParam !== 'voice',
      },
      {
        to: '/assistant',
        label: t.nav.assistant,
        icon: MessageSquare,
        active: location.pathname === '/assistant' && companionParam !== 'history' && modeParam !== 'voice',
      },
      {
        to: '/assistant?mode=voice',
        label: t.voice.tabVoice,
        icon: Mic,
        active: location.pathname === '/assistant' && modeParam === 'voice',
      },
      {
        to: '/profile',
        label: t.nav.profile,
        icon: Settings,
        active: location.pathname === '/profile',
      },
    ];
  }, [location.pathname, location.search, t]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (isPublicRoute) {
    return (
      <div className="flex min-h-screen flex-col bg-ivory-paper text-ink-primary">
        <Navbar />
        {showDisclaimerStrip && (
          <div className="border-b border-saffron/30 bg-saffron-soft/80 px-4 py-2 text-center text-xs font-medium text-ink-primary">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-saffron-dark" aria-hidden="true" />
              <span>{t.brand.disclaimerShort}</span>
            </span>
          </div>
        )}
        <main className="flex-1">{children}</main>
        <Footer />
      </div>
    );
  }

  const langMeta = LANGUAGE_MAP[language];
  const userInitials = (user?.full_name || 'M')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-1">
          <Link to="/dashboard" className="shrink-0">
            <MediLensLogo size={36} subtitle={t.brand.name} />
          </Link>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="rounded-xl p-1.5 text-ink-muted hover:bg-ivory-soft lg:hidden"
            aria-label={t.common.close}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to + item.label}
                to={item.to}
                aria-current={item.active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                  item.active
                    ? 'bg-emerald-brand text-white shadow-sm'
                    : 'text-ink-secondary hover:bg-mint-soft/55 hover:text-teal-deep'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${item.active ? 'text-white' : 'text-teal-deep'}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 break-words leading-snug">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[#E3E6E1] pt-4">
        <Link
          to="/privacy"
          className="flex items-start gap-2.5 rounded-xl border border-mint-border bg-mint-soft/55 p-3 text-xs text-ink-secondary transition-colors hover:border-emerald-brand/40"
        >
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-brand" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-bold text-teal-deep">{t.nav.privacy}</p>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink-secondary">
              {t.brand.disclaimerShort}
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink-secondary transition-colors hover:bg-terracotta-soft/60 hover:text-terracotta-dark"
        >
          <LogOut className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          <span>{t.nav.logout}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-ivory-paper text-ink-primary">
      {/* Desktop Sticky Sidebar (automatically mirrored for RTL) */}
      <aside className="hidden w-64 shrink-0 border-e border-[#E3E6E1] bg-white lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto">
        {SidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {drawerOpen && (
        <div
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Primary navigation"
          className="fixed inset-0 z-50 flex lg:hidden"
        >
          <div
            className="fixed inset-0 bg-ink-primary/40 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] border-e border-[#E3E6E1] bg-white shadow-elevated">
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-30 border-b border-[#E3E6E1] bg-ivory-paper/95 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#CFD6CF] bg-white text-ink-primary hover:border-emerald-brand lg:hidden"
                aria-label="Open navigation menu"
                aria-expanded={drawerOpen}
                aria-controls="mobile-nav-drawer"
              >
                <Menu className="h-5 w-5" />
              </button>
              <Link to="/dashboard" className="shrink-0 lg:hidden">
                <MediLensLogo size={32} showText={false} />
              </Link>
              {headerTitle ? (
                <div className="hidden min-w-0 sm:block">
                  <p className="truncate text-sm font-extrabold text-ink-primary">{headerTitle}</p>
                  {headerSubtitle && (
                    <p className="truncate text-xs text-ink-muted">{headerSubtitle}</p>
                  )}
                </div>
              ) : (
                <div className="hidden items-center gap-2 sm:flex">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-mint-border bg-mint-soft/75 px-3 py-1 text-xs font-semibold text-teal-deep">
                    {langMeta.nativeName}
                    {langMeta.dir === 'rtl' ? ' • RTL' : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <LanguageSelector compact />

              {/* Notification Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#CFD6CF] bg-white text-ink-secondary transition-colors hover:border-emerald-brand hover:text-teal-deep"
                  aria-label="Notifications and safety status"
                  aria-expanded={notifOpen}
                >
                  <Bell className="h-4 w-4" />
                </button>
                {notifOpen && (
                  <div className="absolute end-0 z-40 mt-2 w-72 rounded-2xl border border-[#E3E6E1] bg-white p-4 shadow-elevated">
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-ink-muted">
                        {t.nav.safety}
                      </p>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="rounded-lg p-1 text-ink-muted hover:bg-ivory-soft"
                        aria-label={t.common.close}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      {t.brand.disclaimerBanner}
                    </p>
                    <div className="mt-3 flex items-center justify-between border-t border-[#E3E6E1] pt-2.5 text-xs">
                      <Link
                        to="/privacy"
                        onClick={() => setNotifOpen(false)}
                        className="font-bold text-emerald-brand hover:underline"
                      >
                        {t.nav.privacy}
                      </Link>
                      <Link
                        to="/profile"
                        onClick={() => setNotifOpen(false)}
                        className="font-semibold text-ink-secondary hover:text-ink-primary"
                      >
                        {t.nav.profile}
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Profile Avatar Pill */}
              <Link
                to="/profile"
                className="inline-flex h-10 items-center gap-2 rounded-full border border-[#CFD6CF] bg-white ps-1.5 pe-3 text-xs font-bold text-ink-primary transition-colors hover:border-emerald-brand"
                aria-label={t.nav.profile}
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-mint-soft text-xs font-extrabold text-teal-deep">
                  {userInitials || <User className="h-3.5 w-3.5" />}
                </span>
                <span className="hidden max-w-[110px] truncate sm:inline">
                  {user?.full_name || t.nav.profile}
                </span>
              </Link>
            </div>
          </div>

          {showDisclaimerStrip && (
            <div className="border-t border-saffron/25 bg-saffron-soft/75 px-4 py-1.5 text-center text-[11px] sm:text-xs font-medium text-ink-primary">
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-saffron-dark" aria-hidden="true" />
                <span>{t.brand.disclaimerShort}</span>
              </span>
            </div>
          )}
        </header>

        <main className="flex-1 pb-24 lg:pb-10">{children}</main>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Quick mobile navigation"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#E3E6E1] bg-white/95 px-1 py-1.5 backdrop-blur-md lg:hidden"
        >
          {[
            { to: '/dashboard', label: t.nav.dashboard, icon: LayoutDashboard, active: location.pathname === '/dashboard' },
            { to: '/reports', label: t.dashboard.totalReports, icon: FileText, active: location.pathname === '/reports' },
            { to: '/reports/upload', label: t.nav.uploadReport, icon: UploadCloud, active: location.pathname === '/reports/upload', accent: true },
            { to: '/progress', label: t.nav.progress, icon: Activity, active: location.pathname === '/progress' || location.pathname === '/trends' },
            { to: '/assistant', label: t.nav.assistant, icon: MessageSquare, active: location.pathname === '/assistant' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold transition-colors ${
                  item.accent
                    ? 'text-emerald-brand'
                    : item.active
                    ? 'text-teal-deep'
                    : 'text-ink-muted'
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${
                    item.accent
                      ? 'bg-emerald-brand text-white shadow-sm'
                      : item.active
                      ? 'bg-mint-soft text-emerald-brand'
                      : ''
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
