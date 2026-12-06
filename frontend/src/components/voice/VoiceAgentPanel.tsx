import React, { useEffect, useMemo, useState } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  BookOpen,
  ExternalLink,
  FileText,
  Globe,
  Hand,
  History,
  Lock,
  Mic,
  MicOff,
  Pause,
  PhoneCall,
  PhoneOff,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { SUPPORTED_LANGUAGES, type LanguageCode } from '../../i18n';
import { useVoiceAgent } from '../../hooks/useVoiceAgent';
import { apiRequest, ApiError, isAiConfigError } from '../../services/apiClient';
import type {
  HealthHistoryContextSummary,
  VoiceAssistantMode,
  VoiceState,
  VoiceTurnItem,
} from '../../types/api';
import { Alert, Badge, Button, Card, Skeleton } from '../ui/Primitives';

interface VoiceAgentPanelProps {
  reportId?: string | null;
  reportTitle?: string | null;
  conversationId?: string | null;
  initialTurns?: VoiceTurnItem[];
  assistantMode?: VoiceAssistantMode;
  onAssistantModeChange?: (mode: VoiceAssistantMode) => void;
  onConversationCreated?: (conversationId: string) => void;
  compact?: boolean;
}

const SafeAppLink: React.FC<{
  to: string;
  className?: string;
  children: React.ReactNode;
}> = ({ to, className, children }) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return (
      <Link to={to} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <a href={to} className={className}>
      {children}
    </a>
  );
};

const STATE_STYLES: Record<
  VoiceState,
  { badgeTone: 'teal' | 'sage' | 'saffron' | 'terracotta' | 'neutral'; ringClass: string }
> = {
  idle: { badgeTone: 'neutral', ringClass: 'from-teal-deep/15 to-sage-soft/30' },
  listening: { badgeTone: 'teal', ringClass: 'from-teal-deep/30 to-teal-tint' },
  processing: { badgeTone: 'saffron', ringClass: 'from-saffron/30 to-saffron-soft' },
  speaking: { badgeTone: 'sage', ringClass: 'from-sage-deep/30 to-teal-tint' },
  interrupted: { badgeTone: 'saffron', ringClass: 'from-saffron/35 to-ivory-soft' },
  reconnecting: { badgeTone: 'saffron', ringClass: 'from-saffron/30 to-ivory-soft' },
  error: { badgeTone: 'terracotta', ringClass: 'from-terracotta/25 to-terracotta-soft' },
  ended: { badgeTone: 'neutral', ringClass: 'from-ivory-soft to-white' },
};

export const VoiceAgentPanel: React.FC<VoiceAgentPanelProps> = ({
  reportId = null,
  reportTitle = null,
  conversationId = null,
  initialTurns,
  assistantMode: controlledAssistantMode,
  onAssistantModeChange,
  onConversationCreated,
  compact = false,
}) => {
  const { t, language, setLanguage } = useLanguage();
  const prefersReducedMotion = useReducedMotion();
  const [draftText, setDraftText] = useState('');
  const [internalAssistantMode, setInternalAssistantMode] =
    useState<VoiceAssistantMode>('report_assistant');

  const activeAssistantMode = controlledAssistantMode ?? internalAssistantMode;

  const [historySummary, setHistorySummary] = useState<HealthHistoryContextSummary | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const {
    voiceState,
    mode,
    liveModel,
    connected,
    muted,
    paused,
    audioLevel,
    liveInputText,
    liveOutputText,
    turns,
    error,
    notice,
    emergencyTriggered,
    canReplay,
    startConversation,
    endConversation,
    toggleMute,
    interruptSpeech,
    togglePausePlayback,
    replayLastResponse,
    sendTextTurn,
    changeLanguage,
  } = useVoiceAgent({
    language,
    assistantMode: activeAssistantMode,
    reportId,
    conversationId,
    initialTurns,
    onConversationCreated,
    onLanguageChange: (next) => setLanguage(next),
  });

  const isSessionLive =
    voiceState !== 'idle' && voiceState !== 'ended' && voiceState !== 'error';

  const handleSelectAssistantMode = (nextMode: VoiceAssistantMode) => {
    if (isSessionLive || nextMode === activeAssistantMode) return;
    if (controlledAssistantMode === undefined) {
      setInternalAssistantMode(nextMode);
    }
    onAssistantModeChange?.(nextMode);
  };

  useEffect(() => {
    if (activeAssistantMode !== 'health_companion') return;
    let active = true;
    const loadContext = async () => {
      setLoadingHistory(true);
      setHistoryError(null);
      try {
        const data = await apiRequest<HealthHistoryContextSummary>(
          '/api/voice/health-history/context',
        );
        if (active) setHistorySummary(data);
      } catch (err) {
        if (active) {
          setHistoryError(err instanceof ApiError ? err.message : t.common.errorGeneric);
        }
      } finally {
        if (active) setLoadingHistory(false);
      }
    };
    void loadContext();
    return () => {
      active = false;
    };
  }, [activeAssistantMode, t.common.errorGeneric]);

  const sortedLanguages = useMemo(() => {
    const priority: LanguageCode[] = ['en', 'hi', 'mr', 'ur'];
    return [...SUPPORTED_LANGUAGES].sort((a, b) => {
      const ia = priority.indexOf(a.code);
      const ib = priority.indexOf(b.code);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.englishName.localeCompare(b.englishName);
    });
  }, []);

  const stateLabelMap: Record<VoiceState, string> = {
    idle: t.voice.stateIdle,
    listening: t.voice.stateListening,
    processing: t.voice.stateProcessing,
    speaking: t.voice.stateSpeaking,
    interrupted: t.voice.stateInterrupted,
    reconnecting: t.voice.stateReconnecting,
    error: t.voice.stateError,
    ended: t.voice.stateEnded,
  };

  const isSpeaking = voiceState === 'speaking';
  const styleCfg = STATE_STYLES[voiceState];
  const activeDir = language === 'ur' ? 'rtl' : 'ltr';

  const orbScale = prefersReducedMotion
    ? 1
    : voiceState === 'listening' || voiceState === 'speaking'
    ? 1 + Math.min(0.22, audioLevel * 0.25)
    : 1;

  const waveformBars = [0.45, 0.75, 1.0, 0.85, 0.55, 0.9, 0.65];

  const suggestedPrompts =
    activeAssistantMode === 'health_companion'
      ? [
          'Give me an overview of all my reports',
          'What has changed in my historical blood tests?',
          'Compare my latest report with earlier reports',
          'Which values have remained stable?',
          'What should I discuss with my doctor?',
          'Explain my health history in Marathi',
        ]
      : reportId
      ? [
          'Summarize my report verbally',
          'Explain my hemoglobin result',
          'Which values are outside the reference range?',
          'What questions should I ask my doctor?',
          'Explain this in Marathi',
        ]
      : [
          t.chat.suggestion1,
          t.chat.suggestion2,
          t.chat.suggestion3,
          t.chat.suggestion4,
        ];

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftText.trim()) return;
    const text = draftText.trim();
    setDraftText('');
    void sendTextTurn(text);
  };

  return (
    <Card padding="none" className="overflow-hidden border-teal-deep/20">
      {/* Top Status & Mode Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD2] bg-ivory-soft/80 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={styleCfg.badgeTone} className="font-bold">
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{stateLabelMap[voiceState]}</span>
          </Badge>

          <Badge tone={connected ? 'sage' : 'neutral'}>
            <span>{connected ? t.voice.connConnected : t.voice.connDisconnected}</span>
          </Badge>

          <Badge tone={mode === 'gemini_live' ? 'teal' : 'saffron'}>
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {mode === 'gemini_live' ? t.voice.modeLive : t.voice.modeFallback}
              {mode === 'gemini_live' && liveModel ? ` (${liveModel})` : ''}
            </span>
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-teal-deep" aria-hidden="true" />
          <label htmlFor="voice-language-select" className="sr-only">
            {t.nav.languages}
          </label>
          <select
            id="voice-language-select"
            value={language}
            onChange={(e) => changeLanguage(e.target.value as LanguageCode)}
            className="rounded-lg border border-[#D7D0C0] bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-primary focus:border-teal-deep focus:outline-none"
          >
            {sortedLanguages.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName} ({lang.englishName})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Intelligence Mode Selector (Report Assistant vs Personal Health Companion) */}
      <div className="space-y-2.5 border-b border-[#EFEADF] bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {t.voice.assistantModeLabel}:
            </span>
            <div
              role="group"
              aria-label={t.voice.assistantModeLabel}
              className="inline-flex rounded-xl border border-[#D7D0C0] bg-ivory-soft/60 p-1"
            >
              <button
                type="button"
                disabled={isSessionLive}
                aria-pressed={activeAssistantMode === 'report_assistant'}
                onClick={() => handleSelectAssistantMode('report_assistant')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-65 ${
                  activeAssistantMode === 'report_assistant'
                    ? 'bg-teal-deep text-white shadow-sm'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.voice.modeReportAssistant}</span>
              </button>
              <button
                type="button"
                disabled={isSessionLive}
                aria-pressed={activeAssistantMode === 'health_companion'}
                onClick={() => handleSelectAssistantMode('health_companion')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-65 ${
                  activeAssistantMode === 'health_companion'
                    ? 'bg-teal-deep text-white shadow-sm'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.voice.modeHealthCompanion}</span>
              </button>
            </div>
            {isSessionLive && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
                <Lock className="h-3 w-3" aria-hidden="true" />
                {t.voice.modeLockedHint}
              </span>
            )}
          </div>

          <span className="text-xs text-ink-muted">{t.voice.privacyNote}</span>
        </div>

        {/* Active Context Banner */}
        {activeAssistantMode === 'report_assistant' ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EFEAE0] bg-ivory-soft/45 px-3.5 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-teal-deep">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {reportTitle
                  ? `Grounded in report: ${reportTitle}`
                  : t.chat.noReportContext}
              </span>
            </div>
            <span className="text-ink-secondary">{t.voice.modeReportDesc}</span>
          </div>
        ) : loadingHistory ? (
          <div className="space-y-2 rounded-xl border border-[#EFEAE0] bg-ivory-soft/45 p-3">
            <p className="text-xs font-semibold text-teal-deep">{t.voice.historyLoading}</p>
            <Skeleton className="h-4 w-3/4" />
          </div>
        ) : historyError ? (
          <Alert tone="error">{historyError}</Alert>
        ) : historySummary && historySummary.total_reports === 0 ? (
          <Alert tone="info" title={t.voice.historyEmptyTitle}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{t.voice.historyEmptyDesc}</span>
              <SafeAppLink
                to="/reports/upload"
                className="inline-flex items-center gap-1 font-bold text-teal-deep hover:underline"
              >
                <span>{t.nav.uploadReport}</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </SafeAppLink>
            </div>
          </Alert>
        ) : historySummary ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-deep/20 bg-teal-tint/35 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-teal-deep">
                <History className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t.voice.historySummaryLabel}:
              </span>
              <Badge tone="teal">{historySummary.total_reports} reports</Badge>
              <Badge tone="sage">{historySummary.comparable_trends_count} verified trends</Badge>
              {historySummary.unverified_observations_count > 0 && (
                <Badge tone="saffron">
                  {historySummary.unverified_observations_count} uncertain excluded
                </Badge>
              )}
              {historySummary.reports_missing_dates > 0 && (
                <Badge tone="saffron">
                  {historySummary.reports_missing_dates} missing date
                </Badge>
              )}
            </div>
            <span className="text-ink-secondary">{t.voice.modeCompanionDesc}</span>
          </div>
        ) : null}

        {emergencyTriggered && (
          <Alert tone="error" title="Urgent Care Guidance">
            {t.chat.emergencyBanner}
          </Alert>
        )}

        {error && (
          <Alert
            tone="error"
            title={isAiConfigError(error) ? t.common.configMissingTitle : undefined}
          >
            {error}
          </Alert>
        )}

        {notice && !error && <Alert tone="info">{notice}</Alert>}
      </div>

      {/* Main Conversational Orb & Controls */}
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-b from-ivory-soft/50 to-white px-5 ${
          compact ? 'py-6' : 'py-8'
        }`}
      >
        <div className="relative flex h-36 w-36 items-center justify-center">
          {!prefersReducedMotion && (voiceState === 'listening' || voiceState === 'speaking') && (
            <motion.div
              aria-hidden="true"
              className={`absolute inset-0 rounded-full bg-gradient-to-br ${styleCfg.ringClass}`}
              animate={{ scale: [1, 1.18, 1], opacity: [0.65, 0.25, 0.65] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
            />
          )}

          <motion.div
            data-testid="voice-orb"
            data-voice-state={voiceState}
            animate={{ scale: orbScale }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.12 }}
            className={`relative flex h-24 w-24 items-center justify-center rounded-full border-2 shadow-sm ${
              voiceState === 'speaking'
                ? 'border-sage-deep bg-sage-deep text-white'
                : voiceState === 'listening'
                ? 'border-teal-deep bg-teal-deep text-white'
                : voiceState === 'error'
                ? 'border-terracotta bg-terracotta text-white'
                : voiceState === 'processing' || voiceState === 'reconnecting'
                ? 'border-saffron-dark bg-saffron-soft text-saffron-dark'
                : 'border-teal-deep/30 bg-white text-teal-deep'
            }`}
          >
            {voiceState === 'speaking' ? (
              <Volume2 className="h-9 w-9" aria-hidden="true" />
            ) : voiceState === 'reconnecting' ? (
              <RefreshCw
                className={`h-8 w-8 ${prefersReducedMotion ? '' : 'animate-spin'}`}
                aria-hidden="true"
              />
            ) : muted ? (
              <MicOff className="h-8 w-8" aria-hidden="true" />
            ) : (
              <Mic className="h-9 w-9" aria-hidden="true" />
            )}
          </motion.div>
        </div>

        {/* Waveform Indicator */}
        <div className="mt-2 flex h-7 items-end justify-center gap-1" aria-hidden="true">
          {waveformBars.map((factor, idx) => {
            const active = voiceState === 'listening' || voiceState === 'speaking';
            const barHeight = active
              ? Math.max(6, Math.round((0.25 + audioLevel * 0.75) * factor * 26))
              : 5;
            return (
              <span
                key={idx}
                style={{ height: `${barHeight}px` }}
                className={`w-1.5 rounded-full transition-all duration-100 ${
                  voiceState === 'speaking'
                    ? 'bg-sage-deep'
                    : voiceState === 'listening'
                    ? 'bg-teal-deep'
                    : 'bg-[#D7D0C0]'
                }`}
              />
            );
          })}
        </div>

        <p className="mt-2 text-sm font-bold text-ink-primary" aria-live="polite">
          {stateLabelMap[voiceState]}
        </p>

        {/* Live Interim Transcript Preview */}
        {(liveInputText || liveOutputText) && (
          <div
            dir={activeDir}
            className="mt-4 w-full max-w-2xl space-y-2 rounded-2xl border border-[#E5DFD2] bg-ivory-soft/80 p-3.5 text-sm"
            aria-live="polite"
          >
            {liveInputText && (
              <p className="text-ink-secondary">
                <span className="font-bold text-teal-deep">You: </span>
                {liveInputText}
              </p>
            )}
            {liveOutputText && (
              <p className="text-ink-primary">
                <span className="font-bold text-sage-deep">MediLens: </span>
                {liveOutputText}
              </p>
            )}
          </div>
        )}

        {/* Primary Voice Control Bar */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {!isSessionLive ? (
            <Button
              variant="primary"
              icon={<PhoneCall className="h-4 w-4" />}
              onClick={() => void startConversation()}
            >
              {t.voice.startBtn}
            </Button>
          ) : (
            <Button
              variant="danger"
              icon={<PhoneOff className="h-4 w-4" />}
              onClick={endConversation}
            >
              {t.voice.endBtn}
            </Button>
          )}

          <Button
            variant={muted ? 'secondary' : 'outline'}
            size="sm"
            disabled={!isSessionLive}
            icon={muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            onClick={toggleMute}
          >
            {muted ? t.voice.unmuteBtn : t.voice.muteBtn}
          </Button>

          <Button
            variant="secondary"
            size="sm"
            disabled={!isSpeaking}
            icon={<Hand className="h-4 w-4" />}
            onClick={interruptSpeech}
          >
            {t.voice.interruptBtn}
          </Button>

          <Button
            variant="outline"
            size="sm"
            disabled={!isSpeaking && !paused}
            icon={paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            onClick={togglePausePlayback}
          >
            {paused ? t.voice.resumeBtn : t.voice.pauseBtn}
          </Button>

          <Button
            variant="outline"
            size="sm"
            disabled={!canReplay}
            icon={<RotateCcw className="h-4 w-4" />}
            onClick={replayLastResponse}
          >
            {t.voice.replayBtn}
          </Button>
        </div>

        {/* Quick Mode-Aware Prompts */}
        <div className="mt-4 flex flex-wrap justify-center gap-1.5">
          {suggestedPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void sendTextTurn(prompt)}
              className="rounded-full border border-[#D7D0C0] bg-white px-3 py-1 text-xs font-medium text-ink-secondary transition-colors hover:border-teal-deep hover:text-teal-deep"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation Transcript History */}
      <div
        dir={activeDir}
        className={`space-y-3 overflow-y-auto border-t border-[#E5DFD2] bg-white px-5 py-4 ${
          compact ? 'max-h-60' : 'max-h-80'
        }`}
      >
        {turns.length === 0 ? (
          <p className="text-center text-xs text-ink-muted">{t.voice.subtitle}</p>
        ) : (
          turns.map((turn) => (
            <div
              key={turn.id}
              className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  turn.role === 'user'
                    ? 'bg-teal-deep text-white'
                    : 'border border-[#E5DFD2] bg-ivory-soft text-ink-primary'
                }`}
              >
                {turn.emergency_triggered && turn.role === 'assistant' && (
                  <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-terracotta-soft px-2 py-0.5 text-[11px] font-bold text-terracotta-dark">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    <span>Urgent Care Notice</span>
                  </div>
                )}
                <p className="whitespace-pre-wrap">{turn.content}</p>

                {/* Supporting Report Evidence References */}
                {turn.role === 'assistant' &&
                  turn.evidence_references &&
                  turn.evidence_references.length > 0 && (
                    <div className="mt-2.5 space-y-1.5 border-t border-[#DFD8C8] pt-2">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                        {t.voice.evidenceHeading}
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {turn.evidence_references.map((ev, idx) => (
                          <div
                            key={`${ev.report_id}-${ev.canonical_name}-${idx}`}
                            className="flex items-start justify-between gap-2 rounded-xl border border-[#DFD8C8] bg-white p-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-bold text-ink-primary">
                                {ev.biomarker}: {ev.original_value} {ev.original_unit || ''}
                              </p>
                              <p className="truncate text-ink-secondary">
                                {ev.report_title} •{' '}
                                {ev.report_date || 'Date missing'}
                              </p>
                              {ev.reference_range && (
                                <p className="text-ink-muted">Ref: {ev.reference_range}</p>
                              )}
                            </div>
                            <SafeAppLink
                              to={`/reports/${ev.report_id}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-teal-tint px-2 py-1 font-bold text-teal-deep hover:underline"
                            >
                              <span>{t.voice.evidenceOpenReport}</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </SafeAppLink>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {turn.sources.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 border-t border-[#E5DFD2]/80 pt-1.5">
                    {turn.sources.map((src) => (
                      <a
                        key={src.id}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-deep hover:underline"
                      >
                        <BookOpen className="h-3 w-3" aria-hidden="true" />
                        <span>{src.organization}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Manual / Accessible Text Turn Input */}
      <form
        onSubmit={handleSubmitText}
        className="flex items-center gap-2 border-t border-[#E5DFD2] bg-ivory-soft/40 p-3.5"
      >
        <input
          type="text"
          dir={activeDir}
          value={draftText}
          onChange={(e) => setDraftText(e.target.value)}
          placeholder={t.voice.typeFallbackPlaceholder}
          className="flex-1 rounded-xl border border-[#D7D0C0] bg-white px-3.5 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-teal-deep focus:outline-none"
        />
        <Button
          type="submit"
          size="sm"
          disabled={!draftText.trim()}
          icon={<Send className="h-4 w-4" />}
        >
          {t.chat.sendBtn}
        </Button>
      </form>
    </Card>
  );
};
