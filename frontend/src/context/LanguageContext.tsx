import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getTranslations,
  isSupportedLanguage,
  LANGUAGE_MAP,
  type LanguageCode,
  type LanguageMeta,
  type TranslationDictionary,
} from '../i18n';

interface LanguageContextValue {
  language: LanguageCode;
  meta: LanguageMeta;
  t: TranslationDictionary;
  setLanguage: (lang: LanguageCode) => void;
}

const LANGUAGE_STORAGE_KEY = 'medilens_preferred_language';

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isSupportedLanguage(saved) ? saved : 'en';
  });

  const meta = LANGUAGE_MAP[language];
  const t = getTranslations(language);

  const setLanguage = useCallback((next: LanguageCode) => {
    setLanguageState(next);
    localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = meta.dir;
  }, [language, meta.dir]);

  return (
    <LanguageContext.Provider value={{ language, meta, t, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
