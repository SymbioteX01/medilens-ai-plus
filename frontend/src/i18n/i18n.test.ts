import { describe, expect, it } from 'vitest';
import { LANGUAGE_MAP, SUPPORTED_LANGUAGES, TRANSLATIONS } from './index';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('13-language translation completeness & RTL', () => {
  it('supports all 13 required Indian languages', () => {
    expect(SUPPORTED_LANGUAGES).toHaveLength(13);
    const codes = SUPPORTED_LANGUAGES.map((l) => l.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'en',
        'hi',
        'mr',
        'bn',
        'gu',
        'kn',
        'ml',
        'or',
        'pa',
        'ta',
        'te',
        'ur',
        'as',
      ]),
    );
  });

  it('configures Urdu as RTL and all other 12 languages as LTR', () => {
    expect(LANGUAGE_MAP.ur.dir).toBe('rtl');
    for (const lang of SUPPORTED_LANGUAGES) {
      if (lang.code !== 'ur') {
        expect(lang.dir).toBe('ltr');
      }
    }
  });

  it('has zero missing or empty translation keys across all 13 locales', () => {
    const baseKeys = collectKeys(TRANSLATIONS.en as unknown as Record<string, unknown>);
    for (const lang of SUPPORTED_LANGUAGES) {
      const dict = TRANSLATIONS[lang.code] as unknown as Record<string, unknown>;
      const keys = collectKeys(dict);
      expect(keys).toEqual(baseKeys);
      for (const k of keys) {
        const parts = k.split('.');
        let cur: unknown = dict;
        for (const p of parts) {
          cur = (cur as Record<string, unknown>)[p];
        }
        expect(typeof cur).toBe('string');
        expect((cur as string).trim().length).toBeGreaterThan(0);
      }
    }
  });
});
