import { BOOK_SECTIONS } from '../data/bookData';
import type { AudiobookStatusResponse, SectionAudioStatus } from '../types/audiobook';

export interface BundledTrack {
  file: string;
  bytes: number;
  durationSeconds: number;
}

interface BundledManifest {
  voice: 'Charon' | 'Fenrir';
  pace: 'contemplative' | 'balanced';
  sections: Record<string, BundledTrack>;
}

const EMPTY_MANIFEST: BundledManifest = {
  voice: 'Charon',
  pace: 'contemplative',
  sections: {},
};

let manifest: BundledManifest = EMPTY_MANIFEST;
let loading: Promise<BundledManifest> | null = null;
let status: AudiobookStatusResponse | null = null;

/** Resolves a path shipped inside the app bundle (works under any base URL). */
function assetUrl(relativePath: string): string {
  return new URL(relativePath, document.baseURI).toString();
}

export function loadBundledManifest(): Promise<BundledManifest> {
  if (loading) return loading;
  loading = fetch(assetUrl('offline/manifest.json'))
    .then((res) => (res.ok ? res.json() : EMPTY_MANIFEST))
    .then((data: BundledManifest) => {
      manifest = data && data.sections ? data : EMPTY_MANIFEST;
      return manifest;
    })
    .catch(() => EMPTY_MANIFEST);
  return loading;
}

export function bundledTrack(sectionId: string): BundledTrack | undefined {
  return manifest.sections[sectionId];
}

export function bundledAudioUrl(track: BundledTrack): string {
  return assetUrl(track.file);
}

export function bundledStatus(): AudiobookStatusResponse {
  if (status) return status;

  const sections: SectionAudioStatus[] = BOOK_SECTIONS.map((section) => {
    const track = manifest.sections[section.id];
    return {
      sectionId: section.id,
      partId: section.partId,
      order: section.order,
      ready: Boolean(track),
      durationSeconds: track?.durationSeconds ?? 0,
      byteLength: track?.bytes ?? 0,
      generatedAt: track ? 'bundled' : null,
      includeFootnotes: false,
      hasCustomText: false,
    };
  });

  status = {
    voice: manifest.voice,
    pace: manifest.pace,
    totalSections: sections.length,
    readyCount: sections.filter((s) => s.ready).length,
    totalDurationSeconds: sections.reduce((sum, s) => sum + s.durationSeconds, 0),
    totalBytes: sections.reduce((sum, s) => sum + s.byteLength, 0),
    isComplete: true,
    batchRunning: false,
    generatingSectionId: null,
    batchError: null,
    sections,
  };
  return status;
}

export async function loadBundledStatus(): Promise<AudiobookStatusResponse> {
  await loadBundledManifest();
  status = null;
  return bundledStatus();
}
