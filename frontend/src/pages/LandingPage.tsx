import React from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Globe2,
  Lock,
  MessageSquareHeart,
  Mic,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { SUPPORTED_LANGUAGES } from '../i18n';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card } from '../components/ui/Primitives';
import {
  HeroHealthcareIllustration,
  SafetyShieldIllustration,
} from '../components/illustrations/IndianHealthIllustrations';
import { ReportTransformationDemo } from '../components/landing/ReportTransformationDemo';

export const LandingPage: React.FC = () => {
  const { t, language, setLanguage } = useLanguage();
  const { isAuthenticated } = useAuth();
  const prefersReducedMotion = useReducedMotion();

  const capabilityTiles = [
    {
      icon: FileSearch,
      title: t.nav.uploadReport,
      tone: 'bg-mint-soft text-emerald-brand',
    },
    {
      icon: TrendingUp,
      title: t.nav.progress,
      tone: 'bg-mint-soft text-teal-deep',
    },
    {
      icon: MessageSquareHeart,
      title: t.nav.assistant,
      tone: 'bg-saffron-soft text-saffron-dark',
    },
    {
      icon: Mic,
      title: t.voice.tabVoice,
      tone: 'bg-mint-soft text-emerald-brand',
    },
  ];

  return (
    <AppShell showDisclaimerStrip={false} variant="public">
      {/* Welcome Hero Section */}
      <section className="jaali-subtle-bg border-b border-[#E3E6E1] bg-gradient-to-b from-ivory-soft/70 via-ivory-paper to-ivory-paper">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-16">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="space-y-6"
          >
            <Badge tone="teal" className="px-3 py-1 text-xs">
              <Sparkles className="h-3.5 w-3.5 text-saffron-dark" aria-hidden="true" />
              <span>{t.landing.heroBadge}</span>
            </Badge>

            <h1 className="text-3xl font-extrabold tracking-tight text-ink-primary sm:text-5xl sm:leading-[1.14]">
              {t.landing.heroHeadline}
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg">
              {t.landing.heroSubtitle}
            </p>

            {/* 4 Core Capability Tiles (Reference Welcome Layout) */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {capabilityTiles.map((tile, idx) => (
                <div
                  key={idx}
                  className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-[#E3E6E1] bg-white p-3.5 text-center shadow-card"
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${tile.tone}`}
                  >
                    <tile.icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-bold leading-snug text-ink-primary">
                    {tile.title}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to={isAuthenticated ? '/dashboard' : '/register'}>
                <Button size="lg" icon={<ArrowRight className="h-5 w-5 rtl:rotate-180" />}>
                  {isAuthenticated ? t.nav.dashboard : t.landing.primaryCta}
                </Button>
              </Link>
              {!isAuthenticated && (
                <Link to="/login">
                  <Button variant="outline" size="lg">
                    {t.nav.login}
                  </Button>
                </Link>
              )}
              <a href="#how-it-works">
                <Button variant="ghost" size="lg">
                  {t.landing.secondaryCta}
                </Button>
              </a>
            </div>

            <div className="grid gap-2.5 pt-2 sm:grid-cols-3">
              {[t.landing.trustPill1, t.landing.trustPill2, t.landing.trustPill3].map((pill, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-xl border border-[#E3E6E1] bg-white/90 px-3 py-2.5 text-xs font-semibold text-ink-secondary"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                  <span>{pill}</span>
                </div>
              ))}
            </div>
          </motion.div>

          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, delay: 0.08 }}
            className="mx-auto w-full max-w-xl"
          >
            <HeroHealthcareIllustration className="h-auto w-full drop-shadow-sm" />
          </motion.div>
        </div>
      </section>

      {/* Report Transformation Demonstration */}
      <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="mx-auto mb-8 max-w-2xl text-center">
          <h2 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
            {t.landing.demoTitle}
          </h2>
          <p className="mt-3 text-sm text-ink-secondary sm:text-base">{t.landing.demoSubtitle}</p>
        </div>
        <ReportTransformationDemo />
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-y border-[#E3E6E1] bg-ivory-soft/65 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <h2 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
              {t.landing.howItWorksTitle}
            </h2>
            <p className="mt-3 text-sm text-ink-secondary sm:text-base">
              {t.landing.howItWorksSubtitle}
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: UploadCloud, title: t.landing.step1Title, desc: t.landing.step1Desc },
              { icon: FileSearch, title: t.landing.step2Title, desc: t.landing.step2Desc },
              { icon: Sparkles, title: t.landing.step3Title, desc: t.landing.step3Desc },
              { icon: Activity, title: t.landing.step4Title, desc: t.landing.step4Desc },
            ].map((step, i) => (
              <Card key={i} className="flex flex-col justify-between bg-white">
                <div>
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                    <step.icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-ink-primary">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{step.desc}</p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Showcase */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <h2 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
            {t.landing.featuresTitle}
          </h2>
          <p className="mt-3 text-sm text-ink-secondary sm:text-base">{t.landing.featuresSubtitle}</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {[
            {
              icon: Sparkles,
              tone: 'bg-mint-soft text-emerald-brand',
              title: t.landing.featureExplainTitle,
              desc: t.landing.featureExplainDesc,
            },
            {
              icon: ShieldCheck,
              tone: 'bg-saffron-soft text-saffron-dark',
              title: t.landing.featureRangeTitle,
              desc: t.landing.featureRangeDesc,
            },
            {
              icon: MessageSquareHeart,
              tone: 'bg-mint-soft text-teal-deep',
              title: t.landing.featureChatTitle,
              desc: t.landing.featureChatDesc,
            },
            {
              icon: Activity,
              tone: 'bg-terracotta-soft text-terracotta-dark',
              title: t.landing.featureProgressTitle,
              desc: t.landing.featureProgressDesc,
            },
          ].map((feat, idx) => (
            <Card key={idx} className="flex items-start gap-4">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${feat.tone}`}
              >
                <feat.icon className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-ink-primary">{feat.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{feat.desc}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* 13 Languages Showcase */}
      <section id="languages" className="border-y border-[#E3E6E1] bg-teal-deep py-16 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold">
              <Globe2 className="h-4 w-4 text-saffron" aria-hidden="true" />
              <span>13 Languages • Native Scripts • Urdu RTL</span>
            </div>
            <h2 className="text-2xl font-extrabold sm:text-3xl">{t.landing.languagesTitle}</h2>
            <p className="mt-3 text-sm text-ivory-warm sm:text-base">{t.landing.languagesSubtitle}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {SUPPORTED_LANGUAGES.map((lang) => {
              const active = lang.code === language;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  dir={lang.dir}
                  lang={lang.code}
                  className={`rounded-2xl border p-4 text-start transition-all ${
                    active
                      ? 'border-saffron bg-white text-ink-primary shadow-elevated'
                      : 'border-white/20 bg-white/10 text-white hover:bg-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold">{lang.nativeName}</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        active ? 'text-emerald-brand' : 'text-mint-soft'
                      }`}
                    >
                      {lang.englishName}
                      {lang.dir === 'rtl' ? ' • RTL' : ''}
                    </span>
                  </div>
                  <p
                    className={`mt-1.5 text-xs ${
                      active ? 'text-ink-secondary' : 'text-ivory-warm/90'
                    }`}
                  >
                    {lang.sampleGreeting}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Medical Safety & Privacy */}
      <section id="safety" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid items-center gap-10 rounded-3xl border border-[#E3E6E1] bg-white p-6 shadow-card sm:p-10 lg:grid-cols-[1fr_240px]">
          <div className="space-y-4">
            <Badge tone="terracotta">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t.nav.safety}</span>
            </Badge>
            <h2 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">
              {t.landing.safetyTitle}
            </h2>
            <p className="text-sm text-ink-secondary sm:text-base">{t.landing.safetySubtitle}</p>
            <ul className="grid gap-3 pt-2 sm:grid-cols-2">
              {[
                t.landing.safetyPoint1,
                t.landing.safetyPoint2,
                t.landing.safetyPoint3,
                t.landing.safetyPoint4,
              ].map((pt, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 rounded-xl bg-ivory-paper p-3.5 text-sm text-ink-primary border border-[#ECEFEA]"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-brand" aria-hidden="true" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="mx-auto w-48 sm:w-56">
            <SafetyShieldIllustration className="h-auto w-full" />
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-[#E3E6E1] bg-ivory-soft/60 py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="mb-8 text-center text-2xl font-extrabold text-ink-primary sm:text-3xl">
            {t.landing.faqTitle}
          </h2>
          <div className="grid gap-4">
            {[
              { q: t.landing.faq1Q, a: t.landing.faq1A },
              { q: t.landing.faq2Q, a: t.landing.faq2A },
              { q: t.landing.faq3Q, a: t.landing.faq3A },
              { q: t.landing.faq4Q, a: t.landing.faq4A },
            ].map((item, idx) => (
              <Card key={idx} padding="md">
                <h3 className="text-base font-bold text-ink-primary">{item.q}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{item.a}</p>
              </Card>
            ))}
          </div>
          <div className="mt-10 text-center">
            <Link to={isAuthenticated ? '/dashboard' : '/register'}>
              <Button size="lg">{t.landing.primaryCta}</Button>
            </Link>
          </div>
        </div>
      </section>
    </AppShell>
  );
};
