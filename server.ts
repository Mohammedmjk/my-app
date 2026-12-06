import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  BOOK_PARTS,
  BOOK_SECTIONS,
  getPartById,
  getSectionById,
  getSectionsByPart,
  type PartId,
} from './src/data/bookData';
import {
  clearSectionCache,
  diacritizeArabicPassage,
  generateSectionAudio,
  getAllCacheStatus,
  getSectionWavPath,
  normalizePace,
  normalizeVoice,
  startServerBatchGeneration,
  stopServerBatchGeneration,
} from './server/tts';
import {
  streamConcatenatedMp3Files,
  streamConcatenatedWavFiles,
  streamSingleMp3File,
} from './server/wav';

const PORT = 3000;

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '4mb' }));

  // 1. Get audiobook cache status across all 20 sections
  app.get('/api/audiobook/status', (req, res) => {
    try {
      const voice = normalizeVoice(req.query.voice);
      const pace = normalizePace(req.query.pace);
      const status = getAllCacheStatus(voice, pace);
      res.json(status);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذّر قراءة حالة الكتاب الصوتي.';
      res.status(500).json({ error: message });
    }
  });

  // 1b. Start server-side background batch generation (returns immediately in <5ms, immune to browser timeouts)
  app.post('/api/audiobook/batch/start', (req, res) => {
    try {
      const voice = normalizeVoice(req.body?.voice);
      const pace = normalizePace(req.body?.pace);
      const includeFootnotes = Boolean(req.body?.includeFootnotes);
      const sectionIds = Array.isArray(req.body?.sectionIds)
        ? (req.body.sectionIds as string[])
        : undefined;

      const result = startServerBatchGeneration({
        voice,
        pace,
        includeFootnotes,
        sectionIds,
      });
      res.json({ ok: true, ...result, status: getAllCacheStatus(voice, pace) });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذّر بدء التوليد المتتابع.';
      res.status(500).json({ error: message });
    }
  });

  // 1c. Stop server-side background batch generation
  app.post('/api/audiobook/batch/stop', (_req, res) => {
    stopServerBatchGeneration();
    res.json({ ok: true });
  });

  // 2. Generate (or retrieve cached) WAV audio for a specific section
  app.post('/api/audiobook/generate/:sectionId', async (req, res) => {
    try {
      const { sectionId } = req.params;
      const voice = normalizeVoice(req.body?.voice);
      const pace = normalizePace(req.body?.pace);
      const includeFootnotes = Boolean(req.body?.includeFootnotes);
      const force = Boolean(req.body?.force);
      const customText =
        typeof req.body?.customText === 'string' ? req.body.customText : undefined;

      const meta = await generateSectionAudio({
        sectionId,
        voice,
        pace,
        includeFootnotes,
        customText,
        force,
      });

      res.json({
        ...meta,
        audioUrl: `/api/audiobook/audio/${sectionId}?voice=${voice}&pace=${pace}&v=${encodeURIComponent(meta.generatedAt)}`,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'حدث خطأ أثناء توليد الصوت لهذا الفصل.';
      console.error('[TTS Generate Error]', message);
      res.status(500).json({ error: message });
    }
  });

  // 3. Stream a section WAV with HTTP Range support for smooth HTML5 audio seeking
  app.get('/api/audiobook/audio/:sectionId', (req, res) => {
    try {
      const { sectionId } = req.params;
      const voice = normalizeVoice(req.query.voice);
      const pace = normalizePace(req.query.pace);
      const wavPath = getSectionWavPath(sectionId, voice, pace);

      if (!fs.existsSync(wavPath)) {
        res.status(404).json({ error: 'لم يُولَّد الملف الصوتي لهذا الفصل بعد.' });
        return;
      }

      const stat = fs.statSync(wavPath);
      const fileSize = stat.size;
      const range = req.headers.range;

      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'no-cache');

      if (range) {
        const match = range.match(/bytes=(\d*)-(\d*)/);
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;

        if (start >= fileSize || start > end) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }

        const chunkSize = end - start + 1;
        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
        res.setHeader('Content-Length', String(chunkSize));
        fs.createReadStream(wavPath, { start, end }).pipe(res);
      } else {
        res.setHeader('Content-Length', String(fileSize));
        fs.createReadStream(wavPath).pipe(res);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذّر بث الملف الصوتي.';
      res.status(500).json({ error: message });
    }
  });

  // 4. Download a single section (MP3 default or WAV) as attachment (supports ?meta=1 & ?sliceStart=X&sliceLength=Y)
  app.get('/api/audiobook/download/section/:sectionId', async (req, res) => {
    try {
      const { sectionId } = req.params;
      const section = getSectionById(sectionId);
      if (!section) {
        res.status(404).json({ error: 'الفصل غير موجود.' });
        return;
      }

      const voice = normalizeVoice(req.query.voice);
      const pace = normalizePace(req.query.pace);
      const format = req.query.format === 'wav' ? 'wav' : 'mp3';
      const wavPath = getSectionWavPath(sectionId, voice, pace);

      if (!fs.existsSync(wavPath)) {
        res.status(404).json({ error: 'يرجى توليد الصوت لهذا الفصل أولاً قبل التحميل.' });
        return;
      }

      const orderStr = String(section.order).padStart(2, '0');
      const queryObj = req.query as Record<string, unknown>;
      if (format === 'mp3') {
        await streamSingleMp3File(
          wavPath,
          res,
          {
            asciiFilename: `misbah-al-hidayah-ch${orderStr}.mp3`,
            utf8Filename: `مصباح_الهداية_${orderStr}_${section.label.replace(/\s+/g, '_')}.mp3`,
          },
          queryObj
        );
        return;
      }

      await streamConcatenatedWavFiles(
        [wavPath],
        res,
        {
          asciiFilename: `misbah-al-hidayah-ch${orderStr}.wav`,
          utf8Filename: `مصباح_الهداية_${orderStr}_${section.label.replace(/\s+/g, '_')}.wav`,
        },
        queryObj
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذّر تحميل الفصل الصوتي.';
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      }
    }
  });

  // 5. Download a merged part (MP3 default or WAV) (supports ?meta=1 & ?sliceStart=X&sliceLength=Y)
  app.get('/api/audiobook/download/part/:partId', async (req, res) => {
    try {
      const partId = req.params.partId as PartId;
      const part = getPartById(partId);
      if (!part) {
        res.status(404).json({ error: 'القسم المطلوب غير موجود.' });
        return;
      }

      const voice = normalizeVoice(req.query.voice);
      const pace = normalizePace(req.query.pace);
      const format = req.query.format === 'wav' ? 'wav' : 'mp3';
      const partSections = getSectionsByPart(partId);

      const filePaths = partSections
        .map((s) => getSectionWavPath(s.id, voice, pace))
        .filter((fp) => fs.existsSync(fp));

      if (filePaths.length === 0) {
        res
          .status(404)
          .json({ error: 'لم يتم توليد أي فصل في هذا القسم بعد. قم بتوليد الفصول أولاً.' });
        return;
      }

      const partOrder = String(part.order).padStart(2, '0');
      const queryObj = req.query as Record<string, unknown>;
      if (format === 'mp3') {
        await streamConcatenatedMp3Files(
          filePaths,
          res,
          {
            gapMs: 1200,
            asciiFilename: `misbah-al-hidayah-part${partOrder}.mp3`,
            utf8Filename: `مصباح_الهداية_القسم_${partOrder}.mp3`,
          },
          queryObj
        );
      } else {
        await streamConcatenatedWavFiles(
          filePaths,
          res,
          {
            gapMs: 1200,
            asciiFilename: `misbah-al-hidayah-part${partOrder}.wav`,
            utf8Filename: `مصباح_الهداية_القسم_${partOrder}.wav`,
          },
          queryObj
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذّر دمج وتحميل القسم الصوتي.';
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      }
    }
  });

  // 6. Download the complete merged audiobook (MP3 default or WAV) across all generated sections
  app.get('/api/audiobook/download/full', async (req, res) => {
    try {
      const voice = normalizeVoice(req.query.voice);
      const pace = normalizePace(req.query.pace);
      const format = req.query.format === 'wav' ? 'wav' : 'mp3';

      const filePaths = BOOK_SECTIONS.map((s) => getSectionWavPath(s.id, voice, pace)).filter(
        (fp) => fs.existsSync(fp)
      );

      if (filePaths.length === 0) {
        res
          .status(404)
          .json({ error: 'لم يتم توليد أي فصل صوتي بعد. ابدأ بتوليد الكتاب الصوتي أولاً.' });
        return;
      }

      const isComplete = filePaths.length === BOOK_SECTIONS.length;
      const suffix = isComplete
        ? 'الكامل'
        : `جزئي_${filePaths.length}_من_${BOOK_SECTIONS.length}`;
      const queryObj = req.query as Record<string, unknown>;

      if (format === 'mp3') {
        await streamConcatenatedMp3Files(
          filePaths,
          res,
          {
            gapMs: 1300,
            asciiFilename: isComplete
              ? 'misbah-al-hidayah-complete-audiobook.mp3'
              : `misbah-al-hidayah-partial-${filePaths.length}of${BOOK_SECTIONS.length}.mp3`,
            utf8Filename: `مصباح_الهداية_الكتاب_الصوتي_${suffix}.mp3`,
          },
          queryObj
        );
      } else {
        await streamConcatenatedWavFiles(
          filePaths,
          res,
          {
            gapMs: 1300,
            asciiFilename: isComplete
              ? 'misbah-al-hidayah-complete-audiobook.wav'
              : `misbah-al-hidayah-partial-${filePaths.length}of${BOOK_SECTIONS.length}.wav`,
            utf8Filename: `مصباح_الهداية_الكتاب_الصوتي_${suffix}.wav`,
          },
          queryObj
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذّر دمج وتحميل الكتاب الصوتي الكامل.';
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      }
    }
  });

  // 7. Delete cached section audio to allow clean regeneration
  app.delete('/api/audiobook/cache/:sectionId', (req, res) => {
    try {
      const { sectionId } = req.params;
      const voice = normalizeVoice(req.query.voice);
      const pace = normalizePace(req.query.pace);
      const removed = clearSectionCache(sectionId, voice, pace);
      res.json({ ok: true, removed });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذّر حذف الملف المؤقت.';
      res.status(500).json({ error: message });
    }
  });

  // 8. Verify/enhance Arabic diacritics for custom edited text
  app.post('/api/diacritize', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text : '';
      if (!text.trim()) {
        res.status(400).json({ error: 'النص فارغ.' });
        return;
      }
      const diacritized = await diacritizeArabicPassage(text);
      res.json({ text: diacritized });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذّر ضبط التشكيل للنص.';
      res.status(500).json({ error: message });
    }
  });

  // 9. Health/parts info
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      parts: BOOK_PARTS.length,
      sections: BOOK_SECTIONS.length,
    });
  });

  // Serve Vite dev middleware or production static build
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicDir = path.resolve(process.cwd(), 'public');
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir));
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Misbah al-Hidayah Audiobook Server listening on http://localhost:${PORT}`);
    // Automatically complete any remaining chapters in the background on server startup
    const initialStatus = getAllCacheStatus('Charon', 'contemplative');
    if (!initialStatus.isComplete) {
      startServerBatchGeneration({ voice: 'Charon', pace: 'contemplative' });
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
