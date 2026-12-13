import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, KeyRound } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import {
  isSupabaseConfigured,
  RESET_PASSWORD_REDIRECT_URL,
  supabase,
} from '../services/supabaseClient';
import { apiRequest, ApiError } from '../services/apiClient';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Button, Card, Input } from '../components/ui/Primitives';

export const ForgotPasswordPage: React.FC = () => {
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEmailError(null);
    setSentMessage(null);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError(t.auth.errInvalidEmail);
      return;
    }

    setSubmitting(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: RESET_PASSWORD_REDIRECT_URL,
        });
        if (resetError) {
          setError(resetError.message || t.common.errorGeneric);
          return;
        }
        setSentMessage(t.auth.resetEmailSent);
      } else {
        const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim() }),
        });
        setSentMessage(res.message || t.auth.resetEmailSent);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell variant="public">
      <div className="mx-auto max-w-md px-4 py-12 sm:py-16">
        <Card padding="lg">
          <div className="mb-6 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-mint-soft text-emerald-brand">
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold text-ink-primary">{t.auth.forgotPassword}</h1>
            <p className="mt-1.5 text-sm text-ink-secondary">{t.auth.forgotSubtitle}</p>
          </div>

          {error && (
            <Alert tone="error" className="mb-4">
              {error}
            </Alert>
          )}
          {sentMessage && (
            <Alert tone="success" className="mb-4">
              {sentMessage}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Input
              label={t.auth.email}
              name="email"
              type="email"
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
            <Button type="submit" loading={submitting} className="w-full" size="lg">
              {t.auth.sendResetLink}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-brand hover:underline"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              <span>{t.auth.signInBtn}</span>
            </Link>
          </p>
        </Card>
      </div>
    </AppShell>
  );
};
