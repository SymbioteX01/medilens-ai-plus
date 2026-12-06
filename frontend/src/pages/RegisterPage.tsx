import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Eye, EyeOff, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../i18n';
import { ApiError } from '../services/apiClient';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Badge, Button, Card, Input, Select } from '../components/ui/Primitives';
import { MediLensLogo } from '../components/illustrations/IndianHealthIllustrations';

function evaluateStrength(pw: string): 'weak' | 'fair' | 'strong' {
  if (pw.length < 8) return 'weak';
  let score = 0;
  if (/[A-Z]/.test(pw)) score += 1;
  if (/[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score >= 4 && pw.length >= 10) return 'strong';
  if (score >= 3) return 'fair';
  return 'weak';
}

export const RegisterPage: React.FC = () => {
  const { t, language, setLanguage } = useLanguage();
  const { register } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedLang, setSelectedLang] = useState<LanguageCode>(language);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationMsg, setVerificationMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const strength = useMemo(() => evaluateStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerificationMsg(null);

    if (fullName.trim().length < 2) {
      setError(t.auth.errNameRequired);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t.auth.errInvalidEmail);
      return;
    }
    if (password.length < 8) {
      setError(t.auth.errPasswordShort);
      return;
    }
    if (password !== confirmPassword) {
      setError(t.auth.errPasswordMismatch);
      return;
    }

    setSubmitting(true);
    try {
      setLanguage(selectedLang);
      const outcome = await register(fullName.trim(), email.trim(), password, selectedLang);
      if (outcome.requiresEmailVerification) {
        setVerificationMsg(
          outcome.message ||
            'Account created! Please check your email inbox and click the confirmation link before signing in.',
        );
      } else {
        navigate('/onboarding/language', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.message) {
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
      <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_480px] lg:py-14">
        <div className="hidden space-y-6 rounded-3xl border border-mint-border bg-mint-soft/60 p-8 lg:block">
          <MediLensLogo />
          <div className="space-y-2">
            <Badge tone="teal">13 Languages • India</Badge>
            <h2 className="text-2xl font-extrabold text-ink-primary">{t.landing.languagesTitle}</h2>
            <p className="text-sm leading-relaxed text-ink-secondary">{t.landing.safetySubtitle}</p>
          </div>
          <ul className="space-y-3 text-sm text-ink-primary">
            {[t.landing.safetyPoint1, t.landing.safetyPoint2, t.landing.safetyPoint3].map(
              (item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ),
            )}
          </ul>
          <div className="flex items-center gap-2 rounded-2xl border border-[#E3E6E1] bg-white/90 p-3.5 text-xs text-ink-secondary">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
            <span>{t.dashboard.privacyCardDesc}</span>
          </div>
        </div>

        <Card padding="lg" className="mx-auto w-full max-w-lg">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-soft text-emerald-brand">
              <UserPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold text-ink-primary">{t.auth.createAccount}</h1>
            <p className="mt-1.5 text-sm text-ink-secondary">{t.auth.registerSubtitle}</p>
          </div>

          {error && (
            <Alert tone="error" className="mb-5">
              {error}
            </Alert>
          )}

          {verificationMsg ? (
            <div className="space-y-4">
              <Alert tone="success" title="Verify your email address">
                {verificationMsg}
              </Alert>
              <Link to="/login" className="block">
                <Button className="w-full" size="lg">
                  {t.auth.signInBtn}
                </Button>
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <Input
                label={t.auth.fullName}
                type="text"
                name="fullName"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Aarav Sharma"
                required
              />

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

              <Select
                id="reg-language"
                label={t.dashboard.preferredLanguage}
                value={selectedLang}
                onChange={(e) => {
                  const code = e.target.value as LanguageCode;
                  setSelectedLang(code);
                  setLanguage(code);
                }}
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.nativeName} — {l.englishName}
                  </option>
                ))}
              </Select>

              <div className="space-y-2">
                <Input
                  label={t.auth.password}
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="new-password"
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
                {password.length > 0 && (
                  <div className="space-y-1">
                    <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
                      <div
                        className={`h-1.5 rounded-full ${
                          strength === 'weak'
                            ? 'bg-terracotta'
                            : strength === 'fair'
                            ? 'bg-saffron'
                            : 'bg-emerald-brand'
                        }`}
                      />
                      <div
                        className={`h-1.5 rounded-full ${
                          strength === 'fair'
                            ? 'bg-saffron'
                            : strength === 'strong'
                            ? 'bg-emerald-brand'
                            : 'bg-ivory-warm'
                        }`}
                      />
                      <div
                        className={`h-1.5 rounded-full ${
                          strength === 'strong' ? 'bg-emerald-brand' : 'bg-ivory-warm'
                        }`}
                      />
                    </div>
                    <p className="text-xs text-ink-secondary">
                      <span className="font-semibold">{t.auth.passwordStrengthLabel}: </span>
                      {strength === 'weak'
                        ? t.auth.strengthWeak
                        : strength === 'fair'
                        ? t.auth.strengthFair
                        : t.auth.strengthStrong}
                    </p>
                  </div>
                )}
              </div>

              <Input
                label={t.auth.confirmPassword}
                type={showPassword ? 'text' : 'password'}
                name="confirmPassword"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />

              <Button type="submit" loading={submitting} className="w-full" size="lg">
                {t.auth.signUpBtn}
              </Button>
            </form>
          )}

          <p className="mt-6 text-center text-sm text-ink-secondary">
            {t.auth.haveAccount}{' '}
            <Link to="/login" className="font-bold text-emerald-brand hover:underline">
              {t.auth.signInBtn}
            </Link>
          </p>
        </Card>
      </div>
    </AppShell>
  );
};
