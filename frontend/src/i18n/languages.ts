export type LanguageCode =
  | 'en'
  | 'hi'
  | 'mr'
  | 'bn'
  | 'gu'
  | 'kn'
  | 'ml'
  | 'or'
  | 'pa'
  | 'ta'
  | 'te'
  | 'ur'
  | 'as';

export interface LanguageMeta {
  code: LanguageCode;
  englishName: string;
  nativeName: string;
  script: string;
  dir: 'ltr' | 'rtl';
  sampleGreeting: string;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: 'en', englishName: 'English', nativeName: 'English', script: 'Latin', dir: 'ltr', sampleGreeting: 'Understand your report clearly' },
  { code: 'hi', englishName: 'Hindi', nativeName: 'हिन्दी', script: 'Devanagari', dir: 'ltr', sampleGreeting: 'अपनी रिपोर्ट को सरल भाषा में समझें' },
  { code: 'mr', englishName: 'Marathi', nativeName: 'मराठी', script: 'Devanagari', dir: 'ltr', sampleGreeting: 'तुमचा अहवाल सोप्या भाषेत समजून घ्या' },
  { code: 'bn', englishName: 'Bengali', nativeName: 'বাংলা', script: 'Bengali', dir: 'ltr', sampleGreeting: 'আপনার রিপোর্ট সহজ ভাষায় বুঝুন' },
  { code: 'gu', englishName: 'Gujarati', nativeName: 'ગુજરાતી', script: 'Gujarati', dir: 'ltr', sampleGreeting: 'તમારો રિપોર્ટ સરળ ભાષામાં સમજો' },
  { code: 'kn', englishName: 'Kannada', nativeName: 'ಕನ್ನಡ', script: 'Kannada', dir: 'ltr', sampleGreeting: 'ನಿಮ್ಮ ವರದಿಯನ್ನು ಸರಳವಾಗಿ ಅರ್ಥಮಾಡಿಕೊಳ್ಳಿ' },
  { code: 'ml', englishName: 'Malayalam', nativeName: 'മലയാളം', script: 'Malayalam', dir: 'ltr', sampleGreeting: 'നിങ്ങളുടെ റിപ്പോർട്ട് ലളിതമായി മനസ്സിലാക്കുക' },
  { code: 'or', englishName: 'Odia', nativeName: 'ଓଡ଼ିଆ', script: 'Odia', dir: 'ltr', sampleGreeting: 'ଆପଣଙ୍କ ରିପୋର୍ଟକୁ ସରଳ ଭାଷାରେ ବୁଝନ୍ତୁ' },
  { code: 'pa', englishName: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', script: 'Gurmukhi', dir: 'ltr', sampleGreeting: 'ਆਪਣੀ ਰਿਪੋਰਟ ਨੂੰ ਸੌਖੀ ਭਾਸ਼ਾ ਵਿੱਚ ਸਮਝੋ' },
  { code: 'ta', englishName: 'Tamil', nativeName: 'தமிழ்', script: 'Tamil', dir: 'ltr', sampleGreeting: 'உங்கள் அறிக்கையை எளிய தமிழில் புரிந்து கொள்ளுங்கள்' },
  { code: 'te', englishName: 'Telugu', nativeName: 'తెలుగు', script: 'Telugu', dir: 'ltr', sampleGreeting: 'మీ రిపోర్ట్‌ను సులభమైన భాషలో అర్థం చేసుకోండి' },
  { code: 'ur', englishName: 'Urdu', nativeName: 'اردو', script: 'Arabic', dir: 'rtl', sampleGreeting: 'اپنی میڈیکل رپورٹ آسان زبان میں سمجھیں' },
  { code: 'as', englishName: 'Assamese', nativeName: 'অসমীয়া', script: 'Assamese', dir: 'ltr', sampleGreeting: 'আপোনাৰ ৰিপৰ্ট সহজ ভাষাত বুজি লওক' },
];

export const LANGUAGE_MAP: Record<LanguageCode, LanguageMeta> = SUPPORTED_LANGUAGES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<LanguageCode, LanguageMeta>,
);

export function isSupportedLanguage(code: string | undefined | null): code is LanguageCode {
  return Boolean(code && code in LANGUAGE_MAP);
}
