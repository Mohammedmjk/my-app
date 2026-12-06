import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import type { Response } from 'express';

export interface WavHeaderInfo {
  audioFormat: number;
  numChannels: number;
  sampleRate: number;
  bitsPerSample: number;
  blockAlign: number;
  byteRate: number;
  dataOffset: number;
  dataLength: number;
  durationSeconds: number;
}

/**
 * Parses RIFF/WAVE headers cleanly without assuming a fixed 44-byte header size.
 */
export function parseWavBuffer(buf: Buffer): WavHeaderInfo {
  if (buf.length < 44) {
    throw new Error('ملف الصوت WAV غير مكتمل أو تالف (حجم أصغر من الترويسة).');
  }
  const riff = buf.toString('ascii', 0, 4);
  const wave = buf.toString('ascii', 8, 12);
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    throw new Error('تنسيق الصوت المستلم ليس ملف WAV قياسياً.');
  }

  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataLength = 0;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const chunkDataStart = offset + 8;

    if (chunkId === 'fmt ' && chunkDataStart + 16 <= buf.length) {
      audioFormat = buf.readUInt16LE(chunkDataStart);
      numChannels = buf.readUInt16LE(chunkDataStart + 2);
      sampleRate = buf.readUInt32LE(chunkDataStart + 4);
      bitsPerSample = buf.readUInt16LE(chunkDataStart + 14);
    } else if (chunkId === 'data') {
      dataOffset = chunkDataStart;
      dataLength = Math.min(chunkSize, buf.length - chunkDataStart);
      break;
    }

    offset = chunkDataStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0) {
    throw new Error('تعذّر العثور على مقطع البيانات الصوتية داخل ملف WAV.');
  }

  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const durationSeconds = byteRate > 0 ? dataLength / byteRate : 0;

  return {
    audioFormat,
    numChannels,
    sampleRate,
    bitsPerSample,
    blockAlign,
    byteRate,
    dataOffset,
    dataLength,
    durationSeconds,
  };
}

/**
 * Reads just the header region of a WAV file on disk without loading full PCM into memory.
 */
export function parseWavFileHeader(filePath: string): WavHeaderInfo {
  const stat = fs.statSync(filePath);
  const readBytes = Math.min(stat.size, 4096);
  const fd = fs.openSync(filePath, 'r');
  try {
    const headerBuf = Buffer.alloc(readBytes);
    fs.readSync(fd, headerBuf, 0, readBytes, 0);

    if (headerBuf.length < 44) {
      throw new Error(`Invalid WAV file: ${filePath}`);
    }
    const riff = headerBuf.toString('ascii', 0, 4);
    const wave = headerBuf.toString('ascii', 8, 12);
    if (riff !== 'RIFF' || wave !== 'WAVE') {
      throw new Error(`Not a RIFF/WAVE file: ${filePath}`);
    }

    let audioFormat = 1;
    let numChannels = 1;
    let sampleRate = 24000;
    let bitsPerSample = 16;
    let dataOffset = -1;
    let dataLength = 0;

    let offset = 12;
    while (offset + 8 <= headerBuf.length) {
      const chunkId = headerBuf.toString('ascii', offset, offset + 4);
      const chunkSize = headerBuf.readUInt32LE(offset + 4);
      const chunkDataStart = offset + 8;

      if (chunkId === 'fmt ' && chunkDataStart + 16 <= headerBuf.length) {
        audioFormat = headerBuf.readUInt16LE(chunkDataStart);
        numChannels = headerBuf.readUInt16LE(chunkDataStart + 2);
        sampleRate = headerBuf.readUInt32LE(chunkDataStart + 4);
        bitsPerSample = headerBuf.readUInt16LE(chunkDataStart + 14);
      } else if (chunkId === 'data') {
        dataOffset = chunkDataStart;
        dataLength = Math.min(chunkSize, Math.max(0, stat.size - chunkDataStart));
        break;
      }

      offset = chunkDataStart + chunkSize + (chunkSize % 2);
    }

    if (dataOffset < 0) {
      throw new Error(`No data chunk found in WAV file: ${filePath}`);
    }

    const blockAlign = (numChannels * bitsPerSample) / 8;
    const byteRate = sampleRate * blockAlign;
    const durationSeconds = byteRate > 0 ? dataLength / byteRate : 0;

    return {
      audioFormat,
      numChannels,
      sampleRate,
      bitsPerSample,
      blockAlign,
      byteRate,
      dataOffset,
      dataLength,
      durationSeconds,
    };
  } finally {
    fs.closeSync(fd);
  }
}

export function createWavHeader(
  pcmDataLength: number,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const header = Buffer.alloc(44);
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcmDataLength, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcmDataLength, 40);
  return header;
}

export function createSilencePcm(
  durationMs: number,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const samples = Math.floor((sampleRate * durationMs) / 1000);
  return Buffer.alloc(samples * blockAlign, 0);
}

/**
 * Concatenates multiple unary WAV buffers into a single valid WAV file with natural pauses between chunks.
 */
export function concatWavBuffers(
  wavBuffers: Buffer[],
  gapMs = 450
): { wav: Buffer; durationSeconds: number; sampleRate: number } {
  if (wavBuffers.length === 0) {
    throw new Error('لا توجد مقاطع صوتية لدمجها.');
  }

  if (wavBuffers.length === 1) {
    const info = parseWavBuffer(wavBuffers[0]);
    return {
      wav: wavBuffers[0],
      durationSeconds: info.durationSeconds,
      sampleRate: info.sampleRate,
    };
  }

  const parsed = wavBuffers.map((buf) => ({
    buf,
    info: parseWavBuffer(buf),
  }));

  const { sampleRate, numChannels, bitsPerSample, byteRate } = parsed[0].info;
  const silence = gapMs > 0 ? createSilencePcm(gapMs, sampleRate, numChannels, bitsPerSample) : null;

  const pcmParts: Buffer[] = [];
  let totalPcmBytes = 0;

  parsed.forEach((item, index) => {
    const pcm = item.buf.subarray(
      item.info.dataOffset,
      item.info.dataOffset + item.info.dataLength
    );
    pcmParts.push(pcm);
    totalPcmBytes += pcm.length;

    if (silence && index < parsed.length - 1) {
      pcmParts.push(silence);
      totalPcmBytes += silence.length;
    }
  });

  const header = createWavHeader(totalPcmBytes, sampleRate, numChannels, bitsPerSample);
  const wav = Buffer.concat([header, ...pcmParts], 44 + totalPcmBytes);
  const durationSeconds = byteRate > 0 ? totalPcmBytes / byteRate : 0;

  return { wav, durationSeconds, sampleRate };
}

function writeBufferWithBackpressure(res: Response, chunk: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (res.writableEnded || res.destroyed) {
      resolve();
      return;
    }
    const ok = res.write(chunk);
    if (ok) {
      resolve();
    } else {
      const onDrain = () => {
        cleanup();
        resolve();
      };
      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };
      const onClose = () => {
        cleanup();
        resolve();
      };
      const cleanup = () => {
        res.off('drain', onDrain);
        res.off('error', onError);
        res.off('close', onClose);
      };
      res.once('drain', onDrain);
      res.once('error', onError);
      res.once('close', onClose);
    }
  });
}

function pipeFileSlice(
  filePath: string,
  start: number,
  length: number,
  res: Response
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (length <= 0 || res.writableEnded || res.destroyed) {
      resolve();
      return;
    }
    const stream = fs.createReadStream(filePath, {
      start,
      end: start + length - 1,
      highWaterMark: 64 * 1024,
    });
    stream.on('error', reject);
    stream.on('end', resolve);
    res.once('close', () => {
      stream.destroy();
      resolve();
    });
    stream.pipe(res, { end: false });
  });
}

/**
 * Streams a merged lossless WAV file from multiple cached chapter WAV files directly to HTTP response
 * (or serves metadata / 2MB byte slices for chunked browser downloads).
 */
export async function streamConcatenatedWavFiles(
  filePaths: string[],
  res: Response,
  options: { gapMs?: number; asciiFilename: string; utf8Filename: string },
  query: Record<string, unknown> = {}
): Promise<void> {
  if (filePaths.length === 0) {
    res.status(400).json({ error: 'لا توجد فصول صوتية مُولَّدة للتحميل بعد.' });
    return;
  }
  const plan = buildWavDownloadPlan(filePaths, options);
  await serveAudioDownloadPlan(query, res, plan);
}

const mp3EncodingJobs = new Map<string, Promise<string>>();

/**
 * Ensures a 24kHz mono 48kbps CBR frame-clean MP3 file exists on disk alongside the given WAV file.
 * Caching the MP3 on disk allows single-chapter and merged full-book MP3 downloads to stream in <0.1s
 * with exact Content-Length, zero on-the-fly CPU timeout, and under Cloud Run's 32MB limit.
 */
export async function ensureMp3Cached(wavFilePath: string): Promise<string> {
  const mp3FilePath = wavFilePath.replace(/\.wav$/i, '.mp3');
  if (fs.existsSync(mp3FilePath)) {
    try {
      const stat = fs.statSync(mp3FilePath);
      if (stat.size > 100) {
        return mp3FilePath;
      }
    } catch {
      // re-encode below
    }
  }

  const active = mp3EncodingJobs.get(mp3FilePath);
  if (active) return active;

  const job = new Promise<string>((resolve, reject) => {
    const tmpPath = `${mp3FilePath}.tmp.${process.pid}`;
    const ff = spawn('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      wavFilePath,
      '-vn',
      '-ar',
      '24000',
      '-ac',
      '1',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '48k',
      '-compression_level',
      '0',
      '-write_xing',
      '0',
      '-id3v2_version',
      '0',
      '-f',
      'mp3',
      tmpPath,
    ]);

    ff.on('error', (err) => {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      reject(err);
    });

    ff.on('close', (code) => {
      if (code === 0 && fs.existsSync(tmpPath)) {
        try {
          fs.renameSync(tmpPath, mp3FilePath);
          resolve(mp3FilePath);
        } catch (err) {
          reject(err);
        }
      } else {
        try {
          if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        reject(new Error(`ffmpeg exited with code ${code}`));
      }
    });
  });

  mp3EncodingJobs.set(mp3FilePath, job);
  try {
    return await job;
  } finally {
    mp3EncodingJobs.delete(mp3FilePath);
  }
}

let cachedSilenceMp3: Buffer | null = null;

async function getSilenceMp3Buffer(): Promise<Buffer> {
  if (cachedSilenceMp3) return cachedSilenceMp3;

  const cacheDir = path.resolve(process.cwd(), '.audio-cache');
  fs.mkdirSync(cacheDir, { recursive: true });
  const silencePath = path.join(cacheDir, 'silence_24k_48k.mp3');

  if (fs.existsSync(silencePath)) {
    try {
      const buf = fs.readFileSync(silencePath);
      if (buf.length > 100) {
        cachedSilenceMp3 = buf;
        return buf;
      }
    } catch {
      // regenerate
    }
  }

  await new Promise<void>((resolve, reject) => {
    const ff = spawn('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=24000:cl=mono',
      '-t',
      '1.2',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '48k',
      '-write_xing',
      '0',
      '-id3v2_version',
      '0',
      '-f',
      'mp3',
      silencePath,
    ]);
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exit ${code}`))));
  });

  cachedSilenceMp3 = fs.readFileSync(silencePath);
  return cachedSilenceMp3;
}

export type VirtualSegment =
  | {
      type: 'buffer';
      buffer: Buffer;
      byteLength: number;
    }
  | {
      type: 'file';
      filePath: string;
      fileOffset: number;
      byteLength: number;
    };

export interface AudioDownloadPlan {
  mimeType: 'audio/mpeg' | 'audio/wav';
  asciiFilename: string;
  utf8Filename: string;
  totalBytes: number;
  segments: VirtualSegment[];
}

export async function buildMp3DownloadPlan(
  wavFilePaths: string[],
  options: { gapMs?: number; asciiFilename: string; utf8Filename: string }
): Promise<AudioDownloadPlan> {
  const mp3Paths: string[] = [];
  for (const wavPath of wavFilePaths) {
    const mp3Path = await ensureMp3Cached(wavPath);
    mp3Paths.push(mp3Path);
  }

  const silenceBuf =
    mp3Paths.length > 1 && (options.gapMs ?? 1200) > 0 ? await getSilenceMp3Buffer() : null;

  const segments: VirtualSegment[] = [];
  let totalBytes = 0;

  mp3Paths.forEach((mp3Path, idx) => {
    const size = fs.statSync(mp3Path).size;
    segments.push({
      type: 'file',
      filePath: mp3Path,
      fileOffset: 0,
      byteLength: size,
    });
    totalBytes += size;

    if (silenceBuf && idx < mp3Paths.length - 1) {
      segments.push({
        type: 'buffer',
        buffer: silenceBuf,
        byteLength: silenceBuf.length,
      });
      totalBytes += silenceBuf.length;
    }
  });

  return {
    mimeType: 'audio/mpeg',
    asciiFilename: options.asciiFilename,
    utf8Filename: options.utf8Filename,
    totalBytes,
    segments,
  };
}

export function buildWavDownloadPlan(
  wavFilePaths: string[],
  options: { gapMs?: number; asciiFilename: string; utf8Filename: string }
): AudioDownloadPlan {
  if (wavFilePaths.length === 1) {
    const size = fs.statSync(wavFilePaths[0]).size;
    return {
      mimeType: 'audio/wav',
      asciiFilename: options.asciiFilename,
      utf8Filename: options.utf8Filename,
      totalBytes: size,
      segments: [
        {
          type: 'file',
          filePath: wavFilePaths[0],
          fileOffset: 0,
          byteLength: size,
        },
      ],
    };
  }

  const gapMs = options.gapMs ?? 1200;
  const entries = wavFilePaths.map((filePath) => ({
    filePath,
    info: parseWavFileHeader(filePath),
  }));

  const { sampleRate, numChannels, bitsPerSample } = entries[0].info;
  const silence =
    gapMs > 0 ? createSilencePcm(gapMs, sampleRate, numChannels, bitsPerSample) : null;

  let totalPcmBytes = 0;
  entries.forEach((entry, idx) => {
    totalPcmBytes += entry.info.dataLength;
    if (silence && idx < entries.length - 1) {
      totalPcmBytes += silence.length;
    }
  });

  const header = createWavHeader(totalPcmBytes, sampleRate, numChannels, bitsPerSample);
  const segments: VirtualSegment[] = [
    {
      type: 'buffer',
      buffer: header,
      byteLength: header.length,
    },
  ];

  entries.forEach((entry, idx) => {
    segments.push({
      type: 'file',
      filePath: entry.filePath,
      fileOffset: entry.info.dataOffset,
      byteLength: entry.info.dataLength,
    });
    if (silence && idx < entries.length - 1) {
      segments.push({
        type: 'buffer',
        buffer: silence,
        byteLength: silence.length,
      });
    }
  });

  return {
    mimeType: 'audio/wav',
    asciiFilename: options.asciiFilename,
    utf8Filename: options.utf8Filename,
    totalBytes: header.length + totalPcmBytes,
    segments,
  };
}

export function readVirtualSlice(
  plan: AudioDownloadPlan,
  sliceStart: number,
  sliceLength: number
): Buffer {
  const MAX_SLICE = 8 * 1024 * 1024; // Cap single slice at 8MB (well under Cloud Run 32MB limit)
  const clampedLength = Math.max(1, Math.min(sliceLength, MAX_SLICE));
  const start = Math.max(0, Math.min(sliceStart, plan.totalBytes));
  const end = Math.max(start, Math.min(start + clampedLength, plan.totalBytes));
  const outLen = end - start;

  if (outLen <= 0) {
    return Buffer.alloc(0);
  }

  const out = Buffer.allocUnsafe(outLen);
  let writeOffset = 0;
  let cursor = 0;

  for (const seg of plan.segments) {
    const segStart = cursor;
    const segEnd = cursor + seg.byteLength;
    cursor = segEnd;

    if (segEnd <= start) continue;
    if (segStart >= end) break;

    const relStart = Math.max(start, segStart) - segStart;
    const relEnd = Math.min(end, segEnd) - segStart;
    const copyLen = relEnd - relStart;

    if (seg.type === 'buffer') {
      seg.buffer.copy(out, writeOffset, relStart, relEnd);
    } else {
      const fd = fs.openSync(seg.filePath, 'r');
      try {
        let bytesReadTotal = 0;
        while (bytesReadTotal < copyLen) {
          const r = fs.readSync(
            fd,
            out,
            writeOffset + bytesReadTotal,
            copyLen - bytesReadTotal,
            seg.fileOffset + relStart + bytesReadTotal
          );
          if (r <= 0) break;
          bytesReadTotal += r;
        }
      } finally {
        fs.closeSync(fd);
      }
    }

    writeOffset += copyLen;
  }

  return writeOffset === outLen ? out : out.subarray(0, writeOffset);
}

/**
 * Serves an AudioDownloadPlan either as:
 * 1. JSON metadata (`?meta=1`) for chunked client fetch
 * 2. A fast binary slice (`?sliceStart=X&sliceLength=Y`) <= 2-4MB to stay far under Cloud Run's 32MB limit
 * 3. A complete direct stream when requested without slice params
 */
export async function serveAudioDownloadPlan(
  query: Record<string, unknown>,
  res: Response,
  plan: AudioDownloadPlan
): Promise<void> {
  if (query.meta === '1' || query.meta === 'true') {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      totalBytes: plan.totalBytes,
      mimeType: plan.mimeType,
      asciiFilename: plan.asciiFilename,
      utf8Filename: plan.utf8Filename,
      recommendedSliceBytes: 2 * 1024 * 1024, // 2 MB per request
    });
    return;
  }

  if (query.sliceStart !== undefined) {
    const sliceStart = Math.max(0, parseInt(String(query.sliceStart), 10) || 0);
    const sliceLength = Math.max(
      1,
      parseInt(String(query.sliceLength ?? 2 * 1024 * 1024), 10) || 2 * 1024 * 1024
    );
    const chunk = readVirtualSlice(plan, sliceStart, sliceLength);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(chunk.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');
    res.end(chunk);
    return;
  }

  const encodedUtf8 = encodeURIComponent(plan.utf8Filename);
  res.setHeader('Content-Type', plan.mimeType);
  res.setHeader('Content-Length', String(plan.totalBytes));
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${plan.asciiFilename}"; filename*=UTF-8''${encodedUtf8}`
  );
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');

  for (const seg of plan.segments) {
    if (res.destroyed || res.writableEnded) break;
    if (seg.type === 'buffer') {
      await writeBufferWithBackpressure(res, seg.buffer);
    } else {
      await pipeFileSlice(seg.filePath, seg.fileOffset, seg.byteLength, res);
    }
  }

  if (!res.writableEnded && !res.destroyed) {
    res.end();
  }
}

/**
 * Streams a single chapter MP3 file directly from the on-disk MP3 cache with exact Content-Length.
 */
export async function streamSingleMp3File(
  wavFilePath: string,
  res: Response,
  options: { asciiFilename: string; utf8Filename: string },
  query: Record<string, unknown> = {}
): Promise<void> {
  const plan = await buildMp3DownloadPlan([wavFilePath], options);
  await serveAudioDownloadPlan(query, res, plan);
}

/**
 * Streams a merged MP3 file across multiple cached chapters in <0.1s by concatenating their
 * pre-cached 24kHz mono CBR MP3 frames and inter-chapter silence directly from disk.
 */
export async function streamConcatenatedMp3Files(
  wavFilePaths: string[],
  res: Response,
  options: { gapMs?: number; asciiFilename: string; utf8Filename: string },
  query: Record<string, unknown> = {}
): Promise<void> {
  if (wavFilePaths.length === 0) {
    res.status(400).json({ error: 'لا توجد فصول صوتية مُولَّدة للتحميل بعد.' });
    return;
  }
  const plan = await buildMp3DownloadPlan(wavFilePaths, options);
  await serveAudioDownloadPlan(query, res, plan);
}

