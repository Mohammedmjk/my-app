import type { PartId } from '../data/bookTypes';

export type VoiceId = 'Charon' | 'Fenrir';
export type PaceId = 'contemplative' | 'balanced';
export type ViewTab = 'reader' | 'studio' | 'glossary' | 'pdf';
export type FontScale = 'sm' | 'md' | 'lg';

export interface SectionAudioStatus {
  sectionId: string;
  partId: PartId;
  order: number;
  ready: boolean;
  durationSeconds: number;
  byteLength: number;
  generatedAt: string | null;
  includeFootnotes: boolean;
  hasCustomText: boolean;
}

export interface AudiobookStatusResponse {
  voice: VoiceId;
  pace: PaceId;
  totalSections: number;
  readyCount: number;
  totalDurationSeconds: number;
  totalBytes: number;
  isComplete: boolean;
  batchRunning?: boolean;
  generatingSectionId?: string | null;
  batchError?: string | null;
  sections: SectionAudioStatus[];
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function toArabicDigits(value: number | string): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(value).replace(/\d/g, (d) => map[Number(d)] ?? d);
}
