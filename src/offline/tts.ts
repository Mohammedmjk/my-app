import { useSyncExternalStore } from 'react';

export interface TtsSnapshot {
  sectionId: string | null;
  playing: boolean;
  chunkIndex: number;
  totalChunks: number;
  error: string | null;
  available: boolean;
  /** Bumped once per finished section so the app can auto-advance. */
  finishedSeq: number;
}

interface NativeTts {
  isAvailable(): boolean;
  speak(text: string, index: number): void;
  stop(): void;
  setRate?(rate: number): void;
}

const CHUNK_LIMIT = 300;

function nativeBridge(): NativeTts | undefined {
  return (window as unknown as { AndroidTts?: NativeTts }).AndroidTts;
}

export function isTtsAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  // Inside the Android shell the native bridge is authoritative: WebView has no
  // working speechSynthesis, so never fall back to it there.
  if (nativeBridge()) return Boolean(nativeBridge()?.isAvailable?.());
  return typeof window.speechSynthesis !== 'undefined';
}

/** Splits the spoken script into TTS-sized pieces at sentence boundaries. */
export function chunkText(text: string): string[] {
  const normalized = text.replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
  if (!normalized) return [];

  const pieces = normalized
    .split(/(?<=[.؟!؟:؛،\n])\s+/)
    .flatMap((piece) => {
      if (piece.length <= CHUNK_LIMIT) return [piece];
      const words = piece.split(' ');
      const out: string[] = [];
      let current = '';
      for (const word of words) {
        if ((current + ' ' + word).trim().length > CHUNK_LIMIT) {
          if (current) out.push(current.trim());
          current = word;
        } else {
          current = `${current} ${word}`;
        }
      }
      if (current.trim()) out.push(current.trim());
      return out;
    })
    .map((piece) => piece.trim())
    .filter((piece) => piece.replace(/[\s…ـ—ـ"'«»\\/\\-]+/g, '').length > 1);

  return pieces;
}

class TtsEngine {
  private snapshot: TtsSnapshot = {
    sectionId: null,
    playing: false,
    chunkIndex: 0,
    totalChunks: 0,
    error: null,
    available: false,
    finishedSeq: 0,
  };

  private chunks: string[] = [];
  private listeners = new Set<() => void>();
  private utterance: SpeechSynthesisUtterance | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      (window as unknown as { __misbahTtsEvent?: (event: string, index: number, message?: string) => void }).__misbahTtsEvent = (
        event,
        index,
        message
      ) => this.onNativeEvent(event, index, message);
      this.snapshot = { ...this.snapshot, available: isTtsAvailable() };
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  private patch(next: Partial<TtsSnapshot>) {
    this.snapshot = { ...this.snapshot, ...next };
    for (const listener of this.listeners) listener();
  }

  play(sectionId: string, text: string) {
    const chunks = chunkText(text);
    if (!chunks.length) {
      this.patch({ sectionId, error: 'لا يوجد نص قابل للقراءة في هذا الفصل.' });
      return;
    }
    const resuming = this.snapshot.sectionId === sectionId && this.chunks.length === chunks.length;
    this.stopSpeechOnly();
    this.chunks = chunks;
    this.patch({
      sectionId,
      chunkIndex: resuming ? Math.min(this.snapshot.chunkIndex, chunks.length - 1) : 0,
      totalChunks: chunks.length,
      error: null,
      available: isTtsAvailable(),
    });
    this.speakCurrent();
  }

  resume() {
    if (!this.snapshot.sectionId) return;
    this.speakCurrent();
  }

  pause() {
    this.stopSpeechOnly();
    this.patch({ playing: false });
  }

  stop() {
    this.stopSpeechOnly();
    this.chunks = [];
    this.patch({ sectionId: null, playing: false, chunkIndex: 0, totalChunks: 0, error: null });
  }

  setRate(rate: number) {
    nativeBridge()?.setRate?.(rate);
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      // Applies to the next utterance on the web fallback.
      this.rate = rate;
    }
  }

  private rate = 1;

  private stopSpeechOnly() {
    const bridge = nativeBridge();
    if (bridge?.isAvailable?.()) bridge.stop();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    this.utterance = null;
  }

  private speakCurrent() {
    const index = this.snapshot.chunkIndex;
    if (index >= this.chunks.length) {
      this.finish();
      return;
    }
    const text = this.chunks[index];
    const bridge = nativeBridge();

    if (bridge) {
      if (bridge.isAvailable?.()) {
        this.patch({ playing: true, error: null });
        bridge.speak(text, index);
      } else {
        this.patch({ playing: false, error: 'محرّك القراءة العربية غير متوفر على هذا الجهاز.' });
      }
      return;
    }

    if (typeof window !== 'undefined' && window.speechSynthesis) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ar-SA';
      utterance.rate = this.rate;
      utterance.onend = () => this.onNativeEvent('done', index);
      utterance.onerror = (event) =>
        this.onNativeEvent('error', index, event.error === 'interrupted' ? '' : 'تعذّرت القراءة الصوتية على هذا الجهاز.');
      this.utterance = utterance;
      this.patch({ playing: true, error: null });
      window.speechSynthesis.speak(utterance);
      return;
    }

    this.patch({ playing: false, error: 'لا يتوفر محرّك قراءة صوتية على هذا الجهاز.' });
  }

  private onNativeEvent(event: string, index: number, message?: string) {
    // The Android shell reports when its speech engine finished booting.
    if (event === 'ready') {
      const available = isTtsAvailable();
      if (available !== this.snapshot.available) this.patch({ available });
      return;
    }
    if (!this.snapshot.sectionId) return;
    if (index !== this.snapshot.chunkIndex) return;

    if (event === 'done') {
      const next = index + 1;
      if (next >= this.chunks.length) {
        this.finish();
        return;
      }
      this.patch({ chunkIndex: next });
      this.speakCurrent();
      return;
    }

    if (event === 'error') {
      this.stopSpeechOnly();
      this.patch({
        playing: false,
        error: message || 'تعذّرت القراءة الصوتية لهذا المقطع.',
      });
    }
  }

  private finish() {
    this.stopSpeechOnly();
    this.patch({
      playing: false,
      chunkIndex: this.chunks.length,
      finishedSeq: this.snapshot.finishedSeq + 1,
    });
  }
}

export const tts = new TtsEngine();

export function useTtsSnapshot(): TtsSnapshot {
  return useSyncExternalStore(tts.subscribe, tts.getSnapshot, tts.getSnapshot);
}
