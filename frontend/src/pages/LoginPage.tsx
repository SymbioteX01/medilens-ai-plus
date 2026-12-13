import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError } from '../services/apiClient';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Badge, Button, Card, Input } from '../components/ui/Primitives';
import { MediLensLogo } from '../components/illustrations/IndianHealthIllustrations';

export const LoginPage: React.FC = () => {
  const { t } = useLanguage();
  const { login, user, isAuthenticated, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const rawFrom = (location.state as { from?: string } | null)?.from;
  const redirectTo = rawFrom && rawFrom !== '/login' ? rawFrom : '/dashboard';
  const notice = (location.state as { notice?: string } | null)?.notice;

  useEffect(() => {
    if (isLoading || !isAuthenticated || !user) return;
    const target = !user.onboarding_completed ? '/onboarding/language' : redirectTo;
    if (location.pathname !== target) {
      navigate(target, { replace: true });
    }
  }, [isLoading, isAuthenticated, user, navigate, redirectTo, location.pathname]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEmailError(null);
    setPasswordError(null);

    const invalidEmail = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    const missingPassword = !password;
    if (invalidEmail || missingPassword) {
      if (invalidEmail) setEmailError(t.auth.errInvalidEmail);
      if (missingPassword) setPasswordError(t.auth.errPasswordShort);
      return;
    }

    setSubmitting(true);
    try {
      const loggedIn = await login(email.trim(), password);
      if (!loggedIn.onboarding_completed) {
        navigate('/onboarding/language', { replace: true });
      } else {
        navigate(redirectTo, { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(t.auth.errAuthFailed);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell variant="public">
      <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_440px] lg:py-16">
        {/* Trust Side Panel */}
        <div className="hidden space-y-6 rounded-3xl border border-mint-border bg-mint-soft/60 p-8 lg:block">
          <MediLensLogo />
          <div className="space-y-2">
            <Badge tone="teal">{t.nav.safety}</Badge>
            <h2 className="text-2xl font-extrabold text-ink-primary">{t.brand.corePromise}</h2>
            <p className="text-sm leading-relaxed text-ink-secondary">{t.brand.tagline}</p>
          </div>
          <ul className="space-y-3 text-sm text-ink-primary">
            {[t.landing.trustPill1, t.landing.trustPill2, t.landing.trustPill3].map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2 rounded-2xl border border-[#E3E6E1] bg-white/90 p-3.5 text-xs text-ink-secondary">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
            <span>{t.brand.disclaimerShort}</span>
          </div>
        </div>

        {/* Auth Form Card */}
        <Card padding="lg" className="mx-auto w-full max-w-md">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-soft text-emerald-brand">
              <Lock className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold text-ink-primary">{t.auth.welcomeBack}</h1>
            <p className="mt-1.5 text-sm text-ink-secondary">{t.auth.loginSubtitle}</p>
          </div>

          {error && (
            <Alert tone="error" className="mb-5">
              {error}
            </Alert>
          )}

          {notice && !error && (
            <Alert tone="success" className="mb-5">
              {notice}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Input
              label={t.auth.email}
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              error={emailError}
              onChange={(e) => {
                setEmail(e.target.value);
                if (emailError) setEmailError(null);
                if (error) setError(null);
              }}
              placeholder="name@example.com"
              required
            />

            <Input
              label={t.auth.password}
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              value={password}
              error={passwordError}
              onChange={(e) => {
                setPassword(e.target.value);
                if (passwordError) setPasswordError(null);
                if (error) setError(null);
              }}
              required
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="rounded-md p-1 text-ink-muted hover:text-ink-primary"
                  aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />

            <div className="flex justify-end">
              <Link
                to="/forgot-password"
                className="text-xs font-semibold text-emerald-brand hover:underline"
              >
                {t.auth.forgotPassword}
              </Link>
            </div>

            <Button type="submit" loading={submitting} className="w-full" size="lg">
              {t.auth.signInBtn}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-secondary">
            {t.auth.noAccount}{' '}
            <Link to="/register" className="font-bold text-emerald-brand hover:underline">
              {t.auth.signUpBtn}
            </Link>
          </p>
        </Card>
      </div>
    </AppShell>
  );
};
