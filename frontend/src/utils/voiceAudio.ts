import type { LanguageCode } from '../i18n';

export const SPEECH_LOCALE_MAP: Record<LanguageCode, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  mr: 'mr-IN',
  bn: 'bn-IN',
  gu: 'gu-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  or: 'or-IN',
  pa: 'pa-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  ur: 'ur-PK',
  as: 'as-IN',
};

export function getSpeechLocale(language: LanguageCode): string {
  return SPEECH_LOCALE_MAP[language] || 'en-IN';
}

export function classifyMicPermissionError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Please allow microphone access in your browser settings or use the text input below.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No microphone was detected on this device. Connect a microphone or type your question below.';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'Your microphone is busy in another application. Close the other app and try again.';
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Unable to access microphone. Please check browser permissions.';
}

export function downsampleFloat32ToInt16Pcm(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000,
): Int16Array {
  if (inputSampleRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
    return out;
  }

  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < input.length; i += 1) {
      accum += input[i];
      count += 1;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    result[offsetResult] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToInt16(b64: string): Int16Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer);
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext || w.webkitAudioContext || null;
}

export class PcmStreamPlayer {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private lastTurnChunks: Float32Array[] = [];
  private currentTurnChunks: Float32Array[] = [];
  private sampleRate = 24000;
  private paused = false;
  private onLevel?: (level: number) => void;
  private onIdle?: () => void;

  constructor(opts?: { onLevel?: (level: number) => void; onIdle?: () => void }) {
    this.onLevel = opts?.onLevel;
    this.onIdle = opts?.onIdle;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    this.ctx = new Ctor({ sampleRate: this.sampleRate });
    return this.ctx;
  }

  startNewTurn(): void {
    this.currentTurnChunks = [];
  }

  commitTurn(): void {
    if (this.currentTurnChunks.length > 0) {
      this.lastTurnChunks = [...this.currentTurnChunks];
    }
  }

  hasReplayableAudio(): boolean {
    return this.lastTurnChunks.length > 0;
  }

  enqueueBase64Pcm(b64: string, sampleRate = 24000): void {
    this.sampleRate = sampleRate;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'suspended' && !this.paused) {
      void ctx.resume().catch(() => undefined);
    }

    const int16 = base64ToInt16(b64);
    if (int16.length === 0) return;

    const float32 = new Float32Array(int16.length);
    let sumSq = 0;
    for (let i = 0; i < int16.length; i += 1) {
      const f = int16[i] / 0x8000;
      float32[i] = f;
      sumSq += f * f;
    }
    this.currentTurnChunks.push(float32);
    this.lastTurnChunks = [...this.currentTurnChunks];

    const rms = Math.min(1, Math.sqrt(sumSq / int16.length) * 3.5);
    this.onLevel?.(rms);

    this.scheduleFloat32Chunk(ctx, float32);
  }

  private scheduleFloat32Chunk(ctx: AudioContext, float32: Float32Array): void {
    const buffer = ctx.createBuffer(1, float32.length, this.sampleRate);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && !this.paused) {
        this.onLevel?.(0);
        this.onIdle?.();
      }
    };
    source.start(startAt);
  }

  async pause(): Promise<void> {
    this.paused = true;
    if (this.ctx && this.ctx.state === 'running') {
      await this.ctx.suspend().catch(() => undefined);
    }
    this.onLevel?.(0);
  }

  async resume(): Promise<void> {
    this.paused = false;
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume().catch(() => undefined);
    }
  }

  interrupt(): void {
    this.paused = false;
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped source
      }
    }
    this.activeSources.clear();
    if (this.ctx) {
      this.nextStartTime = this.ctx.currentTime;
    } else {
      this.nextStartTime = 0;
    }
    this.onLevel?.(0);
  }

  replayLastTurn(): boolean {
    if (this.lastTurnChunks.length === 0) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    this.interrupt();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    for (const chunk of this.lastTurnChunks) {
      this.scheduleFloat32Chunk(ctx, chunk);
    }
    return true;
  }

  isPlaying(): boolean {
    return this.activeSources.size > 0 && !this.paused;
  }

  dispose(): void {
    this.interrupt();
    this.currentTurnChunks = [];
    this.lastTurnChunks = [];
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      void ctx.close().catch(() => undefined);
    }
  }
}

export class MicStreamCapture {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;
  private muted = false;

  async start(opts: {
    onPcmChunk: (base64Pcm: string) => void;
    onLevel?: (level: number) => void;
  }): Promise<void> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      throw new Error(
        'Microphone capture is not supported in this browser. You can use text input below.',
      );
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      this.dispose();
      throw new Error('Web Audio API is unavailable in this browser.');
    }

    const ctx = new Ctor();
    this.ctx = ctx;
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => undefined);
    }

    const source = ctx.createMediaStreamSource(this.stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;
    this.sourceNode = source;
    this.processorNode = processor;
    this.silentGainNode = silentGain;

    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      if (this.muted) {
        opts.onLevel?.(0);
        return;
      }
      const input = event.inputBuffer.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < input.length; i += 1) {
        sumSq += input[i] * input[i];
      }
      const rms = Math.min(1, Math.sqrt(sumSq / input.length) * 4.0);
      opts.onLevel?.(rms);

      const pcm = downsampleFloat32ToInt16Pcm(input, ctx.sampleRate, 16000);
      opts.onPcmChunk(int16ToBase64(pcm));
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.stream) {
      for (const track of this.stream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  dispose(): void {
    if (this.processorNode) {
      try {
        this.processorNode.onaudioprocess = null;
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
      this.processorNode = null;
    }
    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // ignore
      }
      this.silentGainNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.stream = null;
    }
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      void ctx.close().catch(() => undefined);
    }
  }
}

export interface BrowserSpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognitionLike;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakWithBrowserTts(
  text: string,
  language: LanguageCode,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  },
): boolean {
  if (!isSpeechSynthesisSupported() || !text.trim()) {
    callbacks?.onEnd?.();
    return false;
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const locale = getSpeechLocale(language);
    utterance.lang = locale;
    const voices = synth.getVoices?.() || [];
    const matched =
      voices.find((v) => v.lang.toLowerCase() === locale.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(language.toLowerCase()));
    if (matched) {
      utterance.voice = matched;
    }
    utterance.rate = 0.98;
    utterance.onstart = () => callbacks?.onStart?.();
    utterance.onend = () => callbacks?.onEnd?.();
    utterance.onerror = () => callbacks?.onError?.();
    synth.speak(utterance);
    return true;
  } catch {
    callbacks?.onError?.();
    return false;
  }
}

export function stopBrowserTts(): void {
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function pauseBrowserTts(): void {
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.pause();
    } catch {
      // ignore
    }
  }
}

export function resumeBrowserTts(): void {
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.resume();
    } catch {
      // ignore
    }
  }
}
