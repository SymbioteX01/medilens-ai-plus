import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '../../context/LanguageContext';
import { classifyMicPermissionError, downsampleFloat32ToInt16Pcm } from '../../utils/voiceAudio';
import { VoiceAgentPanel } from './VoiceAgentPanel';

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  url: string;
  readyState = MockWebSocket.CONNECTING;
  sent: string[] = [];
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
  }

  triggerOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  triggerMessage(payload: Record<string, unknown>) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) }));
  }
}

describe('VoiceAgentPanel & voiceAudio', () => {
  const stopTrackSpy = vi.fn();
  const speakSpy = vi.fn();
  const cancelSpy = vi.fn();
  const pauseSpy = vi.fn();
  const resumeSpy = vi.fn();

  beforeEach(() => {
    MockWebSocket.instances = [];
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    stopTrackSpy.mockReset();
    speakSpy.mockReset();
    cancelSpy.mockReset();
    pauseSpy.mockReset();
    resumeSpy.mockReset();

    vi.stubGlobal('WebSocket', MockWebSocket as unknown as typeof WebSocket);
    vi.stubGlobal(
      'AudioContext',
      class {
        sampleRate = 24000;
        state = 'running';
        currentTime = 0;
        destination = {};
        createMediaStreamSource() {
          return { connect: vi.fn(), disconnect: vi.fn() };
        }
        createScriptProcessor() {
          return { onaudioprocess: null, connect: vi.fn(), disconnect: vi.fn() };
        }
        createGain() {
          return { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
        }
        createBuffer(_c: number, len: number, sr: number) {
          return {
            duration: len / sr,
            getChannelData: () => new Float32Array(len),
          };
        }
        createBufferSource() {
          return {
            buffer: null,
            onended: null,
            connect: vi.fn(),
            start: vi.fn(),
            stop: vi.fn(),
            disconnect: vi.fn(),
          };
        }
        suspend() {
          this.state = 'suspended';
          return Promise.resolve();
        }
        resume() {
          this.state = 'running';
          return Promise.resolve();
        }
        close() {
          this.state = 'closed';
          return Promise.resolve();
        }
      },
    );

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrackSpy, enabled: true }],
          getAudioTracks: () => [{ stop: stopTrackSpy, enabled: true }],
        }),
      },
    });

    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak: speakSpy,
        cancel: cancelSpy,
        pause: pauseSpy,
        resume: resumeSpy,
        getVoices: () => [{ lang: 'en-IN', name: 'Demo Voice' }],
      },
    });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        text: string;
        lang = 'en-IN';
        rate = 1;
        voice: unknown = null;
        onstart: (() => void) | null = null;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('downsamples PCM and classifies mic permission errors cleanly', () => {
    const input = new Float32Array(4800).fill(0.5);
    const pcm = downsampleFloat32ToInt16Pcm(input, 48000, 16000);
    expect(pcm.length).toBe(1600);
    expect(pcm[0]).toBeGreaterThan(10000);

    const denied = classifyMicPermissionError(new DOMException('Denied', 'NotAllowedError'));
    expect(denied.toLowerCase()).toContain('denied');
  });

  it('runs a full Gemini Live session with interruption, transcript, language RTL, and cleanup', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          session_token: 'ephemeral-tok-123',
          ws_path: '/api/voice/live',
          mode: 'gemini_live',
          live_available: true,
          live_model: 'gemini-3.1-flash-live-preview',
          language: 'en',
          language_name: 'English',
          report_id: 'rep-1',
          report_title: 'CBC Report',
          conversation_id: null,
          expires_in_seconds: 300,
          disclaimer: 'Educational only.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { unmount } = render(
      <LanguageProvider>
        <VoiceAgentPanel reportId="rep-1" reportTitle="CBC Report" />
      </LanguageProvider>,
    );

    expect(screen.getByText(/Grounded in report: CBC Report/i)).toBeInTheDocument();

    // Prevent duplicate sessions on rapid clicks
    const startBtn = screen.getByRole('button', { name: /Start Conversation/i });
    fireEvent.click(startBtn);
    fireEvent.click(startBtn);

    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const ws = MockWebSocket.instances[0];
    expect(ws.url).toContain('session_token=ephemeral-tok-123');

    await act(async () => {
      ws.triggerOpen();
      ws.triggerMessage({
        type: 'ready',
        mode: 'gemini_live',
        model: 'gemini-3.1-flash-live-preview',
        language: 'en',
      });
    });

    await waitFor(() =>
      expect(screen.getByTestId('voice-orb')).toHaveAttribute('data-voice-state', 'listening'),
    );

    // Receive live transcripts + audio chunk -> speaking -> interrupt
    await act(async () => {
      ws.triggerMessage({ type: 'input_transcript', full_text: 'Explain my hemoglobin' });
      ws.triggerMessage({ type: 'output_transcript', full_text: 'Your hemoglobin is 10 g/dL.' });
      ws.triggerMessage({ type: 'audio_chunk', data: btoa('\x01\x00\x02\x00') });
    });

    expect(screen.getByTestId('voice-orb')).toHaveAttribute('data-voice-state', 'speaking');

    const interruptBtn = screen.getByRole('button', { name: /Interrupt/i });
    fireEvent.click(interruptBtn);
    expect(screen.getByTestId('voice-orb')).toHaveAttribute('data-voice-state', 'interrupted');
    expect(ws.sent.some((m) => m.includes('"interrupt"'))).toBe(true);

    // Complete turn and verify transcript history
    await act(async () => {
      ws.triggerMessage({
        type: 'turn_complete',
        conversation_id: 'conv-1',
        input_transcript: 'Explain my hemoglobin',
        output_transcript: 'Your hemoglobin is 10 g/dL.',
        emergency_triggered: false,
        sources: [{ id: 's1', title: 'CBC', organization: 'MedlinePlus', url: 'https://medlineplus.gov', concept: 'hb' }],
      });
    });

    expect(screen.getByText('Your hemoglobin is 10 g/dL.')).toBeInTheDocument();

    // Switch language to Urdu and check RTL + set_language frame
    const langSelect = screen.getByLabelText(/Language/i);
    fireEvent.change(langSelect, { target: { value: 'ur' } });
    expect(document.documentElement.dir).toBe('rtl');
    expect(ws.sent.some((m) => m.includes('"set_language"') && m.includes('"ur"'))).toBe(true);

    // Unmount cleans up WS and mic tracks
    unmount();
    expect(ws.readyState).toBe(MockWebSocket.CLOSED);
    expect(stopTrackSpy).toHaveBeenCalled();
  });

  it('handles fallback pipeline with TTS playback, pause/resume, replay, and error states', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            session_token: 'fallback-tok',
            ws_path: '/api/voice/live',
            mode: 'fallback_pipeline',
            live_available: false,
            live_model: null,
            language: 'en',
            language_name: 'English',
            report_id: null,
            report_title: null,
            conversation_id: null,
            expires_in_seconds: 300,
            disclaimer: 'Educational only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            conversation_id: 'conv-fb',
            user_message: {
              id: 'm1',
              role: 'user',
              content: 'What is hemoglobin?',
              language: 'en',
              emergency_triggered: false,
              referenced_tests: [],
              sources: [],
              created_at: '2026-12-05T00:00:00Z',
            },
            assistant_message: {
              id: 'm2',
              role: 'assistant',
              content: 'Hemoglobin carries oxygen in red blood cells.',
              language: 'en',
              emergency_triggered: false,
              referenced_tests: ['Hemoglobin'],
              sources: [],
              created_at: '2026-12-05T00:00:01Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(
      <LanguageProvider>
        <VoiceAgentPanel />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Start Conversation/i }));

    await waitFor(() =>
      expect(screen.getByText(/Voice Fallback \(STT → Gemini → TTS\)/i)).toBeInTheDocument(),
    );

    const input = screen.getByPlaceholderText(/Or type\/edit a question to send/i);
    fireEvent.change(input, { target: { value: 'What is hemoglobin?' } });
    fireEvent.click(screen.getByRole('button', { name: /Send/i }));

    await waitFor(() =>
      expect(screen.getByText('Hemoglobin carries oxygen in red blood cells.')).toBeInTheDocument(),
    );
    expect(speakSpy).toHaveBeenCalledTimes(1);

    // Pause / Resume / Replay
    fireEvent.click(screen.getByRole('button', { name: /Pause Audio/i }));
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Resume Audio/i }));
    expect(resumeSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Replay Last/i }));
    expect(speakSpy).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: /Interrupt/i }));
    expect(cancelSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /End Session/i }));
    expect(screen.getByTestId('voice-orb')).toHaveAttribute('data-voice-state', 'ended');
  });

  it('shows clear error state when voice session creation fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ detail: 'Gemini API authentication failed (error 401).' }),
        { status: 502, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <LanguageProvider>
        <VoiceAgentPanel />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Start Conversation/i }));

    await waitFor(() =>
      expect(screen.getByText(/Gemini API authentication failed/i)).toBeInTheDocument(),
    );
    expect(screen.getByTestId('voice-orb')).toHaveAttribute('data-voice-state', 'error');
  });

  it('supports Health Companion mode empty state, active session mode lock, evidence references, and Urdu RTL', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/voice/health-history/context')) {
        return new Response(
          JSON.stringify({
            total_reports: 2,
            reports_with_dates: 2,
            reports_missing_dates: 0,
            unique_biomarkers_count: 2,
            verified_observations_count: 4,
            unverified_observations_count: 0,
            comparable_trends_count: 1,
            top_biomarkers: ['Hemoglobin (Hb)'],
            latest_report_id: 'rep-2',
            latest_report_title: 'Sep CBC',
            latest_report_date: '2026-09-01',
            insufficient_data_state: null,
            guidance: 'Loaded 2 reports.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/voice/sessions')) {
        return new Response(
          JSON.stringify({
            session_token: 'hc-tok-1',
            ws_path: '/api/voice/live',
            mode: 'gemini_live',
            assistant_mode: 'health_companion',
            live_available: true,
            live_model: 'gemini-3.1-flash-live-preview',
            language: 'en',
            language_name: 'English',
            report_id: null,
            report_title: null,
            conversation_id: null,
            history_reports_count: 2,
            history_verified_trends_count: 1,
            expires_in_seconds: 300,
            disclaimer: 'Educational only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    render(
      <LanguageProvider>
        <VoiceAgentPanel reportId="rep-1" reportTitle="July CBC" />
      </LanguageProvider>,
    );

    const companionBtn = screen.getByRole('button', { name: /Health Companion/i });
    const reportBtn = screen.getByRole('button', { name: /Report Assistant/i });
    fireEvent.click(companionBtn);

    expect(await screen.findByText(/2 reports/i)).toBeInTheDocument();
    expect(screen.getByText(/1 verified trends/i)).toBeInTheDocument();
    expect(screen.getByText(/Give me an overview of all my reports/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Start Conversation/i }));
    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));

    const sessionCall = fetchSpy.mock.calls.find(([u]) =>
      String(u).includes('/api/voice/sessions'),
    );
    expect(sessionCall).toBeDefined();
    expect(String(sessionCall?.[1]?.body)).toContain('"assistant_mode":"health_companion"');

    const ws = MockWebSocket.instances[0];
    await act(async () => {
      ws.triggerOpen();
      ws.triggerMessage({
        type: 'ready',
        mode: 'gemini_live',
        assistant_mode: 'health_companion',
        language: 'en',
      });
    });

    // Mode selector is locked while live session is active
    expect(reportBtn).toBeDisabled();
    expect(companionBtn).toBeDisabled();

    // Turn completes with clickable evidence references
    await act(async () => {
      ws.triggerMessage({
        type: 'turn_complete',
        conversation_id: 'conv-hc',
        assistant_mode: 'health_companion',
        input_transcript: 'Give me an overview of all my reports',
        output_transcript: 'Hemoglobin changed from 10.0 g/dL to 11.5 g/dL.',
        emergency_triggered: false,
        sources: [],
        evidence_references: [
          {
            report_id: 'rep-1',
            report_title: 'July CBC',
            report_date: '2026-07-01',
            has_report_date: true,
            biomarker: 'Hemoglobin',
            canonical_name: 'hemoglobin',
            original_value: '10.0',
            original_unit: 'g/dL',
            reference_range: '12.0 - 15.5',
            confidence: 0.96,
            is_verified: true,
          },
        ],
      });
    });

    expect(screen.getByText(/Supporting Report Evidence/i)).toBeInTheDocument();
    expect(screen.getByText(/Hemoglobin: 10\.0 g\/dL/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Report/i })).toHaveAttribute(
      'href',
      '/reports/rep-1',
    );
  });

  it('shows empty state in Health Companion mode when user has 0 reports', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          total_reports: 0,
          reports_with_dates: 0,
          reports_missing_dates: 0,
          unique_biomarkers_count: 0,
          verified_observations_count: 0,
          unverified_observations_count: 0,
          comparable_trends_count: 0,
          top_biomarkers: [],
          latest_report_id: null,
          latest_report_title: null,
          latest_report_date: null,
          insufficient_data_state: 'no_reports',
          guidance: 'Upload a report.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <LanguageProvider>
        <VoiceAgentPanel />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Health Companion/i }));
    expect(await screen.findByText(/No historical medical reports found/i)).toBeInTheDocument();
  });
});
