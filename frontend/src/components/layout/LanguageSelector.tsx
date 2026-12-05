import React from 'react';
import { Globe } from 'lucide-react';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../../i18n';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';

export const LanguageSelector: React.FC<{
  compact?: boolean;
  onChangeExtra?: (lang: LanguageCode) => void;
}> = ({ compact = false, onChangeExtra }) => {
  const { language, setLanguage } = useLanguage();
  const { isAuthenticated, updateLanguagePreference } = useAuth();

  const handleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const next = e.target.value as LanguageCode;
    setLanguage(next);
    if (onChangeExtra) onChangeExtra(next);
    if (isAuthenticated) {
      try {
        await updateLanguagePreference(next);
      } catch {
        // Keep local language active even if network sync fails
      }
    }
  };

  return (
    <div className="relative inline-flex items-center">
      <Globe
        className="pointer-events-none absolute start-3 h-4 w-4 text-teal-deep"
        aria-hidden="true"
      />
      <select
        aria-label="Select preferred language"
        value={language}
        onChange={handleChange}
        className={`appearance-none rounded-xl border border-[#D7D0C0] bg-white py-2 ps-9 pe-8 text-sm font-semibold text-ink-primary shadow-sm transition-colors hover:border-teal-deep focus:border-teal-deep focus:outline-none focus:ring-2 focus:ring-teal-deep/15 ${
          compact ? 'max-w-[148px]' : 'min-w-[172px]'
        }`}
      >
        {SUPPORTED_LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.nativeName} ({item.englishName})
          </option>
        ))}
      </select>
      <span
        className="pointer-events-none absolute end-2.5 text-xs text-ink-muted"
        aria-hidden="true"
      >
        ▾
      </span>
    </div>
  );
};
