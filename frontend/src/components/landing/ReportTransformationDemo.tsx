import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, FileText, Sparkles } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import type { LanguageCode } from '../../i18n';
import { Badge } from '../ui/Primitives';

interface DemoSample {
  code: LanguageCode;
  label: string;
  dir: 'ltr' | 'rtl';
  termTitle: string;
  whatItIs: string;
  bodyRole: string;
  reportContext: string;
  limitation: string;
}

const DEMO_SAMPLES: DemoSample[] = [
  {
    code: 'mr',
    label: 'मराठी (Marathi)',
    dir: 'ltr',
    termTitle: 'Hemoglobin (हिमोग्लोबिन) — 10 g/dL',
    whatItIs: 'हिमोग्लोबिन हे लाल रक्तपेशींमधील एक महत्त्वाचे प्रथिन आहे.',
    bodyRole: 'ते फुफ्फुसांतून शरीराच्या सर्व भागांपर्यंत ऑक्सिजन पोहोचवते.',
    reportContext:
      'तुमच्या अहवालात मूल्य 10 g/dL आहे, जे या अहवालातील संदर्भ मर्यादेपेक्षा (12.0 – 15.5 g/dL) कमी आहे.',
    limitation:
      'फक्त एका मूल्यावरून कोणताही आजार निश्चित होत नाही. वय, आहार व इतर चाचण्यांसह डॉक्टरांचा सल्ला घ्या.',
  },
  {
    code: 'hi',
    label: 'हिन्दी (Hindi)',
    dir: 'ltr',
    termTitle: 'Hemoglobin (हीमोग्लोबिन) — 10 g/dL',
    whatItIs: 'हीमोग्लोबिन लाल रक्त कोशिकाओं में पाया जाने वाला एक प्रोटीन है।',
    bodyRole: 'यह फेफड़ों से शरीर के सभी अंगों तक ऑक्सीजन पहुँचाने का काम करता है।',
    reportContext:
      'आपकी रिपोर्ट में मान 10 g/dL है, जो रिपोर्ट की संदर्भ सीमा (12.0 – 15.5 g/dL) से कम है।',
    limitation:
      'अकेले इस मान से किसी रोग की पुष्टि नहीं होती। सही आकलन के लिए डॉक्टर से परामर्श लें।',
  },
  {
    code: 'en',
    label: 'English',
    dir: 'ltr',
    termTitle: 'Hemoglobin — 10 g/dL',
    whatItIs: 'Hemoglobin is an iron-rich protein inside your red blood cells.',
    bodyRole: 'It carries oxygen from your lungs to tissues and organs throughout your body.',
    reportContext:
      'Your uploaded report shows 10 g/dL, which is below this lab’s printed reference range (12.0 – 15.5 g/dL).',
    limitation:
      'One lab value alone cannot diagnose a condition; a doctor interprets it alongside symptoms and other tests.',
  },
  {
    code: 'ta',
    label: 'தமிழ் (Tamil)',
    dir: 'ltr',
    termTitle: 'Hemoglobin (ஹீமோகுளோபின்) — 10 g/dL',
    whatItIs: 'ஹீமோகுளோபின் என்பது இரத்த சிவப்பணுக்களில் உள்ள ஒரு புரதம்.',
    bodyRole: 'இது நுரையீரலில் இருந்து உடலின் அனைத்து பகுதிகளுக்கும் ஆக்ஸிஜனைக் கொண்டு செல்கிறது.',
    reportContext:
      'உங்கள் அறிக்கையில் மதிப்பு 10 g/dL; இது அறிக்கையில் உள்ள குறிப்பு வரம்பை விட (12.0 – 15.5 g/dL) குறைவாக உள்ளது.',
    limitation:
      'இந்த ஒரு மதிப்பைக் கொண்டு மட்டும் நோயைக் கண்டறிய முடியாது; தகுந்த மருத்துவரிடம் ஆலோசிக்கவும்.',
  },
  {
    code: 'ur',
    label: 'اردو (Urdu • RTL)',
    dir: 'rtl',
    termTitle: 'Hemoglobin (ہیموگلوبن) — 10 g/dL',
    whatItIs: 'ہیموگلوبن خون کے سرخ خلیات میں موجود ایک اہم پروٹین ہے۔',
    bodyRole: 'یہ پھیپھڑوں سے جسم کے تمام حصوں تک آکسیجن پہنچانے کا کام کرتا ہے۔',
    reportContext:
      'آپ کی رپورٹ میں قدر 10 g/dL درج ہے، جو اس رپورٹ کی ریفرنس رینج (12.0 – 15.5 g/dL) سے کم ہے۔',
    limitation:
      'صرف ایک ٹیسٹ کی بنیاد پر کسی بیماری کی تشخیص نہیں ہو سکتی؛ براہ کرم مستند ڈاکٹر سے مشورہ کریں۔',
  },
];

export const ReportTransformationDemo: React.FC = () => {
  const { t } = useLanguage();
  const [selectedCode, setSelectedCode] = useState<LanguageCode>('mr');
  const active = DEMO_SAMPLES.find((s) => s.code === selectedCode) || DEMO_SAMPLES[0];

  return (
    <div className="rounded-3xl border border-[#E3E6E1] bg-white p-5 shadow-elevated sm:p-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[#E3E6E1] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="saffron">{t.common.demoDataBadge}</Badge>
          <span className="text-xs font-semibold text-ink-muted">
            {t.brand.corePromise}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Demo explanation language">
          {DEMO_SAMPLES.map((sample) => (
            <button
              key={sample.code}
              type="button"
              role="tab"
              aria-selected={sample.code === active.code}
              onClick={() => setSelectedCode(sample.code)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                sample.code === active.code
                  ? 'bg-emerald-brand text-white shadow-sm'
                  : 'bg-ivory-soft text-ink-secondary hover:bg-mint-soft/70 hover:text-teal-deep'
              }`}
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid items-stretch gap-6 lg:grid-cols-[1fr_auto_1.25fr]">
        {/* Documented Lab Report Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#E3E6E1] bg-ivory-paper p-5">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-teal-deep">
                <FileText className="h-4 w-4 text-emerald-brand" aria-hidden="true" />
                {t.landing.demoRawLabel}
              </span>
            </div>
            <div className="space-y-2 rounded-xl border border-[#E3E6E1] bg-white p-4 font-mono text-xs text-ink-primary tabular-nums">
              <div className="flex justify-between border-b border-[#ECEFEA] pb-2 font-bold text-ink-muted">
                <span>TEST NAME</span>
                <span>RESULT</span>
                <span>REF RANGE</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-terracotta-soft/70 px-2.5 py-2 text-sm font-bold text-terracotta-dark">
                <span>Hemoglobin</span>
                <span>10 g/dL</span>
                <span>12.0 - 15.5</span>
              </div>
              <div className="flex justify-between px-2.5 py-1.5 text-ink-secondary">
                <span>WBC Count</span>
                <span>7,200 /cumm</span>
                <span>4,000 - 11,000</span>
              </div>
              <div className="flex justify-between px-2.5 py-1.5 text-ink-secondary">
                <span>Platelets</span>
                <span>2.4 L/cumm</span>
                <span>1.5 - 4.5</span>
              </div>
            </div>
          </div>
          <p className="mt-4 text-xs text-ink-muted">
            {t.landing.trustPill1}
          </p>
        </div>

        {/* Center Bridge */}
        <div className="flex flex-col items-center justify-center gap-2 py-2">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-brand text-white shadow-card">
            <Sparkles className="h-6 w-6 text-saffron" aria-hidden="true" />
          </div>
          <ArrowRight className="hidden h-5 w-5 text-emerald-brand lg:block rtl:rotate-180" aria-hidden="true" />
        </div>

        {/* Simple Language Explanation Card */}
        <div
          dir={active.dir}
          lang={active.code}
          className="ai-simple-surface rounded-2xl border border-saffron/45 p-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-saffron-dark">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t.landing.demoAiLabel}
            </span>
            <Badge tone="sage">Range-Grounded</Badge>
          </div>

          <h3 className="text-base font-extrabold text-ink-primary">{active.termTitle}</h3>
          <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-ink-primary">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
              <span>{active.whatItIs}</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
              <span>{active.bodyRole}</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-saffron-dark" aria-hidden="true" />
              <span className="font-semibold">{active.reportContext}</span>
            </li>
          </ul>

          <div className="mt-4 rounded-xl border border-saffron/40 bg-white/80 px-3.5 py-2.5 text-xs text-ink-secondary">
            {active.limitation}
          </div>
        </div>
      </div>
    </div>
  );
};
