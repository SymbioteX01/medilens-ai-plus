import type { LanguageCode } from './languages';
import type { TranslationDictionary } from './types';
import { en } from './locales/en';
import { hi } from './locales/hi';
import { mr } from './locales/mr';
import { bn } from './locales/bn';
import { gu } from './locales/gu';
import { kn } from './locales/kn';
import { ml } from './locales/ml';
import { or } from './locales/or';
import { pa } from './locales/pa';
import { ta } from './locales/ta';
import { te } from './locales/te';
import { ur } from './locales/ur';
import { as } from './locales/as';

export const TRANSLATIONS: Record<LanguageCode, TranslationDictionary> = {
  en,
  hi,
  mr,
  bn,
  gu,
  kn,
  ml,
  or,
  pa,
  ta,
  te,
  ur,
  as,
};

export function getTranslations(lang: LanguageCode): TranslationDictionary {
  return TRANSLATIONS[lang] ?? en;
}

export * from './languages';
export * from './types';
