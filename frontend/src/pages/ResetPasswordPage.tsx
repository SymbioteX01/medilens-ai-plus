import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Loader2, ShieldCheck } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import {
  clearPasswordRecoveryIntent,
  hasPasswordRecoveryIntent,
  initialRecoveryContext,
  isSupabaseConfigured,
  setPasswordRecoveryIntent,
  supabase,
} from '../services/supabaseClient';
import { apiRequest, ApiError } from '../services/apiClient';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Button, Card, Input } from '../components/ui/Primitives';

type ResetStatus = 'checking' | 'ready' | 'invalid' | 'unavailable';

interface FieldErrors {
  password?: string;
  confirmPassword?: string;
}

let tokenHashVerification: { tokenHash: string; promise: Promise<boolean> } | null = null;

function verifyRecoveryTokenHash(tokenHash: string): Promise<boolean> {
  if (!supabase) return Promise.resolve(false);
  if (tokenHashVerification?.tokenHash === tokenHash) {
    return tokenHashVerification.promise;
  }
  const promise = supabase.auth
    .verifyOtp({ token_hash: tokenHash, type: 'recovery' })
    .then(({ error }) => !error)
    .catch(() => false);
  tokenHashVerification = { tokenHash, promise };
  return promise;
}

function removeRecoveryParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.hash = '';
  ['code', 'token_hash', 'type', 'error', 'error_code', 'error_description'].forEach((key) => {
    url.searchParams.delete(key);
  });
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
}

export const ResetPasswordPage: React.FC = () => {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tokenHash = searchParams.get('token_hash');
  const hashAccessToken =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.hash.replace(/^#/, '')).get('access_token')
      : null;
  const backendRecoveryToken =
    hashAccessToken || searchParams.get('token') || searchParams.get('access_token') || '';

  const [status, setStatus] = useState<ResetStatus>('checking');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      if (backendRecoveryToken) {
        setStatus('ready');
      } else {
        setStatus('unavailable');
      }
      return;
    }

    const client = supabase;
    const recoveryIntent =
      initialRecoveryContext.isRecoveryRedirect ||
      hasPasswordRecoveryIntent() ||
      Boolean(tokenHash);

    if (initialRecoveryContext.hasAuthError) {
      clearPasswordRecoveryIntent();
      removeRecoveryParamsFromUrl();
      setStatus('invalid');
      return;
    }

    if (recoveryIntent) {
      setPasswordRecoveryIntent();
    }

    let active = true;
    const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' && session) {
        setPasswordRecoveryIntent();
        setStatus('ready');
      }
    });

    const resolveRecoverySession = async () => {
      try {
        if (tokenHash) {
          const verified = await verifyRecoveryTokenHash(tokenHash);
          if (!active) return;
          if (!verified) {
            clearPasswordRecoveryIntent();
            removeRecoveryParamsFromUrl();
            setStatus('invalid');
            return;
          }
          removeRecoveryParamsFromUrl();
          setPasswordRecoveryIntent();
          setStatus('ready');
          return;
        }

        const { data } = await client.auth.getSession();
        if (!active) return;

        if (data.session && recoveryIntent) {
          setStatus('ready');
          return;
        }

        clearPasswordRecoveryIntent();
        removeRecoveryParamsFromUrl();
        setStatus('invalid');
      } catch {
        if (!active) return;
        setStatus('unavailable');
      }
    };

    void resolveRecoverySession();

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [tokenHash, backendRecoveryToken]);

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => {
      navigate('/login', {
        replace: true,
        state: { notice: t.auth.passwordUpdated },
      });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [success, navigate, t.auth.passwordUpdated]);

  const validateForm = (): boolean => {
    const errors: FieldErrors = {};
    if (newPassword.length < 8) {
      errors.password = t.auth.errPasswordShort;
    }
    if (confirmPassword !== newPassword) {
      errors.confirmPassword = t.auth.errPasswordMismatch;
    }
    setFieldErrors(errors);
    return !errors.password && !errors.confirmPassword;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const client = supabase;
    if (status !== 'ready') return;
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      if (client && isSupabaseConfigured) {
        const { error: updateError } = await client.auth.updateUser({
          password: newPassword,
        });

        if (updateError) {
          const message = updateError.message || t.common.errorGeneric;
          if (
            updateError.name === 'AuthSessionMissingError' ||
            /session|jwt|refresh token|not authenticated|expired/i.test(message)
          ) {
            clearPasswordRecoveryIntent();
            setStatus('invalid');
          } else {
            setFormError(message);
          }
          return;
        }

        clearPasswordRecoveryIntent();
        try {
          await client.auth.signOut({ scope: 'local' });
        } catch {
          // The password was updated; clearing the local session is best-effort.
        }
        setSuccess(true);
      } else if (backendRecoveryToken) {
        await apiRequest('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: backendRecoveryToken, new_password: newPassword }),
        });
        removeRecoveryParamsFromUrl();
        setSuccess(true);
      } else {
        setStatus('invalid');
      }
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : t.common.errorGeneric);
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
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-extrabold text-ink-primary">{t.auth.resetPassword}</h1>
            <p className="mt-1.5 text-sm text-ink-secondary">{t.auth.resetSubtitle}</p>
          </div>

          {status === 'checking' && (
            <div
              className="flex flex-col items-center gap-3 py-6 text-sm text-ink-secondary"
              role="status"
            >
              <Loader2 className="h-6 w-6 animate-spin text-emerald-brand" aria-hidden="true" />
              <p>{t.common.loading}</p>
            </div>
          )}

          {status === 'unavailable' && (
            <div className="space-y-4">
              <Alert tone="error">{t.auth.recoveryUnavailable}</Alert>
              <Link to="/login" className="block">
                <Button className="w-full" size="lg">
                  {t.auth.signInBtn}
                </Button>
              </Link>
            </div>
          )}

          {status === 'invalid' && (
            <div className="space-y-4">
              <Alert tone="error">{t.auth.resetLinkInvalid}</Alert>
              <Link to="/forgot-password" className="block">
                <Button className="w-full" size="lg">
                  {t.auth.sendResetLink}
                </Button>
              </Link>
              <p className="text-center text-sm">
                <Link to="/login" className="font-semibold text-emerald-brand hover:underline">
                  {t.auth.signInBtn}
                </Link>
              </p>
            </div>
          )}

          {status === 'ready' && success && (
            <div className="space-y-4">
              <Alert tone="success">{t.auth.passwordUpdated}</Alert>
              <Link
                to="/login"
                state={{ notice: t.auth.passwordUpdated }}
                className="block"
              >
                <Button className="w-full" size="lg">
                  {t.auth.signInBtn}
                </Button>
              </Link>
            </div>
          )}

          {status === 'ready' && !success && (
            <>
              {formError && (
                <Alert tone="error" className="mb-4">
                  {formError}
                </Alert>
              )}
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <Input
                  label={t.auth.newPassword}
                  type={showPassword ? 'text' : 'password'}
                  name="newPassword"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  required
                  hint={t.auth.errPasswordShort}
                  error={fieldErrors.password}
                  rightElement={
                    <button
                      type="button"
                      onClick={() => setShowPassword((visible) => !visible)}
                      className="rounded-md p-1 text-ink-muted hover:text-ink-primary"
                      aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  }
                />
                <Input
                  label={t.auth.confirmPassword}
                  type={showPassword ? 'text' : 'password'}
                  name="confirmPassword"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (fieldErrors.confirmPassword) {
                      setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }
                  }}
                  required
                  error={fieldErrors.confirmPassword}
                />
                <Button type="submit" loading={submitting} className="w-full" size="lg">
                  {t.auth.updatePassword}
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>
    </AppShell>
  );
};
