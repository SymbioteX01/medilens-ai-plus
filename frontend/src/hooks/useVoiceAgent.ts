import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageCode } from '../i18n';
import { ApiError, apiRequest, buildWsUrl } from '../services/apiClient';
import type {
  ChatMessageItem,
  HealthHistoryEvidenceRef,
  VoiceAssistantMode,
  VoiceMode,
  VoiceSessionResponse,
  VoiceState,
  VoiceTurnItem,
} from '../types/api';
import {
  type BrowserSpeechRecognitionLike,
  MicStreamCapture,
  PcmStreamPlayer,
  classifyMicPermissionError,
  getSpeechLocale,
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  pauseBrowserTts,
  resumeBrowserTts,
  speakWithBrowserTts,
  stopBrowserTts,
} from '../utils/voiceAudio';

export interface UseVoiceAgentOptions {
  language: LanguageCode;
  assistantMode?: VoiceAssistantMode;
  reportId?: string | null;
  conversationId?: string | null;
  initialTurns?: VoiceTurnItem[];
  onConversationCreated?: (conversationId: string) => void;
  onLanguageChange?: (language: LanguageCode) => void;
}

export function useVoiceAgent({
  language,
  assistantMode = 'report_assistant',
  reportId = null,
  conversationId = null,
  initialTurns,
  onConversationCreated,
  onLanguageChange,
}: UseVoiceAgentOptions) {
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [mode, setMode] = useState<VoiceMode>('gemini_live');
  const [liveModel, setLiveModel] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [liveInputText, setLiveInputText] = useState('');
  const [liveOutputText, setLiveOutputText] = useState('');
  const [turns, setTurns] = useState<VoiceTurnItem[]>(initialTurns || []);
  const [activeConvId, setActiveConvId] = useState<string | null>(conversationId);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [emergencyTriggered, setEmergencyTriggered] = useState(false);
  const [canReplay, setCanReplay] = useState(false);

  const languageRef = useRef<LanguageCode>(language);
  const assistantModeRef = useRef<VoiceAssistantMode>(assistantMode);
  const reportIdRef = useRef<string | null>(reportId);
  const convIdRef = useRef<string | null>(conversationId);
  const modeRef = useRef<VoiceMode>('gemini_live');
  const voiceStateRef = useRef<VoiceState>('idle');
  const activeSessionRef = useRef(false);
  const startingRef = useRef(false);
  const endedByUserRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const interruptedTimerRef = useRef<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const micRef = useRef<MicStreamCapture | null>(null);
  const playerRef = useRef<PcmStreamPlayer | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognitionLike | null>(null);
  const mutedRef = useRef(false);
  const turnsRef = useRef<VoiceTurnItem[]>(initialTurns || []);

  const prevPropConvIdRef = useRef<string | null>(conversationId);

  useEffect(() => {
    const prevPropConvId = prevPropConvIdRef.current;
    prevPropConvIdRef.current = conversationId;

    if (activeSessionRef.current) return;

    if (conversationId && initialTurns && initialTurns.length > 0) {
      turnsRef.current = initialTurns;
      setTurns(initialTurns);
      setCanReplay(
        initialTurns.some((item) => item.role === 'assistant' && item.content.trim().length > 0),
      );
    } else if (prevPropConvId && !conversationId) {
      turnsRef.current = [];
      setTurns([]);
      setCanReplay(false);
    }
  }, [conversationId, initialTurns]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    if (!activeSessionRef.current) {
      assistantModeRef.current = assistantMode;
    }
  }, [assistantMode]);

  useEffect(() => {
    if (!activeSessionRef.current) {
      reportIdRef.current = reportId || null;
    }
  }, [reportId]);

  useEffect(() => {
    if (conversationId !== undefined) {
      convIdRef.current = conversationId;
      setActiveConvId(conversationId);
    }
  }, [conversationId]);

  const updateVoiceState = useCallback((next: VoiceState) => {
    voiceStateRef.current = next;
    setVoiceState(next);
  }, []);

  const clearTimers = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (interruptedTimerRef.current !== null) {
      window.clearTimeout(interruptedTimerRef.current);
      interruptedTimerRef.current = null;
    }
  }, []);

  const releaseAudioAndWs = useCallback(() => {
    clearTimers();
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'end_session' }));
        }
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {
        // ignore
      }
    }
    if (micRef.current) {
      micRef.current.dispose();
      micRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.dispose();
      playerRef.current = null;
    }
    stopBrowserTts();
    setConnected(false);
    setAudioLevel(0);
    setPaused(false);
  }, [clearTimers]);

  const appendTurn = useCallback((turn: VoiceTurnItem) => {
    turnsRef.current = [...turnsRef.current, turn];
    setTurns(turnsRef.current);
    if (turn.role === 'assistant' && turn.content.trim()) {
      setCanReplay(true);
    }
  }, []);

  const sendFallbackChatTurn = useCallback(
    async (userText: string) => {
      const trimmed = userText.trim();
      if (!trimmed) return;
      setError(null);
      setLiveInputText('');
      updateVoiceState('processing');

      appendTurn({
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        content: trimmed,
        language: languageRef.current,
        emergency_triggered: false,
        sources: [],
      });

      try {
        const res = await apiRequest<{
          conversation_id: string;
          user_message: ChatMessageItem;
          assistant_message: ChatMessageItem;
        }>('/api/chat/message', {
          method: 'POST',
          body: JSON.stringify({
            conversation_id: convIdRef.current,
            report_id:
              assistantModeRef.current === 'health_companion' ? null : reportIdRef.current,
            language: languageRef.current,
            message: trimmed,
            assistant_mode: assistantModeRef.current,
          }),
        });

        convIdRef.current = res.conversation_id;
        setActiveConvId(res.conversation_id);
        onConversationCreated?.(res.conversation_id);

        const assistantMsg = res.assistant_message;
        if (assistantMsg.emergency_triggered) {
          setEmergencyTriggered(true);
        }

        appendTurn({
          id: assistantMsg.id,
          role: 'assistant',
          content: assistantMsg.content,
          language: assistantMsg.language,
          emergency_triggered: assistantMsg.emergency_triggered,
          sources: assistantMsg.sources,
          evidence_references: assistantMsg.evidence_references || [],
        });

        updateVoiceState('speaking');
        setPaused(false);
        const spoke = speakWithBrowserTts(assistantMsg.content, languageRef.current, {
          onStart: () => {
            if (voiceStateRef.current !== 'interrupted') {
              updateVoiceState('speaking');
            }
          },
          onEnd: () => {
            if (activeSessionRef.current && voiceStateRef.current !== 'ended') {
              updateVoiceState(mutedRef.current ? 'idle' : 'listening');
            }
          },
          onError: () => {
            if (activeSessionRef.current && voiceStateRef.current !== 'ended') {
              updateVoiceState(mutedRef.current ? 'idle' : 'listening');
            }
          },
        });
        if (!spoke && activeSessionRef.current) {
          updateVoiceState(mutedRef.current ? 'idle' : 'listening');
        }
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to reach AI assistant.';
        setError(msg);
        updateVoiceState('error');
      }
    },
    [appendTurn, onConversationCreated, updateVoiceState],
  );

  const startFallbackRecognition = useCallback(() => {
    if (!activeSessionRef.current || mutedRef.current) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setNotice(
        'Browser speech recognition is unavailable here. Type or select a prompt below to converse with spoken responses.',
      );
      updateVoiceState('idle');
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
    }

    const recognition = new Ctor();
    recognition.lang = getSpeechLocale(languageRef.current);
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (rawEvent: unknown) => {
      const ev = rawEvent as {
        resultIndex: number;
        results: ArrayLike<{
          isFinal: boolean;
          0: { transcript: string };
        }>;
      };
      let interim = '';
      let finalText = '';
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const res = ev.results[i];
        const transcript = res[0]?.transcript || '';
        if (res.isFinal) {
          finalText += transcript + ' ';
        } else {
          interim += transcript;
        }
      }

      if (interim.trim()) {
        if (voiceStateRef.current === 'speaking') {
          stopBrowserTts();
        }
        setLiveInputText(interim.trim());
      }

      if (finalText.trim()) {
        if (voiceStateRef.current === 'speaking') {
          stopBrowserTts();
        }
        void sendFallbackChatTurn(finalText.trim());
      }
    };

    recognition.onerror = (rawErr: unknown) => {
      const errObj = rawErr as { error?: string };
      if (errObj?.error === 'not-allowed' || errObj?.error === 'service-not-allowed') {
        setError(
          'Microphone permission was denied for speech recognition. You can still type questions below.',
        );
        updateVoiceState('error');
      }
    };

    recognition.onend = () => {
      if (
        activeSessionRef.current &&
        modeRef.current === 'fallback_pipeline' &&
        !mutedRef.current &&
        !endedByUserRef.current &&
        voiceStateRef.current !== 'error'
      ) {
        try {
          recognition.start();
        } catch {
          // ignore restart collision
        }
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setConnected(true);
      updateVoiceState('listening');
    } catch {
      updateVoiceState('idle');
    }
  }, [sendFallbackChatTurn, updateVoiceState]);

  const activateFallbackMode = useCallback(
    (reasonNotice?: string) => {
      releaseAudioAndWs();
      modeRef.current = 'fallback_pipeline';
      setMode('fallback_pipeline');
      setConnected(true);
      if (reasonNotice) {
        setNotice(reasonNotice);
      }
      if (!isSpeechRecognitionSupported()) {
        setNotice(
          (reasonNotice ? reasonNotice + ' ' : '') +
            'Browser speech recognition is unavailable in this browser; type or tap a quick prompt below.',
        );
        updateVoiceState('idle');
        return;
      }
      startFallbackRecognition();
    },
    [releaseAudioAndWs, startFallbackRecognition, updateVoiceState],
  );

  const connectGeminiLive = useCallback(
    async (session: VoiceSessionResponse) => {
      const player = new PcmStreamPlayer({
        onLevel: (lvl) => setAudioLevel(lvl),
        onIdle: () => {
          if (
            activeSessionRef.current &&
            modeRef.current === 'gemini_live' &&
            voiceStateRef.current === 'speaking'
          ) {
            updateVoiceState(mutedRef.current ? 'idle' : 'listening');
          }
        },
      });
      playerRef.current = player;

      const wsUrl = buildWsUrl(
        `${session.ws_path}?session_token=${encodeURIComponent(session.session_token)}`,
      );
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          const msgType = msg.type;

          if (msgType === 'ready') {
            reconnectAttemptsRef.current = 0;
            setConnected(true);
            setError(null);
            updateVoiceState(mutedRef.current ? 'idle' : 'listening');
            if (typeof msg.conversation_id === 'string' && msg.conversation_id) {
              convIdRef.current = msg.conversation_id;
              setActiveConvId(msg.conversation_id);
            }
          } else if (msgType === 'input_transcript') {
            const fullText = String(msg.full_text || msg.text || '');
            setLiveInputText(fullText);
            if (voiceStateRef.current !== 'speaking') {
              updateVoiceState('listening');
            }
          } else if (msgType === 'output_transcript') {
            const fullText = String(msg.full_text || msg.text || '');
            setLiveOutputText(fullText);
            if (voiceStateRef.current !== 'speaking') {
              updateVoiceState('speaking');
            }
          } else if (msgType === 'audio_chunk') {
            const data = String(msg.data || '');
            if (data) {
              updateVoiceState('speaking');
              player.enqueueBase64Pcm(data, 24000);
              setCanReplay(true);
            }
          } else if (msgType === 'interrupted') {
            player.interrupt();
            setLiveOutputText('');
            updateVoiceState('interrupted');
            if (interruptedTimerRef.current !== null) {
              window.clearTimeout(interruptedTimerRef.current);
            }
            interruptedTimerRef.current = window.setTimeout(() => {
              if (activeSessionRef.current && voiceStateRef.current === 'interrupted') {
                updateVoiceState(mutedRef.current ? 'idle' : 'listening');
              }
            }, 900);
          } else if (msgType === 'turn_complete') {
            player.commitTurn();
            const inText = String(msg.input_transcript || '').trim();
            const outText = String(msg.output_transcript || '').trim();
            const emergency = Boolean(msg.emergency_triggered);
            const sources = Array.isArray(msg.sources) ? msg.sources : [];
            const evidenceRefs = Array.isArray(msg.evidence_references)
              ? (msg.evidence_references as HealthHistoryEvidenceRef[])
              : [];

            if (typeof msg.conversation_id === 'string' && msg.conversation_id) {
              convIdRef.current = msg.conversation_id;
              setActiveConvId(msg.conversation_id);
              onConversationCreated?.(msg.conversation_id);
            }
            if (emergency) {
              setEmergencyTriggered(true);
            }
            if (inText) {
              appendTurn({
                id: `vu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                role: 'user',
                content: inText,
                language: languageRef.current,
                emergency_triggered: emergency,
                sources: [],
              });
            }
            if (outText) {
              appendTurn({
                id: `va-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                role: 'assistant',
                content: outText,
                language: languageRef.current,
                emergency_triggered: emergency,
                sources: sources as VoiceTurnItem['sources'],
                evidence_references: evidenceRefs,
              });
            }
            setLiveInputText('');
            setLiveOutputText('');
            if (!player.isPlaying()) {
              updateVoiceState(mutedRef.current ? 'idle' : 'listening');
            }
          } else if (msgType === 'error') {
            const errMsg = String(msg.message || 'Voice connection error.');
            const fallbackRec = Boolean(msg.fallback_recommended);
            if (fallbackRec) {
              activateFallbackMode(errMsg);
            } else {
              setError(errMsg);
              updateVoiceState('error');
            }
          }
        } catch {
          // ignore malformed JSON frame
        }
      };

      ws.onopen = async () => {
        try {
          const mic = new MicStreamCapture();
          micRef.current = mic;
          await mic.start({
            onPcmChunk: (b64) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: 'audio_chunk',
                    data: b64,
                    mime_type: 'audio/pcm;rate=16000',
                  }),
                );
              }
            },
            onLevel: (lvl) => {
              if (voiceStateRef.current === 'listening') {
                setAudioLevel(lvl);
              }
            },
          });
          mic.setMuted(mutedRef.current);
        } catch (micErr) {
          setNotice(classifyMicPermissionError(micErr));
          updateVoiceState('idle');
        }
      };

      ws.onerror = () => {
        setConnected(false);
      };

      ws.onclose = (ev) => {
        setConnected(false);
        if (endedByUserRef.current || !activeSessionRef.current || modeRef.current !== 'gemini_live') {
          return;
        }
        if (ev.code === 1000) return;

        if (reconnectAttemptsRef.current < 2) {
          reconnectAttemptsRef.current += 1;
          updateVoiceState('reconnecting');
          reconnectTimerRef.current = window.setTimeout(() => {
            if (!activeSessionRef.current || endedByUserRef.current) return;
            void (async () => {
              try {
                releaseAudioAndWs();
                const fresh = await apiRequest<VoiceSessionResponse>('/api/voice/sessions', {
                  method: 'POST',
                  body: JSON.stringify({
                    report_id:
                      assistantModeRef.current === 'health_companion'
                        ? null
                        : reportIdRef.current,
                    conversation_id: convIdRef.current,
                    language: languageRef.current,
                    preferred_mode: 'gemini_live',
                    assistant_mode: assistantModeRef.current,
                  }),
                });
                await connectGeminiLive(fresh);
              } catch {
                activateFallbackMode(
                  'Live audio reconnection failed. Switched to voice fallback mode.',
                );
              }
            })();
          }, 1000 * reconnectAttemptsRef.current);
        } else {
          activateFallbackMode(
            'Live audio connection dropped. Switched to voice fallback mode.',
          );
        }
      };
    },
    [
      activateFallbackMode,
      appendTurn,
      onConversationCreated,
      releaseAudioAndWs,
      updateVoiceState,
    ],
  );

  const startConversation = useCallback(async () => {
    if (startingRef.current || activeSessionRef.current) return;
    startingRef.current = true;
    endedByUserRef.current = false;
    reconnectAttemptsRef.current = 0;
    setError(null);
    setNotice(null);
    updateVoiceState('processing');

    try {
      const session = await apiRequest<VoiceSessionResponse>('/api/voice/sessions', {
        method: 'POST',
        body: JSON.stringify({
          report_id:
            assistantModeRef.current === 'health_companion' ? null : reportIdRef.current,
          conversation_id: convIdRef.current,
          language: languageRef.current,
          preferred_mode: 'auto',
          assistant_mode: assistantModeRef.current,
        }),
      });

      activeSessionRef.current = true;
      modeRef.current = session.mode;
      setMode(session.mode);
      setLiveModel(session.live_model);

      if (session.mode === 'gemini_live') {
        await connectGeminiLive(session);
      } else {
        activateFallbackMode();
      }
    } catch (err) {
      activeSessionRef.current = false;
      const msg = err instanceof ApiError ? err.message : 'Unable to start voice session.';
      setError(msg);
      updateVoiceState('error');
    } finally {
      startingRef.current = false;
    }
  }, [activateFallbackMode, connectGeminiLive, updateVoiceState]);

  const endConversation = useCallback(() => {
    endedByUserRef.current = true;
    activeSessionRef.current = false;
    startingRef.current = false;
    releaseAudioAndWs();
    setLiveInputText('');
    setLiveOutputText('');
    updateVoiceState('ended');
  }, [releaseAudioAndWs, updateVoiceState]);

  const toggleMute = useCallback(() => {
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);

    if (micRef.current) {
      micRef.current.setMuted(nextMuted);
    }
    if (modeRef.current === 'fallback_pipeline') {
      if (nextMuted && recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      } else if (!nextMuted && activeSessionRef.current) {
        startFallbackRecognition();
      }
    }

    if (activeSessionRef.current && voiceStateRef.current !== 'speaking') {
      updateVoiceState(nextMuted ? 'idle' : 'listening');
    }
  }, [startFallbackRecognition, updateVoiceState]);

  const interruptSpeech = useCallback(() => {
    setPaused(false);
    if (modeRef.current === 'gemini_live') {
      playerRef.current?.interrupt();
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'interrupt' }));
      }
    } else {
      stopBrowserTts();
    }
    setLiveOutputText('');
    updateVoiceState('interrupted');
    if (interruptedTimerRef.current !== null) {
      window.clearTimeout(interruptedTimerRef.current);
    }
    interruptedTimerRef.current = window.setTimeout(() => {
      if (activeSessionRef.current && voiceStateRef.current === 'interrupted') {
        updateVoiceState(mutedRef.current ? 'idle' : 'listening');
      }
    }, 900);
  }, [updateVoiceState]);

  const togglePausePlayback = useCallback(() => {
    const nextPaused = !paused;
    setPaused(nextPaused);
    if (modeRef.current === 'gemini_live') {
      if (nextPaused) {
        void playerRef.current?.pause();
      } else {
        void playerRef.current?.resume();
      }
    } else {
      if (nextPaused) {
        pauseBrowserTts();
      } else {
        resumeBrowserTts();
      }
    }
  }, [paused]);

  const replayLastResponse = useCallback(() => {
    const lastAssistant = [...turnsRef.current]
      .reverse()
      .find((item) => item.role === 'assistant' && item.content.trim());

    if (modeRef.current === 'gemini_live' && playerRef.current?.hasReplayableAudio()) {
      setPaused(false);
      updateVoiceState('speaking');
      const ok = playerRef.current.replayLastTurn();
      if (ok) return;
    }

    if (lastAssistant) {
      setPaused(false);
      updateVoiceState('speaking');
      const spoke = speakWithBrowserTts(lastAssistant.content, lastAssistant.language, {
        onEnd: () => {
          if (activeSessionRef.current && voiceStateRef.current !== 'ended') {
            updateVoiceState(mutedRef.current ? 'idle' : 'listening');
          }
        },
      });
      if (!spoke) {
        updateVoiceState(activeSessionRef.current && !mutedRef.current ? 'listening' : 'idle');
      }
    }
  }, [updateVoiceState]);

  const sendTextTurn = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (!activeSessionRef.current) {
        await sendFallbackChatTurn(trimmed);
        return;
      }

      if (modeRef.current === 'gemini_live' && wsRef.current?.readyState === WebSocket.OPEN) {
        setLiveInputText(trimmed);
        updateVoiceState('processing');
        wsRef.current.send(JSON.stringify({ type: 'text_turn', text: trimmed }));
      } else {
        await sendFallbackChatTurn(trimmed);
      }
    },
    [sendFallbackChatTurn, updateVoiceState],
  );

  const changeLanguage = useCallback(
    (nextLang: LanguageCode) => {
      languageRef.current = nextLang;
      onLanguageChange?.(nextLang);
      if (
        activeSessionRef.current &&
        modeRef.current === 'gemini_live' &&
        wsRef.current?.readyState === WebSocket.OPEN
      ) {
        wsRef.current.send(JSON.stringify({ type: 'set_language', language: nextLang }));
      } else if (activeSessionRef.current && modeRef.current === 'fallback_pipeline') {
        startFallbackRecognition();
      }
    },
    [onLanguageChange, startFallbackRecognition],
  );

  useEffect(() => {
    return () => {
      endedByUserRef.current = true;
      activeSessionRef.current = false;
      releaseAudioAndWs();
    };
  }, [releaseAudioAndWs]);

  return {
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
    activeConvId,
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
  };
}
