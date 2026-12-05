import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { LanguageCode } from '../i18n';
import { isSupportedLanguage } from '../i18n';
import { apiRequest, clearStoredTokens, getStoredToken, setStoredTokens } from '../services/apiClient';
import type { AuthSession, UserProfile } from '../types/api';
import { useLanguage } from './LanguageContext';

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (fullName: string, email: string, password: string, preferredLanguage: LanguageCode) => Promise<UserProfile>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateLanguagePreference: (lang: LanguageCode, onboardingCompleted?: boolean) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const { setLanguage } = useLanguage();

  const applyUser = useCallback(
    (profile: UserProfile | null) => {
      setUser(profile);
      if (profile && isSupportedLanguage(profile.preferred_language)) {
        setLanguage(profile.preferred_language);
      }
    },
    [setLanguage],
  );

  const refreshUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const profile = await apiRequest<UserProfile>('/api/profile/me');
      applyUser(profile);
    } catch {
      clearStoredTokens();
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, [applyUser]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const session = await apiRequest<AuthSession>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredTokens(session.access_token, session.refresh_token);
      applyUser(session.user);
      return session.user;
    },
    [applyUser],
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string, preferredLanguage: LanguageCode) => {
      const session = await apiRequest<AuthSession | { detail?: string; message?: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            full_name: fullName,
            email,
            password,
            preferred_language: preferredLanguage,
          }),
        },
      );
      if (!('access_token' in session) || !session.access_token) {
        const msg =
          ('detail' in session && session.detail) ||
          ('message' in session && session.message) ||
          'Account created. Please verify your email before signing in.';
        throw new Error(msg);
      }
      setStoredTokens(session.access_token, session.refresh_token);
      applyUser(session.user);
      return session.user;
    },
    [applyUser],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of network outcome
    } finally {
      clearStoredTokens();
      setUser(null);
    }
  }, []);

  const updateLanguagePreference = useCallback(
    async (lang: LanguageCode, onboardingCompleted?: boolean) => {
      setLanguage(lang);
      if (!getStoredToken()) return;
      const updated = await apiRequest<UserProfile>('/api/profile/language', {
        method: 'PATCH',
        body: JSON.stringify({
          preferred_language: lang,
          onboarding_completed: onboardingCompleted,
        }),
      });
      applyUser(updated);
    },
    [applyUser, setLanguage],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshUser,
        updateLanguagePreference,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
