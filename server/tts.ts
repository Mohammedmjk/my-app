import fs from 'fs';
import path from 'path';
import { getGeminiClient } from './gemini';
import { concatWavBuffers, createWavHeader, ensureMp3Cached, parseWavFileHeader } from './wav';
import {
  BOOK_SECTIONS,
  buildSectionSpokenText,
  getSectionById,
} from '../src/data/bookData';

export type VoiceId = 'Charon' | 'Fenrir';
export type PaceId = 'contemplative' | 'balanced';

export const ALLOWED_VOICES: VoiceId[] = ['Charon', 'Fenrir'];
export const ALLOWED_PACES: PaceId[] = ['contemplative', 'balanced'];

const TTS_MODEL_POOL: { model: string; supportsSpeechMetadata: boolean }[] = [
  { model: 'gemini-3.8-flash-lite-tts', supportsSpeechMetadata: true },
  { model: 'gemini-3.8-flash-tts', supportsSpeechMetadata: true },
  { model: 'gemini-2.5-flash-preview-tts', supportsSpeechMetadata: false },
  { model: 'gemini-2.5-pro-preview-tts', supportsSpeechMetadata: false },
];
const TEXT_MODEL = 'gemini-4-hydrogen';

const CACHE_ROOT = path.resolve(process.cwd(), '.audio-cache');

export interface CachedAudioMeta {
  sectionId: string;
  voice: VoiceId;
  pace: PaceId;
  durationSeconds: number;
  byteLength: number;
  chunkCount: number;
  includeFootnotes: boolean;
  generatedAt: string;
  hasCustomText?: boolean;
}

const inFlightJobs = new Map<string, Promise<CachedAudioMeta>>();

export function normalizeVoice(raw: unknown): VoiceId {
  return raw === 'Fenrir' ? 'Fenrir' : 'Charon';
}

export function normalizePace(raw: unknown): PaceId {
  return raw === 'balanced' ? 'balanced' : 'contemplative';
}

function getCacheDir(voice: VoiceId, pace: PaceId): string {
  const dir = path.join(CACHE_ROOT, `${voice}_${pace}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getSectionWavPath(
  sectionId: string,
  voice: VoiceId,
  pace: PaceId
): string {
  const safeId = sectionId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(getCacheDir(voice, pace), `${safeId}.wav`);
}

function getSectionMetaPath(
  sectionId: string,
  voice: VoiceId,
  pace: PaceId
): string {
  const safeId = sectionId.replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(getCacheDir(voice, pace), `${safeId}.meta.json`);
}

export function getCachedSectionMeta(
  sectionId: string,
  voice: VoiceId,
  pace: PaceId
): CachedAudioMeta | null {
  const wavPath = getSectionWavPath(sectionId, voice, pace);
  const metaPath = getSectionMetaPath(sectionId, voice, pace);

  if (!fs.existsSync(wavPath)) return null;

  if (fs.existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as CachedAudioMeta;
      const stat = fs.statSync(wavPath);
      return { ...parsed, byteLength: stat.size };
    } catch {
      // Rebuild meta from WAV header below
    }
  }

  try {
    const stat = fs.statSync(wavPath);
    const info = parseWavFileHeader(wavPath);
    const meta: CachedAudioMeta = {
      sectionId,
      voice,
      pace,
      durationSeconds: info.durationSeconds,
      byteLength: stat.size,
      chunkCount: 1,
      includeFootnotes: false,
      generatedAt: stat.mtime.toISOString(),
    };
    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf-8');
    return meta;
  } catch {
    return null;
  }
}

// Server-side background batch generation state so generation continues without browser HTTP timeouts
interface ServerBatchState {
  isRunning: boolean;
  generatingSectionId: string | null;
  lastError: string | null;
  cancelRequested: boolean;
}

const serverBatchState: ServerBatchState = {
  isRunning: false,
  generatingSectionId: null,
  lastError: null,
  cancelRequested: false,
};

export function getAllCacheStatus(voice: VoiceId, pace: PaceId) {
  const sections = BOOK_SECTIONS.map((sec) => {
    const meta = getCachedSectionMeta(sec.id, voice, pace);
    return {
      sectionId: sec.id,
      partId: sec.partId,
      order: sec.order,
      ready: Boolean(meta),
      durationSeconds: meta?.durationSeconds ?? 0,
      byteLength: meta?.byteLength ?? 0,
      generatedAt: meta?.generatedAt ?? null,
      includeFootnotes: meta?.includeFootnotes ?? false,
      hasCustomText: meta?.hasCustomText ?? false,
    };
  });

  const readyCount = sections.filter((s) => s.ready).length;
  const totalDurationSeconds = sections.reduce((acc, s) => acc + s.durationSeconds, 0);
  const totalBytes = sections.reduce((acc, s) => acc + s.byteLength, 0);

  return {
    voice,
    pace,
    totalSections: BOOK_SECTIONS.length,
    readyCount,
    totalDurationSeconds,
    totalBytes,
    isComplete: readyCount === BOOK_SECTIONS.length,
    batchRunning: serverBatchState.isRunning,
    generatingSectionId: serverBatchState.generatingSectionId,
    batchError: serverBatchState.lastError,
    sections,
  };
}

export function clearSectionCache(
  sectionId: string,
  voice: VoiceId,
  pace: PaceId
): boolean {
  const wavPath = getSectionWavPath(sectionId, voice, pace);
  const mp3Path = wavPath.replace(/\.wav$/i, '.mp3');
  const metaPath = getSectionMetaPath(sectionId, voice, pace);
  let removed = false;
  if (fs.existsSync(wavPath)) {
    fs.unlinkSync(wavPath);
    removed = true;
  }
  if (fs.existsSync(mp3Path)) {
    fs.unlinkSync(mp3Path);
  }
  if (fs.existsSync(metaPath)) {
    fs.unlinkSync(metaPath);
  }
  return removed;
}

/**
 * Builds the voice design & pronunciation style instructions for Gemini 3.8 Flash TTS.
 * Enforces: deep wise human male Arabic scholar voice, meticulous diacritics & Irfani terms,
 * and STRICTLY plain spoken prose for Quranic verses and Hadiths (NO chanting / melodic recitation).
 */
function buildNarrationStyle(_pace: PaceId): string {
  return [
    'Narrate as a warm, soulful, breathing human master scholar and sage with a deep, calm, resonant human male voice.',
    'Delivery style: completely natural, organic, soulful human cadence (never robotic or mechanical), with gentle emotional inflection on poetry and deep contemplative pauses.',
    'Bilingual support: if encountering Persian poetry or philosophical passages, read the Persian verses smoothly with authentic Persian accent, followed by the Arabic translation in the same serene scholarly voice.',
    'Pacing: very slow, unhurried, and deeply meditative with expansive breathing pauses between clauses.',
    'Pronunciation precision: strictly honor Arabic diacritics and Irfani terminology without chanting Quran or Hadiths.',
  ].join(' ');
}

/**
 * Splits Arabic narration text cleanly at paragraph / sentence boundaries so each TTS call stays optimal.
 */
export function splitArabicTextIntoChunks(text: string, maxChars = 4800): string[] {
  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
    current = '';
  };

  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      if (!current) {
        current = para;
      } else if (current.length + 2 + para.length <= maxChars) {
        current = `${current}\n${para}`;
      } else {
        pushCurrent();
        current = para;
      }
      continue;
    }

    // Break oversized paragraph by Arabic sentence terminators
    const sentences = para
      .split(/(?<=[.؟!؛])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sentence of sentences) {
      if (sentence.length <= maxChars) {
        if (!current) {
          current = sentence;
        } else if (current.length + 1 + sentence.length <= maxChars) {
          current = `${current} ${sentence}`;
        } else {
          pushCurrent();
          current = sentence;
        }
      } else {
        // Fallback: split very long classical Arabic sentence by Arabic commas
        const clauses = sentence
          .split(/(?<=،)\s+/)
          .map((c) => c.trim())
          .filter(Boolean);

        for (const clause of clauses) {
          if (clause.length <= maxChars) {
            if (!current) {
              current = clause;
            } else if (current.length + 1 + clause.length <= maxChars) {
              current = `${current} ${clause}`;
            } else {
              pushCurrent();
              current = clause;
            }
          } else {
            // Hard word-boundary split if a single clause exceeds maxChars
            pushCurrent();
            const words = clause.split(/\s+/);
            let piece = '';
            for (const word of words) {
              if (!piece) {
                piece = word;
              } else if (piece.length + 1 + word.length <= maxChars) {
                piece = `${piece} ${word}`;
              } else {
                chunks.push(piece.trim());
                piece = word;
              }
            }
            if (piece.trim()) chunks.push(piece.trim());
          }
        }
      }
    }
  }

  pushCurrent();
  return chunks;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Tracks models that have hit their daily quota so subsequent chunks skip them immediately
const dailyExhaustedModels = new Set<string>();

function ensureWavBuffer(rawBuf: Buffer): Buffer {
  if (
    rawBuf.length >= 44 &&
    rawBuf.toString('ascii', 0, 4) === 'RIFF' &&
    rawBuf.toString('ascii', 8, 12) === 'WAVE'
  ) {
    return rawBuf;
  }
  // Wrap raw L16 PCM (24kHz, mono, 16-bit) in a standard 44-byte RIFF WAV header
  const header = createWavHeader(rawBuf.length, 24000, 1, 16);
  return Buffer.concat([header, rawBuf], 44 + rawBuf.length);
}

async function synthesizeChunkWithRetry(
  chunkText: string,
  voice: VoiceId,
  pace: PaceId,
  chunkIndex = 0,
  maxAttemptsPerModel = 2
): Promise<Buffer> {
  const ai = getGeminiClient();
  const style = buildNarrationStyle(pace);

  let lastError: unknown = null;

  const activePool = TTS_MODEL_POOL.filter(
    (entry) => !dailyExhaustedModels.has(entry.model)
  );
  const basePool = activePool.length > 0 ? activePool : TTS_MODEL_POOL;

  // Rotate starting model by chunkIndex so concurrent chunks distribute load across models
  const poolToTry = basePool.map(
    (_, idx) => basePool[(idx + chunkIndex) % basePool.length]
  );

  for (const { model, supportsSpeechMetadata } of poolToTry) {
    if (dailyExhaustedModels.has(model) && activePool.length > 0) continue;

    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
      try {
        const partPayload: Record<string, unknown> = supportsSpeechMetadata
          ? { text: chunkText, speechMetadata: { style } }
          : { text: chunkText };

        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [partPayload],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voice,
                },
              },
            },
          },
        });

        const parts = response.candidates?.[0]?.content?.parts ?? [];
        const audioPart = parts.find((p) => p.inlineData?.data);
        const base64Audio = audioPart?.inlineData?.data;

        if (!base64Audio) {
          throw new Error('لم يُرجِع نموذج الصوت بيانات صوتية صالحة لهذا المقطع.');
        }

        const rawBuffer = Buffer.from(base64Audio, 'base64');
        return ensureWavBuffer(rawBuffer);
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);

        const isDailyQuota = /per_day|PerDay/i.test(msg);
        if (isDailyQuota) {
          dailyExhaustedModels.add(model);
          break; // Switch immediately to the next TTS model in pool
        }

        const isNotFoundOrInvalid = /404|NOT_FOUND|INVALID_ARGUMENT/i.test(msg);
        if (isNotFoundOrInvalid) {
          break; // Switch immediately to the next TTS model in pool
        }

        if (attempt === maxAttemptsPerModel) {
          break;
        }

        const isRateLimit = /429|RESOURCE_EXHAUSTED/i.test(msg);
        await sleep(isRateLimit ? 3000 * attempt : 1200 * attempt);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('فشل توليد الصوت بعد عدة محاولات.');
}

export async function generateSectionAudio(options: {
  sectionId: string;
  voice: VoiceId;
  pace: PaceId;
  includeFootnotes?: boolean;
  customText?: string;
  force?: boolean;
}): Promise<CachedAudioMeta> {
  const { sectionId, voice, pace, includeFootnotes = false, customText, force = false } = options;

  const section = getSectionById(sectionId);
  if (!section) {
    throw new Error(`الفصل المطلوب غير موجود: ${sectionId}`);
  }

  if (!force && !customText) {
    const existing = getCachedSectionMeta(sectionId, voice, pace);
    if (existing && existing.includeFootnotes === includeFootnotes) {
      return existing;
    }
  }

  const jobKey = `${voice}_${pace}_${sectionId}`;
  const activeJob = inFlightJobs.get(jobKey);
  if (activeJob) {
    return activeJob;
  }

  const promise = (async () => {
    const spokenText =
      customText && customText.trim().length > 0
        ? customText.trim()
        : buildSectionSpokenText(section, includeFootnotes);

    // Use 4800-char chunks and synthesize up to 2 chunks concurrently across the model pool
    const chunks = splitArabicTextIntoChunks(spokenText, 4800);
    if (chunks.length === 0) {
      throw new Error('لا يوجد نص صالح لتحويله إلى صوت في هذا الفصل.');
    }

    const wavBuffers: Buffer[] = new Array(chunks.length);
    const concurrency = Math.min(2, chunks.length);
    let nextIdx = 0;

    const workers = Array.from({ length: concurrency }, async () => {
      while (true) {
        const idx = nextIdx++;
        if (idx >= chunks.length) break;
        wavBuffers[idx] = await synthesizeChunkWithRetry(chunks[idx], voice, pace, idx);
      }
    });

    await Promise.all(workers);

    const { wav, durationSeconds } = concatWavBuffers(wavBuffers, 650);

    const wavPath = getSectionWavPath(sectionId, voice, pace);
    const metaPath = getSectionMetaPath(sectionId, voice, pace);
    const tmpPath = `${wavPath}.tmp`;

    fs.writeFileSync(tmpPath, wav);
    fs.renameSync(tmpPath, wavPath);

    const meta: CachedAudioMeta = {
      sectionId,
      voice,
      pace,
      durationSeconds,
      byteLength: wav.length,
      chunkCount: chunks.length,
      includeFootnotes,
      generatedAt: new Date().toISOString(),
      hasCustomText: Boolean(customText && customText.trim().length > 0),
    };

    fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2), 'utf-8');

    // Pre-cache the MP3 version asynchronously in background so HTTP response returns immediately
    ensureMp3Cached(wavPath).catch(() => {});

    return meta;
  })();

  inFlightJobs.set(jobKey, promise);
  try {
    return await promise;
  } finally {
    inFlightJobs.delete(jobKey);
  }
}

/**
 * Starts a server-side background batch generation loop so all chapters generate reliably
 * on the server without depending on long-running browser HTTP connections.
 */
export function startServerBatchGeneration(options: {
  voice: VoiceId;
  pace: PaceId;
  includeFootnotes?: boolean;
  sectionIds?: string[];
}): { started: boolean; alreadyRunning: boolean } {
  if (serverBatchState.isRunning) {
    return { started: false, alreadyRunning: true };
  }

  const {
    voice,
    pace,
    includeFootnotes = false,
    sectionIds = BOOK_SECTIONS.map((s) => s.id),
  } = options;

  serverBatchState.isRunning = true;
  serverBatchState.cancelRequested = false;
  serverBatchState.lastError = null;

  (async () => {
    try {
      for (const secId of sectionIds) {
        if (serverBatchState.cancelRequested) break;
        const existing = getCachedSectionMeta(secId, voice, pace);
        if (existing) {
          // Ensure MP3 is cached for existing WAVs
          const wavPath = getSectionWavPath(secId, voice, pace);
          ensureMp3Cached(wavPath).catch(() => {});
          continue;
        }

        serverBatchState.generatingSectionId = secId;
        try {
          await generateSectionAudio({
            sectionId: secId,
            voice,
            pace,
            includeFootnotes,
            force: false,
          });
        } catch (err) {
          // Retry once after 5s on transient error
          if (serverBatchState.cancelRequested) break;
          await sleep(5000);
          if (serverBatchState.cancelRequested) break;
          try {
            await generateSectionAudio({
              sectionId: secId,
              voice,
              pace,
              includeFootnotes,
              force: false,
            });
          } catch (retryErr) {
            serverBatchState.lastError =
              retryErr instanceof Error ? retryErr.message : 'توقّف التوليد بسبب خطأ في الخدمة.';
            break;
          }
        }
      }
    } finally {
      serverBatchState.isRunning = false;
      serverBatchState.generatingSectionId = null;
      serverBatchState.cancelRequested = false;
    }
  })();

  return { started: true, alreadyRunning: false };
}

export function stopServerBatchGeneration(): void {
  serverBatchState.cancelRequested = true;
}

/**
 * Verifies and enhances Classical Arabic diacritics (تشكيل دقيق) for Irfani passages
 * when a user edits text before regenerating audio.
 */
export async function diacritizeArabicPassage(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';

  const ai = getGeminiClient();
  const response = await ai.models.generateContent({
    model: TEXT_MODEL,
    contents: `أضف التشكيل العربي الكامل والدقيق (الحركات والشدّات والإعراب وضبط المصطلحات العرفانية والفلسفية الإسلامية كالعَمَاء والأَحَدِيَّة والوَاحِدِيَّة والأَعْيَان الثَّابِتَة والبَرْزَخِيَّة والإِنِّيَّة والسِّوَائِيَّة واللَّاهُوت والجَبَرُوت والمَلَكُوت) إلى النص التالي دون تغيير أي كلمة ودون إضافة أي مقدمة أو شرح أو تعليق. أعد النص المشكول فقط:\n\n${trimmed}`,
  });

  const out = response.text?.trim();
  if (!out) {
    throw new Error('لم يتمكن النموذج من ضبط التشكيل للنص.');
  }
  return out;
}
