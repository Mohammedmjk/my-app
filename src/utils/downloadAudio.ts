export interface ReadyDownloadBlob {
  blobUrl: string;
  filename: string;
  byteLength: number;
}

interface DownloadMetaResponse {
  totalBytes: number;
  mimeType: string;
  asciiFilename: string;
  utf8Filename: string;
  recommendedSliceBytes?: number;
  error?: string;
}

const DEFAULT_SLICE_BYTES = 2 * 1024 * 1024; // 2 MB per HTTP request (16x below Cloud Run's 32MB limit)
const SLICE_CONCURRENCY = 3;

export function withStorageAccessParam(url: string): string {
  const sep = url.includes('?') ? '&' : '?';
  if (url.includes('__storage_access_granted=')) return url;
  return `${url}${sep}__storage_access_granted=1`;
}

/**
 * Keeps the AI Studio MessageChannel fetch bridge warm.
 */
export async function refreshAiStudioAuthSession(): Promise<void> {
  try {
    await fetch('/api/health', { credentials: 'same-origin' });
  } catch {
    // ignore
  }
}

function appendQueryParams(url: string, params: Record<string, string | number>): string {
  const entries = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}${entries}`;
}

function triggerBrowserBlobSave(blobUrl: string, filename: string): void {
  try {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try {
        if (a.parentNode) a.parentNode.removeChild(a);
      } catch {
        // ignore
      }
    }, 1000);
  } catch {
    // User can also click the green 1-click save banner rendered in the UI
  }
}

async function fetchSliceWithRetry(
  baseUrl: string,
  sliceStart: number,
  sliceLength: number,
  maxAttempts = 3
): Promise<Uint8Array> {
  let lastErr: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const sliceUrl = appendQueryParams(baseUrl, {
        sliceStart,
        sliceLength,
      });
      const res = await fetch(sliceUrl, {
        method: 'GET',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        let msg = `فشل تحميل الجزء الصوتي (رمز ${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson?.error) msg = errJson.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const buf = await res.arrayBuffer();
      if (buf.byteLength === 0 && sliceLength > 0) {
        throw new Error('استلم المتصفح جزءاً صوتياً فارغاً من الخادم.');
      }
      return new Uint8Array(buf);
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }

  throw lastErr ?? new Error('تعذّر تحميل أجزاء الملف الصوتي.');
}

/**
 * Downloads an audio or document file reliably inside the AI Studio iframe:
 * - For `/api/audiobook/download/*` endpoints: queries `?meta=1` and downloads the file in 2 MB slices
 *   via `window.fetch()` (which is proxied by `_aistudio-iframe.js` over `MessageChannel`, completely
 *   immune to third-party cookie blocking and Cloud Run's 32 MB single-response limit).
 * - Reports real-time byte progress (`0% -> 100%`) as slices arrive.
 * - Assembles the complete `Blob` in browser RAM, triggers `<a download>`, and returns `{ blobUrl, filename, byteLength }`
 *   so the UI also renders a 1-click green "Save to device now" button.
 */
export async function downloadAudioFile(
  url: string,
  fallbackFilename: string,
  onProgress?: (loadedBytes: number, totalBytes: number) => void
): Promise<ReadyDownloadBlob> {
  const isAudiobookDownload = url.includes('/api/audiobook/download/');

  if (isAudiobookDownload) {
    const metaUrl = appendQueryParams(url, { meta: 1 });
    const metaRes = await fetch(metaUrl, {
      method: 'GET',
      credentials: 'same-origin',
    });

    if (!metaRes.ok) {
      let errMsg = 'تعذّر تجهيز الملف الصوتي للتحميل.';
      try {
        const errData = (await metaRes.json()) as { error?: string };
        if (errData?.error) errMsg = errData.error;
      } catch {
        // ignore
      }
      throw new Error(errMsg);
    }

    const meta = (await metaRes.json()) as DownloadMetaResponse;
    const totalBytes = Number(meta.totalBytes || 0);
    if (totalBytes <= 0) {
      throw new Error('حجم الملف الصوتي صفر، يرجى التأكد من توليد الفصول أولاً.');
    }

    const sliceBytes = meta.recommendedSliceBytes || DEFAULT_SLICE_BYTES;
    const filename = meta.utf8Filename || meta.asciiFilename || fallbackFilename;
    const mimeType = meta.mimeType || (filename.toLowerCase().endsWith('.wav') ? 'audio/wav' : 'audio/mpeg');

    const slicesSpec: { index: number; start: number; length: number }[] = [];
    let offset = 0;
    let idx = 0;
    while (offset < totalBytes) {
      const len = Math.min(sliceBytes, totalBytes - offset);
      slicesSpec.push({ index: idx, start: offset, length: len });
      offset += len;
      idx++;
    }

    const orderedChunks: Uint8Array[] = new Array(slicesSpec.length);
    let loadedBytes = 0;
    let cursor = 0;

    if (onProgress) {
      onProgress(0, totalBytes);
    }

    const workerCount = Math.min(SLICE_CONCURRENCY, slicesSpec.length);
    const workers = Array.from({ length: workerCount }, async () => {
      while (true) {
        const currentIdx = cursor++;
        if (currentIdx >= slicesSpec.length) break;
        const spec = slicesSpec[currentIdx];
        const chunk = await fetchSliceWithRetry(url, spec.start, spec.length);
        orderedChunks[spec.index] = chunk;
        loadedBytes += chunk.byteLength;
        if (onProgress) {
          onProgress(Math.min(loadedBytes, totalBytes), totalBytes);
        }
      }
    });

    await Promise.all(workers);

    const blob = new Blob(orderedChunks as BlobPart[], { type: mimeType });
    const blobUrl = URL.createObjectURL(blob);
    triggerBrowserBlobSave(blobUrl, filename);

    return {
      blobUrl,
      filename,
      byteLength: blob.size,
    };
  }

  // Standard single-request download for static files (e.g. PDF under 32MB)
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'same-origin',
  });

  if (!res.ok) {
    throw new Error(`تعذّر تحميل الملف (رمز ${res.status}).`);
  }

  const contentTypeHeader = (res.headers.get('Content-Type') || '').split(';')[0].trim();
  const mimeType =
    contentTypeHeader ||
    (fallbackFilename.toLowerCase().endsWith('.pdf')
      ? 'application/pdf'
      : fallbackFilename.toLowerCase().endsWith('.mp3')
        ? 'audio/mpeg'
        : 'audio/wav');

  const totalBytes = Number(res.headers.get('Content-Length') || 0);
  const arrayBuffer = await res.arrayBuffer();
  if (onProgress) {
    onProgress(arrayBuffer.byteLength, totalBytes || arrayBuffer.byteLength);
  }

  const blob = new Blob([arrayBuffer], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  triggerBrowserBlobSave(blobUrl, fallbackFilename);

  return {
    blobUrl,
    filename: fallbackFilename,
    byteLength: blob.size,
  };
}

