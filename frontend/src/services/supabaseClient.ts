import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase requires this exact URL to be present in
 * Authentication → URL Configuration → Redirect URLs.
 */
export const RESET_PASSWORD_REDIRECT_URL =
  'https://arya-hazel-tau.vercel.app/reset-password';

const RESET_PASSWORD_PATH = '/reset-password';
const SUPABASE_AUTH_STORAGE_KEY = 'medilens-supabase-auth';
const PASSWORD_RECOVERY_INTENT_KEY = 'medilens-password-recovery-intent';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabasePublicKey =
  (
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
  )?.trim() ?? '';

const isPlaceholder = (value: string) =>
  !value || value.includes('YOUR_PROJECT_REF') || value.includes('YOUR_SUPABASE');

export const isSupabaseConfigured = !isPlaceholder(supabaseUrl) && !isPlaceholder(supabasePublicKey);

function normalizePath(pathname: string): string {
  const normalized = pathname.replace(/\/+$/, '');
  return normalized || '/';
}

function readInitialRecoveryContext(): {
  isRecoveryRedirect: boolean;
  hasAuthError: boolean;
} {
  if (typeof window === 'undefined') {
    return { isRecoveryRedirect: false, hasAuthError: false };
  }

  const url = new URL(window.location.href);
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const read = (key: string) => hash.get(key) ?? query.get(key);
  const onResetRoute = normalizePath(url.pathname) === RESET_PASSWORD_PATH;

  if (!onResetRoute) {
    return { isRecoveryRedirect: false, hasAuthError: false };
  }

  const type = read('type');
  const hasError = Boolean(read('error') || read('error_code') || read('error_description'));
  const hasImplicitTokens = Boolean(hash.get('access_token') && hash.get('refresh_token'));
  const hasRecoveryTokenHash = Boolean(query.get('token_hash')) && type === 'recovery';

  return {
    isRecoveryRedirect:
      type === 'recovery' || hasImplicitTokens || hasRecoveryTokenHash,
    hasAuthError: hasError,
  };
}

/**
 * Captured before the Supabase client initializes, because the client removes
 * recovery tokens from the URL hash as part of its session bootstrap.
 */
export const initialRecoveryContext = readInitialRecoveryContext();

export function hasPasswordRecoveryIntent(): boolean {
  try {
    return sessionStorage.getItem(PASSWORD_RECOVERY_INTENT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPasswordRecoveryIntent(): void {
  try {
    sessionStorage.setItem(PASSWORD_RECOVERY_INTENT_KEY, '1');
  } catch {
    // Storage can be unavailable in privacy-restricted browsers.
  }
}

export function clearPasswordRecoveryIntent(): void {
  try {
    sessionStorage.removeItem(PASSWORD_RECOVERY_INTENT_KEY);
  } catch {
    // Storage can be unavailable in privacy-restricted browsers.
  }
}

if (initialRecoveryContext.isRecoveryRedirect) {
  setPasswordRecoveryIntent();
}

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublicKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        flowType: 'implicit',
        storageKey: SUPABASE_AUTH_STORAGE_KEY,
        // Only process auth callbacks on the dedicated reset route so normal
        // signup, email verification, and app sessions keep their existing flow.
        detectSessionInUrl: (url, params) => {
          if (normalizePath(url.pathname) !== RESET_PASSWORD_PATH) {
            return false;
          }
          return Boolean(
            params.access_token ||
              params.code ||
              params.error ||
              params.error_code ||
              params.error_description,
          );
        },
      },
    })
  : null;
