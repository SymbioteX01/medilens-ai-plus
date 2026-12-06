import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  ExternalLink,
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
import { Alert, Badge, Button, Card, Skeleton } from '../components/ui/Primitives';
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

  return (
    <AppShell>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-ink-primary sm:text-3xl">{t.chat.title}</h1>
            <p className="mt-1 text-sm text-ink-secondary">{t.chat.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Assistant interaction mode"
              className="inline-flex rounded-xl border border-[#D7D0C0] bg-white p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={assistantMode === 'text'}
                onClick={() => setAssistantMode('text')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  assistantMode === 'text'
                    ? 'bg-teal-deep text-white'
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  assistantMode === 'voice'
                    ? 'bg-teal-deep text-white'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.voice.tabVoice}</span>
              </button>
            </div>
            <Button variant="outline" icon={<MessageSquarePlus className="h-4 w-4" />} onClick={handleNewChat}>
              {t.chat.newChat}
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
          {/* Sidebar: Context & History */}
          <div className="space-y-4">
            <Card padding="sm">
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-ink-muted">
                {t.voice.assistantModeLabel}
              </p>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#D7D0C0] bg-ivory-soft/60 p-1">
                <button
                  type="button"
                  onClick={() => setCompanionMode('report_assistant')}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
                    companionMode === 'report_assistant'
                      ? 'bg-teal-deep text-white'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.voice.modeReportAssistant}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCompanionMode('health_companion')}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
                    companionMode === 'health_companion'
                      ? 'bg-teal-deep text-white'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t.voice.modeHealthCompanion}</span>
                </button>
              </div>
            </Card>

            {companionMode === 'report_assistant' && (
              <Card padding="sm">
                <label
                  htmlFor="chat-report-context"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-ink-muted"
                >
                  {t.chat.selectReportContext}
                </label>
                <select
                  id="chat-report-context"
                  value={selectedReportId}
                  onChange={(e) => setSelectedReportId(e.target.value)}
                  className="w-full rounded-xl border border-[#D7D0C0] bg-white px-3 py-2 text-sm font-medium text-ink-primary focus:border-teal-deep focus:outline-none"
                >
                  <option value="">{t.chat.noReportContext}</option>
                  {reports.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              </Card>
            )}

            <Card padding="sm">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                {t.chat.historyTitle}
              </h2>
              {loadingInit ? (
                <Skeleton className="h-24 w-full" />
              ) : conversations.length === 0 ? (
                <p className="text-xs text-ink-muted">{t.chat.emptyState}</p>
              ) : (
                <ul className="space-y-1.5 max-h-[380px] overflow-y-auto">
                  {conversations.map((c) => (
                    <li key={c.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void loadConversation(c.id)}
                        className={`min-w-0 flex-1 rounded-xl p-2.5 text-start text-xs transition-colors ${
                          c.id === activeConvId
                            ? 'bg-teal-tint font-bold text-teal-deep'
                            : 'hover:bg-ivory-soft text-ink-primary'
                        }`}
                      >
                        <p className="truncate">{c.title}</p>
                        <p className="mt-0.5 text-[11px] text-ink-muted">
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
            <Card padding="none" className="flex min-h-[540px] flex-col overflow-hidden">
            {showEmergency && (
              <div className="border-b border-terracotta/30 bg-terracotta-soft px-5 py-3.5 text-sm font-semibold text-terracotta-dark flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{t.chat.emergencyBanner}</span>
              </div>
            )}

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-8 text-center">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-tint text-teal-deep">
                    <Sparkles className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="max-w-md text-sm text-ink-secondary">{t.chat.emptyState}</p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    {[
                      t.chat.suggestion1,
                      t.chat.suggestion2,
                      t.chat.suggestion3,
                      t.chat.suggestion4,
                    ].map((prompt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void handleSend(prompt)}
                        className="rounded-full border border-[#DFD8C8] bg-ivory-soft px-3.5 py-2 text-xs font-semibold text-ink-primary hover:border-teal-deep hover:bg-teal-tint/40"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-teal-deep text-white'
                          : 'border border-[#E5DFD2] bg-ivory-soft/75 text-ink-primary'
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
                          <div className="mt-2.5 space-y-1.5 border-t border-[#DFD8C8] pt-2">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">
                              {t.voice.evidenceHeading}
                            </p>
                            <div className="grid gap-1.5 sm:grid-cols-2">
                              {msg.evidence_references.map((ev, idx) => (
                                <div
                                  key={`${ev.report_id}-${ev.canonical_name}-${idx}`}
                                  className="flex items-start justify-between gap-2 rounded-xl border border-[#DFD8C8] bg-white p-2 text-[11px]"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate font-bold text-ink-primary">
                                      {ev.biomarker}: {ev.original_value} {ev.original_unit || ''}
                                    </p>
                                    <p className="truncate text-ink-secondary">
                                      {ev.report_title} • {ev.report_date || 'Date missing'}
                                    </p>
                                    {ev.reference_range && (
                                      <p className="text-ink-muted">Ref: {ev.reference_range}</p>
                                    )}
                                  </div>
                                  <Link
                                    to={`/reports/${ev.report_id}`}
                                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-teal-tint px-2 py-1 font-bold text-teal-deep hover:underline"
                                  >
                                    <span>{t.voice.evidenceOpenReport}</span>
                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                  </Link>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      {msg.role === 'assistant' && msg.sources.length > 0 && (
                        <div className="mt-2 border-t border-[#DFD8C8] pt-2 text-xs text-ink-muted">
                          <span className="inline-flex items-center gap-1 font-bold">
                            <BookOpen className="h-3 w-3" aria-hidden="true" />
                            Sources:
                          </span>{' '}
                          {msg.sources.map((s, idx) => (
                            <span key={s.id}>
                              <a
                                href={s.url}
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-teal-deep hover:underline"
                              >
                                {s.title}
                              </a>
                              {idx < msg.sources.length - 1 ? ', ' : ''}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}

              {sending && (
                <div className="flex justify-start">
                  <div className="rounded-2xl border border-[#E5DFD2] bg-ivory-soft px-4 py-3 text-xs font-semibold text-ink-secondary">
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
              className="flex items-center gap-2 border-t border-[#E5DFD2] bg-white p-4"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t.chat.inputPlaceholder}
                className="flex-1 rounded-xl border border-[#D7D0C0] bg-ivory-paper px-4 py-2.5 text-sm text-ink-primary focus:border-teal-deep focus:outline-none"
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
