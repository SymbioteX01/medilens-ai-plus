import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from '../App';

const mocks = vi.hoisted(() => {
  const getSession = vi.fn();
  const onAuthStateChange = vi.fn();
  const updateUser = vi.fn();
  const signOut = vi.fn();
  const verifyOtp = vi.fn();
  const resetPasswordForEmail = vi.fn();

  return {
    getSession,
    onAuthStateChange,
    updateUser,
    signOut,
    verifyOtp,
    resetPasswordForEmail,
    initialRecoveryContext: {
      isRecoveryRedirect: false,
      hasAuthError: false,
    },
    hasRecoveryIntent: false,
  };
});

vi.mock('../services/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      onAuthStateChange: mocks.onAuthStateChange,
      updateUser: mocks.updateUser,
      signOut: mocks.signOut,
      verifyOtp: mocks.verifyOtp,
      resetPasswordForEmail: mocks.resetPasswordForEmail,
    },
  },
  isSupabaseConfigured: true,
  RESET_PASSWORD_REDIRECT_URL: 'https://arya-hazel-tau.vercel.app/reset-password',
  initialRecoveryContext: mocks.initialRecoveryContext,
  hasPasswordRecoveryIntent: () => mocks.hasRecoveryIntent,
  setPasswordRecoveryIntent: vi.fn(),
  clearPasswordRecoveryIntent: vi.fn(),
}));

const recoverySession = {
  access_token: 'recovery-access-token',
  refresh_token: 'recovery-refresh-token',
  user: { id: 'user-1' },
};

describe('password reset flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();

    mocks.initialRecoveryContext.isRecoveryRedirect = false;
    mocks.initialRecoveryContext.hasAuthError = false;
    mocks.hasRecoveryIntent = false;

    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mocks.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mocks.updateUser.mockResolvedValue({ data: { user: null }, error: null });
    mocks.signOut.mockResolvedValue({ error: null });
    mocks.verifyOtp.mockResolvedValue({ data: { session: null, user: null }, error: null });
    mocks.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });

    window.history.replaceState({}, '', '/');
  });

  it('requests the production reset callback URL from Forgot Password', async () => {
    window.history.replaceState({}, '', '/forgot-password');
    render(<App />);

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'member@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Recovery Link/i }));

    expect(await screen.findByText(/recovery instructions have been sent/i)).toBeInTheDocument();
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith('member@example.com', {
      redirectTo: 'https://arya-hazel-tau.vercel.app/reset-password',
    });
  });

  it('shows a graceful invalid-link state when no recovery session exists', async () => {
    window.history.replaceState({}, '', '/reset-password');
    render(<App />);

    expect(await screen.findByText(/reset link is invalid or has expired/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/New Password/i)).not.toBeInTheDocument();
  });

  it('blocks submission when the passwords do not match', async () => {
    mocks.initialRecoveryContext.isRecoveryRedirect = true;
    mocks.getSession.mockResolvedValue({ data: { session: recoverySession }, error: null });
    window.history.replaceState({}, '', '/reset-password');
    render(<App />);

    fireEvent.change(await screen.findByLabelText(/New Password/i), {
      target: { value: 'StrongPass!123' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'DifferentPass!123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    expect(await screen.findByText(/Passwords do not match/i)).toBeInTheDocument();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it('updates the password through Supabase and shows success', async () => {
    mocks.initialRecoveryContext.isRecoveryRedirect = true;
    mocks.getSession.mockResolvedValue({ data: { session: recoverySession }, error: null });
    window.history.replaceState({}, '', '/reset-password');
    render(<App />);

    fireEvent.change(await screen.findByLabelText(/New Password/i), {
      target: { value: 'StrongPass!123' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'StrongPass!123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    expect(await screen.findByText(/Your password has been updated/i)).toBeInTheDocument();
    expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'StrongPass!123' });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});
