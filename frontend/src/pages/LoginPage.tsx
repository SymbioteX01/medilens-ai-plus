import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { ApiError } from '../services/apiClient';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Button, Card, Input } from '../components/ui/Primitives';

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
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t.auth.errInvalidEmail);
      return;
    }
    if (!password) {
      setError(t.auth.errPasswordShort);
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      if (!user.onboarding_completed) {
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
    <AppShell>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-16">
        <Card padding="lg">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-tint text-teal-deep">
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
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              required
            />

            <Input
              label={t.auth.password}
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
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
                className="text-xs font-semibold text-teal-deep hover:underline"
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
            <Link to="/register" className="font-bold text-teal-deep hover:underline">
              {t.auth.signUpBtn}
            </Link>
          </p>
        </Card>
      </div>
    </AppShell>
  );
};
