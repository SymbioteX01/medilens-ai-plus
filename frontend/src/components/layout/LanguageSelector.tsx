import React from 'react';
import { ChevronDown, Globe } from 'lucide-react';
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
        className="pointer-events-none absolute start-3 h-4 w-4 text-emerald-brand"
        aria-hidden="true"
      />
      <select
        aria-label="Select preferred language"
        value={language}
        onChange={handleChange}
        className={`min-h-[38px] appearance-none rounded-full border border-[#CFD6CF] bg-white py-1.5 ps-9 pe-8 text-xs sm:text-sm font-semibold text-ink-primary shadow-sm transition-colors hover:border-emerald-brand focus:border-emerald-brand focus:outline-none focus:ring-2 focus:ring-emerald-brand/15 ${
          compact ? 'max-w-[146px] sm:max-w-[168px]' : 'min-w-[180px]'
        }`}
      >
        {SUPPORTED_LANGUAGES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.nativeName} ({item.englishName})
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute end-2.5 h-3.5 w-3.5 text-ink-muted"
        aria-hidden="true"
      />
    </div>
  );
};
