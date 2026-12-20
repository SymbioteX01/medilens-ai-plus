import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  FileText,
  History,
  MessageSquare,
  MessageSquarePlus,
  Mic,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest, ApiError, isAiConfigError } from '../services/apiClient';
import type {
  ChatMessageItem,
  ConversationDetail,
  ConversationSummary,
  MedicalReportSummary,
  VoiceAssistantMode,
} from '../types/api';
import { AppShell } from '../components/layout/AppShell';
import { Alert, Badge, Button, Card, Select, Skeleton } from '../components/ui/Primitives';
import { EvidenceCard } from '../components/medical/EvidenceCard';
import { CompanionAvatarIllustration } from '../components/illustrations/IndianHealthIllustrations';
import { VoiceAgentPanel } from '../components/voice/VoiceAgentPanel';

export const AssistantPage: React.FC = () => {
  const { t, language } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialReportId = searchParams.get('report') || '';
  const initialConvId = searchParams.get('conversation') || '';
  const initialMode = searchParams.get('mode') === 'voice' ? 'voice' : 'text';
  const initialCompanionMode: VoiceAssistantMode =
    searchParams.get('companion') === 'history' ? 'health_companion' : 'report_assistant';

  const [assistantMode, setAssistantMode] = useState<'text' | 'voice'>(initialMode);
  const [companionMode, setCompanionMode] = useState<VoiceAssistantMode>(initialCompanionMode);

  const [reports, setReports] = useState<MedicalReportSummary[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string>(initialReportId);
  const [activeConvId, setActiveConvId] = useState<string | null>(initialConvId || null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [loadingInit, setLoadingInit] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEmergency, setShowEmergency] = useState(false);

  // Sync URL query params when navigating via sidebar links (e.g. Health Companion vs Chat vs Voice)
  useEffect(() => {
    const mode = searchParams.get('mode');
    const comp = searchParams.get('companion');
    if (mode === 'voice') setAssistantMode('voice');
    else if (mode === 'text') setAssistantMode('text');
    if (comp === 'history') setCompanionMode('health_companion');
  }, [searchParams]);

  const loadSidebar = useCallback(async () => {
    const [repList, convList] = await Promise.all([
      apiRequest<MedicalReportSummary[]>('/api/reports'),
      apiRequest<ConversationSummary[]>('/api/chat/conversations'),
    ]);
    setReports(repList);
    setConversations(convList);
  }, []);

  const loadConversation = useCallback(async (convId: string) => {
    const detail = await apiRequest<ConversationDetail>(`/api/chat/conversations/${convId}`);
    setActiveConvId(detail.id);
    setMessages(detail.messages);
    if (detail.report_id) {
      setSelectedReportId(detail.report_id);
      setCompanionMode('report_assistant');
    } else if (
      detail.messages.some(
        (m) => m.evidence_references && m.evidence_references.length > 0,
      )
    ) {
      setCompanionMode('health_companion');
    }
    setShowEmergency(detail.messages.some((m) => m.emergency_triggered));
  }, []);

  const voiceInitialTurns = useMemo(
    () =>
      messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        language: m.language,
        emergency_triggered: m.emergency_triggered,
        sources: m.sources,
        evidence_references: m.evidence_references || [],
      })),
    [messages],
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoadingInit(true);
      try {
        await loadSidebar();
        if (initialConvId && active) {
          await loadConversation(initialConvId);
        }
      } catch (err) {
        if (active) setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
      } finally {
        if (active) setLoadingInit(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [initialConvId, loadConversation, loadSidebar, t.common.errorGeneric]);

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setShowEmergency(false);
    setError(null);
    setSearchParams(selectedReportId ? { report: selectedReportId } : {});
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await apiRequest(`/api/chat/conversations/${convId}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        handleNewChat();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
    }
  };

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;

    setSending(true);
    setError(null);
    if (!promptText) setInput('');

    try {
      const response = await apiRequest<{
        conversation_id: string;
        user_message: ChatMessageItem;
        assistant_message: ChatMessageItem;
      }>('/api/chat/message', {
        method: 'POST',
        body: JSON.stringify({
          conversation_id: activeConvId,
          report_id:
            companionMode === 'health_companion' ? null : selectedReportId || null,
          language,
          message: text,
          assistant_mode: companionMode,
        }),
      });

      setActiveConvId(response.conversation_id);
      setMessages((prev) => [...prev, response.user_message, response.assistant_message]);
      if (response.assistant_message.emergency_triggered) {
        setShowEmergency(true);
      }
      await loadSidebar();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.common.errorGeneric);
      if (!promptText) setInput(text);
    } finally {
      setSending(false);
    }
  };

  const quickSuggestions = [
    { text: t.chat.suggestion1, icon: FileText },
    { text: t.chat.suggestion2, icon: Sparkles },
    { text: t.chat.suggestion3, icon: BookOpen },
    { text: t.chat.suggestion4, icon: History },
  ];

  return (
    <AppShell headerTitle={t.chat.title} headerSubtitle={t.chat.subtitle}>
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">{t.chat.title}</h1>
            <p className="mt-1 text-sm text-ink-secondary">{t.chat.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Assistant interaction mode"
              className="inline-flex rounded-xl border border-[#E3E6E1] bg-white p-1 shadow-card"
            >
              <button
                type="button"
                role="tab"
                aria-selected={assistantMode === 'text'}
                onClick={() => setAssistantMode('text')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                  assistantMode === 'text'
                    ? 'bg-emerald-brand text-white shadow-sm'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.voice.tabText}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={assistantMode === 'voice'}
                onClick={() => setAssistantMode('voice')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                  assistantMode === 'voice'
                    ? 'bg-emerald-brand text-white shadow-sm'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.voice.tabVoice}</span>
              </button>
            </div>
            <Button
              variant="outline"
              icon={<MessageSquarePlus className="h-4 w-4" />}
              onClick={handleNewChat}
            >
              {t.chat.newChat}
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[290px_1fr]">
          {/* Sidebar: Context & History */}
          <div className="space-y-4">
            <Card padding="sm">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                {t.voice.assistantModeLabel}
              </p>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#E3E6E1] bg-ivory-paper p-1">
                <button
                  type="button"
                  onClick={() => setCompanionMode('report_assistant')}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-bold transition-colors ${
                    companionMode === 'report_assistant'
                      ? 'bg-emerald-brand text-white shadow-sm'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t.voice.modeReportAssistant}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionMode('health_companion')}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-bold transition-colors ${
                    companionMode === 'health_companion'
                      ? 'bg-emerald-brand text-white shadow-sm'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{t.voice.modeHealthCompanion}</span>
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                {companionMode === 'health_companion'
                  ? t.voice.modeCompanionDesc
                  : t.voice.modeReportDesc}
              </p>
            </Card>

            {companionMode === 'report_assistant' && (
              <Card padding="sm">
                <Select
                  id="chat-report-context"
                  label={t.chat.selectReportContext}
                  value={selectedReportId}
                  onChange={(e) => setSelectedReportId(e.target.value)}
                >
                  <option value="">{t.chat.noReportContext}</option>
                  {reports.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </Select>
              </Card>
            )}

            <Card padding="sm">
              <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-ink-muted">
                {t.chat.historyTitle}
              </h2>
              {loadingInit ? (
                <Skeleton className="h-24 w-full" />
              ) : conversations.length === 0 ? (
                <p className="text-xs text-ink-muted">{t.chat.emptyState}</p>
              ) : (
                <ul className="max-h-[360px] space-y-1.5 overflow-y-auto">
                  {conversations.map((c) => (
                    <li key={c.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void loadConversation(c.id)}
                        className={`min-w-0 flex-1 rounded-xl p-2.5 text-start text-xs transition-colors ${
                          c.id === activeConvId
                            ? 'bg-mint-soft font-bold text-teal-deep'
                            : 'text-ink-primary hover:bg-ivory-paper'
                        }`}
                      >
                        <p className="truncate">{c.title}</p>
                        <p className="mt-0.5 text-[11px] text-ink-muted tabular-nums">
                          {c.message_count} messages
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteConversation(c.id)}
                        className="rounded-lg p-1.5 text-ink-muted hover:bg-terracotta-soft hover:text-terracotta"
                        aria-label={`Delete conversation ${c.title}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Chat or Voice Workspace */}
          {assistantMode === 'voice' ? (
            <VoiceAgentPanel
              reportId={selectedReportId || null}
              reportTitle={
                reports.find((r) => r.id === selectedReportId)?.title || null
              }
              conversationId={activeConvId}
              initialTurns={activeConvId ? voiceInitialTurns : undefined}
              assistantMode={companionMode}
              onAssistantModeChange={setCompanionMode}
              onConversationCreated={(cid) => {
                setActiveConvId(cid);
                void loadSidebar();
              }}
            />
          ) : (
            <Card padding="none" className="flex min-h-[560px] flex-col overflow-hidden">
              {showEmergency && (
                <div className="flex items-start gap-2.5 border-b border-terracotta/30 bg-terracotta-soft px-5 py-3.5 text-sm font-semibold text-terracotta-dark">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{t.chat.emergencyBanner}</span>
                </div>
              )}

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center py-6 text-center">
                    <div className="mb-3 flex items-center gap-3">
                      <CompanionAvatarIllustration className="h-24 w-24 shrink-0" />
                      <div className="rounded-2xl rounded-es-none border border-mint-border bg-mint-soft/75 px-4 py-3 text-start text-sm font-bold text-teal-deep shadow-sm">
                        {t.chat.emptyState}
                      </div>
                    </div>

                    {/* 4 Quick Action Suggestion Cards (Matching Reference Companion Panel) */}
                    <div className="mt-5 grid w-full max-w-2xl gap-2.5 sm:grid-cols-2">
                      {quickSuggestions.map((item, idx) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => void handleSend(item.text)}
                            className="flex items-start gap-3 rounded-2xl border border-[#E3E6E1] bg-ivory-paper p-3.5 text-start text-xs font-semibold text-ink-primary transition-all hover:border-emerald-brand hover:bg-mint-soft/45"
                          >
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-mint-soft text-emerald-brand">
                              <Icon className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <span className="leading-relaxed">{item.text}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-emerald-brand text-white shadow-sm'
                            : 'border border-[#E3E6E1] bg-ivory-paper text-ink-primary'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.content}</p>

                        {msg.role === 'assistant' && msg.referenced_tests.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {msg.referenced_tests.map((testName, idx) => (
                              <Badge key={idx} tone="teal">
                                {testName}
                              </Badge>
                            ))}
                          </div>
                        )}

                        {msg.role === 'assistant' &&
                          msg.evidence_references &&
                          msg.evidence_references.length > 0 && (
                            <div className="mt-3 space-y-2 border-t border-[#E3E6E1] pt-2.5">
                              <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                                {t.voice.evidenceHeading}
                              </p>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {msg.evidence_references.map((ev, idx) => (
                                  <EvidenceCard
                                    key={`${ev.report_id}-${ev.canonical_name}-${idx}`}
                                    evidence={ev}
                                    openReportLabel={t.voice.evidenceOpenReport}
                                  />
                                ))}
                              </div>
                            </div>
                          )}

                        {msg.role === 'assistant' && msg.sources.length > 0 && (
                          <div className="mt-2.5 space-y-1.5 border-t border-[#E3E6E1] pt-2.5 text-xs text-ink-muted">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 font-bold text-ink-secondary">
                                <BookOpen className="h-3.5 w-3.5 text-emerald-brand" aria-hidden="true" />
                                <span>{t.evidence.supportingSourcesLabel}:</span>
                              </span>
                              <span className="inline-flex items-center gap-2 text-[11px]">
                                {msg.sources.every((s) => s.id === 'medlineplus-lab-general') ? (
                                  <Badge tone="teal">{t.evidence.qualityLimited}</Badge>
                                ) : (
                                  <Badge tone="sage">{t.evidence.qualityStrong}</Badge>
                                )}
                                {language !== 'en' && (
                                  <span className="text-ink-muted">{t.evidence.englishSourceNotice}</span>
                                )}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {msg.sources.map((s) => (
                                <span
                                  key={s.id}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5E0] bg-white px-2.5 py-1 text-[11px]"
                                >
                                  <a
                                    href={s.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-emerald-brand hover:underline"
                                  >
                                    {s.title}
                                  </a>
                                  <span className="text-ink-muted">•</span>
                                  <Link
                                    to={`/evidence?q=${encodeURIComponent(s.concept || s.title)}`}
                                    className="font-bold text-teal-deep hover:underline"
                                  >
                                    {t.evidence.inspectDetails}
                                  </Link>
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}

                {sending && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl border border-[#E3E6E1] bg-ivory-paper px-4 py-3 text-xs font-semibold text-ink-secondary">
                      {t.chat.thinking}
                    </div>
                  </div>
                )}
              </div>

              {error && (
                <div className="px-5 pb-3">
                  <Alert
                    tone="error"
                    title={isAiConfigError(error) ? t.common.configMissingTitle : undefined}
                  >
                    {error}
                  </Alert>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="flex items-center gap-2 border-t border-[#E3E6E1] bg-white p-3.5 sm:p-4"
              >
                <button
                  type="button"
                  onClick={() => setAssistantMode('voice')}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#CFD6CF] bg-ivory-paper text-emerald-brand hover:border-emerald-brand hover:bg-mint-soft"
                  aria-label={t.voice.tabVoice}
                  title={t.voice.tabVoice}
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                </button>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t.chat.inputPlaceholder}
                  className="min-h-[42px] flex-1 rounded-xl border border-[#CFD6CF] bg-ivory-paper px-4 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-emerald-brand focus:bg-white focus:outline-none"
                  disabled={sending}
                />
                <Button
                  type="submit"
                  loading={sending}
                  disabled={!input.trim()}
                  icon={<Send className="h-4 w-4 rtl:rotate-180" />}
                >
                  {t.chat.sendBtn}
                </Button>
              </form>
            </Card>
          )}
        </div>
      </div>
    </AppShell>
  );
};
