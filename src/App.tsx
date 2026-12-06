import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Download, X } from 'lucide-react';
import {
  BOOK_SECTIONS,
  buildSectionSpokenText,
  getSectionById,
  getSectionsByPart,
  type PartId,
} from './data/bookData';
import { TtsBar } from './components/TtsBar';
import { IS_BUNDLED_APP } from './offline/config';
import {
  bundledAudioUrl,
  bundledTrack,
  loadBundledManifest,
  loadBundledStatus,
} from './offline/manifest';
import { tts, useTtsSnapshot } from './offline/tts';
import { TopBar } from './components/TopBar';
import { BookIndexSidebar } from './components/BookIndexSidebar';
import { ReaderCanvas } from './components/ReaderCanvas';
import { AudiobookStudio } from './components/AudiobookStudio';
import { GlossaryView } from './components/GlossaryView';
import { PdfViewer } from './components/PdfViewer';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import {
  formatBytes,
  type AudiobookStatusResponse,
  type FontScale,
  type PaceId,
  type SectionAudioStatus,
  type ViewTab,
  type VoiceId,
} from './types/audiobook';
import {
  downloadAudioFile,
  refreshAiStudioAuthSession,
  withStorageAccessParam,
  type ReadyDownloadBlob,
} from './utils/downloadAudio';

const PLAYBACK_RATES = [0.75, 0.85, 1, 1.15, 1.25] as const;

function readStorage<T>(key: string, fallback: T): T {
  try {
    const val = window.localStorage.getItem(key);
    if (!val) return fallback;
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ViewTab>('reader');
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    readStorage('misbah_dark', false)
  );
  const [fontScale, setFontScale] = useState<FontScale>(() =>
    readStorage('misbah_font_scale', 'md')
  );
  const [voice, setVoice] = useState<VoiceId>(() =>
    readStorage('misbah_voice', 'Charon')
  );
  const [pace, setPace] = useState<PaceId>(() =>
    readStorage('misbah_pace', 'contemplative')
  );
  const [includeFootnotes, setIncludeFootnotes] = useState<boolean>(false);

  const [selectedSectionId, setSelectedSectionId] = useState<string>(() => {
    const stored = readStorage<string>('misbah_section', BOOK_SECTIONS[0].id);
    return getSectionById(stored) ? stored : BOOK_SECTIONS[0].id;
  });
  const [pdfPage, setPdfPage] = useState<number>(5);
  const [mobileIndexOpen, setMobileIndexOpen] = useState<boolean>(false);

  // Server audio cache status
  const [status, setStatus] = useState<AudiobookStatusResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Generation state
  const [generatingSectionId, setGeneratingSectionId] = useState<string | null>(null);
  const [isBatchRunning, setIsBatchRunning] = useState<boolean>(false);
  const batchCancelRef = useRef<boolean>(false);

  // Audio playback state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingSectionId, setPlayingSectionId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);
  const ttsState = useTtsSnapshot();

  const readerScrollRef = useRef<HTMLDivElement | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem('misbah_dark', JSON.stringify(darkMode));
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem('misbah_font_scale', JSON.stringify(fontScale));
      window.localStorage.setItem('misbah_voice', JSON.stringify(voice));
      window.localStorage.setItem('misbah_pace', JSON.stringify(pace));
      window.localStorage.setItem('misbah_section', JSON.stringify(selectedSectionId));
    } catch {
      // ignore
    }
  }, [fontScale, voice, pace, selectedSectionId]);

  const statusMap = useMemo<Record<string, SectionAudioStatus>>(() => {
    const map: Record<string, SectionAudioStatus> = {};
    if (status?.sections) {
      for (const s of status.sections) {
        map[s.sectionId] = s;
      }
    }
    return map;
  }, [status]);

  const fetchStatus = useCallback(async () => {
    if (IS_BUNDLED_APP) {
      const bundled = await loadBundledStatus();
      setStatus(bundled);
      return bundled;
    }
    const url = withStorageAccessParam(
      `/api/audiobook/status?voice=${encodeURIComponent(voice)}&pace=${encodeURIComponent(pace)}`
    );
    try {
      let res: Response;
      try {
        res = await fetch(url, { credentials: 'same-origin' });
        if ((res.headers.get('Content-Type') || '').includes('text/html')) {
          throw new Error('AUTH_REDIRECT');
        }
      } catch {
        await refreshAiStudioAuthSession();
        res = await fetch(url, { credentials: 'same-origin' });
      }
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'تعذّر جلب حالة الملفات الصوتية.');
      }
      const data = (await res.json()) as AudiobookStatusResponse;
      setStatus(data);
      return data;
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message !== 'Failed to fetch'
          ? err.message
          : 'تعذّر الاتصال بالخادم مؤقتاً، يرجى المحاولة مرة أخرى.'
      );
      return null;
    }
  }, [voice, pace]);

  useEffect(() => {
    fetchStatus();
    if (IS_BUNDLED_APP) return;
    // Keep the container's 5-minute Nginx auth_token_cache warm while the app is open
    const interval = window.setInterval(() => {
      refreshAiStudioAuthSession();
    }, 210000);
    return () => window.clearInterval(interval);
  }, [fetchStatus]);

  // Stop audio playback cleanly if voice or pace changes
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setIsPlaying(false);
    setPlayingSectionId(null);
    setCurrentTime(0);
    setDuration(0);
  }, [voice, pace]);

  const selectedSection = useMemo(
    () => getSectionById(selectedSectionId) ?? BOOK_SECTIONS[0],
    [selectedSectionId]
  );

  const selectedIndex = useMemo(
    () => BOOK_SECTIONS.findIndex((s) => s.id === selectedSection.id),
    [selectedSection.id]
  );

  const prevSection = selectedIndex > 0 ? BOOK_SECTIONS[selectedIndex - 1] : null;
  const nextSection =
    selectedIndex >= 0 && selectedIndex < BOOK_SECTIONS.length - 1
      ? BOOK_SECTIONS[selectedIndex + 1]
      : null;

  const playingSection = useMemo(
    () => (playingSectionId ? getSectionById(playingSectionId) ?? null : null),
    [playingSectionId]
  );

  const playingIndex = useMemo(
    () => (playingSectionId ? BOOK_SECTIONS.findIndex((s) => s.id === playingSectionId) : -1),
    [playingSectionId]
  );

  const selectSection = useCallback((sectionId: string) => {
    setSelectedSectionId(sectionId);
    setActiveTab('reader');
    if (readerScrollRef.current) {
      readerScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const startTtsForSection = useCallback(
    (sectionId: string) => {
      const section = getSectionById(sectionId);
      if (!section) return;
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
      setIsPlaying(false);
      setPlayingSectionId(sectionId);
      setErrorMessage(null);
      tts.play(sectionId, buildSectionSpokenText(section, includeFootnotes));
    },
    [includeFootnotes]
  );

  const loadAndPlaySection = useCallback(
    async (sectionId: string, cacheBust?: string) => {
      const audio = audioRef.current;
      if (!audio) return;

      if (IS_BUNDLED_APP) {
        await loadBundledManifest();
        const track = bundledTrack(sectionId);
        if (!track) {
          startTtsForSection(sectionId);
          return;
        }
        tts.stop();
        setErrorMessage(null);
        setIsLoadingAudio(true);
        setPlayingSectionId(sectionId);
        try {
          audio.src = bundledAudioUrl(track);
          audio.playbackRate = playbackRate;
          audio.load();
          await audio.play();
          setIsPlaying(true);
        } catch {
          setErrorMessage('تعذّر تشغيل التسجيل المدمج لهذا الفصل.');
          setIsPlaying(false);
        } finally {
          setIsLoadingAudio(false);
        }
        return;
      }

      setErrorMessage(null);
      setIsLoadingAudio(true);
      setPlayingSectionId(sectionId);

      const stamp = cacheBust || statusMap[sectionId]?.generatedAt || String(Date.now());
      const src = `/api/audiobook/audio/${sectionId}?voice=${encodeURIComponent(voice)}&pace=${encodeURIComponent(pace)}&v=${encodeURIComponent(stamp)}`;

      try {
        audio.src = src;
        audio.playbackRate = playbackRate;
        audio.load();
        await audio.play();
        setIsPlaying(true);
      } catch (err) {
        const msg =
          err instanceof Error && err.name !== 'AbortError'
            ? 'تعذّر تشغيل الملف الصوتي في المتصفح. حاول الضغط على زر التشغيل مرة أخرى.'
            : null;
        if (msg) setErrorMessage(msg);
        setIsPlaying(false);
      } finally {
        setIsLoadingAudio(false);
      }
    },
    [voice, pace, playbackRate, statusMap, startTtsForSection]
  );

  const generateSection = useCallback(
    async (
      sectionId: string,
      opts?: { force?: boolean; customText?: string }
    ): Promise<{ generatedAt: string } | null> => {
      if (IS_BUNDLED_APP) {
        // No server inside the app: read the chapter with the device voice instead.
        startTtsForSection(sectionId);
        return null;
      }
      setErrorMessage(null);
      setGeneratingSectionId(sectionId);
      const url = withStorageAccessParam(`/api/audiobook/generate/${sectionId}`);
      const payload = JSON.stringify({
        voice,
        pace,
        includeFootnotes,
        force: Boolean(opts?.force),
        customText: opts?.customText,
      });

      try {
        let res: Response;
        try {
          res = await fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
          });
          if ((res.headers.get('Content-Type') || '').includes('text/html')) {
            throw new Error('AUTH_REDIRECT');
          }
        } catch {
          await refreshAiStudioAuthSession();
          res = await fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
          });
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'فشل توليد الصوت لهذا الفصل.');
        }
        await fetchStatus();
        return { generatedAt: data.generatedAt || String(Date.now()) };
      } catch (err) {
        setErrorMessage(
          err instanceof Error && err.message !== 'Failed to fetch'
            ? err.message
            : 'انقطع الاتصال المؤقت بالخادم، يرجى إعادة المحاولة.'
        );
        return null;
      } finally {
        setGeneratingSectionId(null);
      }
    },
    [voice, pace, includeFootnotes, fetchStatus, startTtsForSection]
  );

  const handlePlayOrGenerate = useCallback(
    async (sectionId: string, opts?: { force?: boolean; customText?: string }) => {
      const audio = audioRef.current;

      // Bundled app: chapters without a recording are read by the device voice.
      if (IS_BUNDLED_APP && !opts?.force && !opts?.customText) {
        await loadBundledManifest();
        if (!bundledTrack(sectionId)) {
          if (ttsState.sectionId === sectionId && ttsState.totalChunks > 0) {
            if (ttsState.playing) tts.pause();
            else tts.resume();
          } else {
            startTtsForSection(sectionId);
          }
          return;
        }
      }

      // Toggle pause/resume if clicking the already active chapter without forcing regeneration
      if (
        !opts?.force &&
        !opts?.customText &&
        playingSectionId === sectionId &&
        audio &&
        audio.src
      ) {
        if (isPlaying) {
          audio.pause();
          setIsPlaying(false);
        } else {
          try {
            await audio.play();
            setIsPlaying(true);
          } catch {
            await loadAndPlaySection(sectionId);
          }
        }
        return;
      }

      const isReady = Boolean(statusMap[sectionId]?.ready);
      if (isReady && !opts?.force && !opts?.customText) {
        await loadAndPlaySection(sectionId);
        return;
      }

      const result = await generateSection(sectionId, opts);
      if (result) {
        await loadAndPlaySection(sectionId, result.generatedAt);
      }
    },
    [playingSectionId, isPlaying, statusMap, loadAndPlaySection, generateSection, ttsState, startTtsForSection]
  );

  const [isDownloadingPrimary, setIsDownloadingPrimary] = useState<boolean>(false);
  const [primaryDownloadPct, setPrimaryDownloadPct] = useState<number>(0);
  const [readyPrimaryDownload, setReadyPrimaryDownload] =
    useState<ReadyDownloadBlob | null>(null);
  const autoDownloadOnCompleteRef = useRef<boolean>(false);

  const triggerFileDownload = useCallback(async (url: string) => {
    setIsDownloadingPrimary(true);
    setPrimaryDownloadPct(0);
    setErrorMessage(null);
    try {
      const result = await downloadAudioFile(
        url,
        'مصباح_الهداية_الكتاب_الصوتي_الكامل.mp3',
        (loaded, total) => {
          if (total > 0) {
            setPrimaryDownloadPct(Math.min(100, Math.round((loaded / total) * 100)));
          }
        }
      );
      if (result) {
        setReadyPrimaryDownload(result);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'تعذّر تحميل الملف الصوتي.'
      );
    } finally {
      setIsDownloadingPrimary(false);
    }
  }, []);

  // Poll server status every 3s while background generation is active or book is incomplete
  useEffect(() => {
    if (status?.isComplete && !status?.batchRunning && !isBatchRunning) {
      return;
    }
    const timer = window.setInterval(async () => {
      const updated = await fetchStatus();
      if (updated) {
        setIsBatchRunning(Boolean(updated.batchRunning));
        if (updated.batchError) {
          setErrorMessage(updated.batchError);
        }
        if (updated.isComplete && autoDownloadOnCompleteRef.current) {
          autoDownloadOnCompleteRef.current = false;
          triggerFileDownload(
            `/api/audiobook/download/full?voice=${encodeURIComponent(voice)}&pace=${encodeURIComponent(pace)}&format=mp3`
          );
        }
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [
    status?.isComplete,
    status?.batchRunning,
    isBatchRunning,
    fetchStatus,
    triggerFileDownload,
    voice,
    pace,
  ]);

  const runBatchGeneration = useCallback(
    async (sectionIds: string[], autoDownloadWhenDone = false) => {
      setErrorMessage(null);
      const latest = (await fetchStatus()) ?? status;
      const readySet = new Set(
        (latest?.sections ?? []).filter((s) => s.ready).map((s) => s.sectionId)
      );
      const pendingIds = sectionIds.filter((id) => !readySet.has(id));
      if (pendingIds.length === 0) {
        if (autoDownloadWhenDone) {
          triggerFileDownload(
            `/api/audiobook/download/full?voice=${encodeURIComponent(voice)}&pace=${encodeURIComponent(pace)}&format=mp3`
          );
        }
        return;
      }

      if (autoDownloadWhenDone) {
        autoDownloadOnCompleteRef.current = true;
      }

      setIsBatchRunning(true);
      try {
        const url = withStorageAccessParam('/api/audiobook/batch/start');
        await fetch(url, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            voice,
            pace,
            includeFootnotes,
            sectionIds: pendingIds,
          }),
        });
        await fetchStatus();
      } catch {
        setErrorMessage('تعذّر بدء التوليد المتتابع، يرجى المحاولة مرة أخرى.');
        setIsBatchRunning(false);
      }
    },
    [fetchStatus, status, triggerFileDownload, voice, pace, includeFootnotes]
  );

  const handleStartFullBookGeneration = useCallback(
    (autoDownload = false) => {
      runBatchGeneration(
        BOOK_SECTIONS.map((s) => s.id),
        autoDownload
      );
    },
    [runBatchGeneration]
  );

  const handleStartPartGeneration = useCallback(
    (partId: PartId) => {
      const ids = getSectionsByPart(partId).map((s) => s.id);
      runBatchGeneration(ids, false);
    },
    [runBatchGeneration]
  );

  const handleStopBatchGeneration = useCallback(async () => {
    batchCancelRef.current = true;
    autoDownloadOnCompleteRef.current = false;
    setIsBatchRunning(false);
    try {
      await fetch(withStorageAccessParam('/api/audiobook/batch/stop'), {
        method: 'POST',
        credentials: 'same-origin',
      });
      await fetchStatus();
    } catch {
      // ignore
    }
  }, [fetchStatus]);

  const handleTogglePlay = useCallback(async () => {
    if (IS_BUNDLED_APP && ttsState.sectionId === playingSectionId && ttsState.totalChunks > 0) {
      if (ttsState.playing) tts.pause();
      else tts.resume();
      return;
    }
    const audio = audioRef.current;
    if (!audio || !playingSectionId) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        await loadAndPlaySection(playingSectionId);
      }
    }
  }, [playingSectionId, isPlaying, loadAndPlaySection, ttsState]);

  const handleSeek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = time;
    setCurrentTime(time);
  }, []);

  const handleSkip = useCallback((deltaSeconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = Math.max(
      0,
      Math.min(audio.duration || Infinity, audio.currentTime + deltaSeconds)
    );
    audio.currentTime = target;
    setCurrentTime(target);
  }, []);

  const handlePrevPlayingSection = useCallback(() => {
    if (playingIndex <= 0) return;
    const prev = BOOK_SECTIONS[playingIndex - 1];
    setSelectedSectionId(prev.id);
    handlePlayOrGenerate(prev.id);
  }, [playingIndex, handlePlayOrGenerate]);

  const handleNextPlayingSection = useCallback(() => {
    if (playingIndex < 0 || playingIndex >= BOOK_SECTIONS.length - 1) return;
    const next = BOOK_SECTIONS[playingIndex + 1];
    setSelectedSectionId(next.id);
    handlePlayOrGenerate(next.id);
  }, [playingIndex, handlePlayOrGenerate]);

  const handleCyclePlaybackRate = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = PLAYBACK_RATES.indexOf(prev as (typeof PLAYBACK_RATES)[number]);
      const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
      if (audioRef.current) {
        audioRef.current.playbackRate = next;
      }
      return next;
    });
  }, []);

  const handlePrimaryDownloadClick = useCallback(() => {
    const readyCount = status?.readyCount ?? 0;
    if (readyCount > 0) {
      triggerFileDownload(
        `/api/audiobook/download/full?voice=${encodeURIComponent(voice)}&pace=${encodeURIComponent(pace)}&format=mp3`
      );
      if (!status?.isComplete) {
        setActiveTab('studio');
      }
    } else {
      setActiveTab('studio');
      handleStartFullBookGeneration(true);
    }
  }, [status?.readyCount, status?.isComplete, voice, pace, triggerFileDownload, handleStartFullBookGeneration]);

  const handleOpenPdfPage = useCallback((pageNumber: number) => {
    if (IS_BUNDLED_APP) return;
    setPdfPage(pageNumber);
    setActiveTab('pdf');
  }, []);

  // Keep going to the next chapter when the device voice finishes reading one
  useEffect(() => {
    if (!IS_BUNDLED_APP || !ttsState.finishedSeq || !autoAdvance) return;
    if (playingIndex < 0 || playingIndex >= BOOK_SECTIONS.length - 1) return;
    const next = BOOK_SECTIONS[playingIndex + 1];
    setSelectedSectionId(next.id);
    handlePlayOrGenerate(next.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ttsState.finishedSeq]);

  // Android hardware back closes the index drawer before leaving the app.
  useEffect(() => {
    const host = window as unknown as { __misbahBack?: () => boolean };
    host.__misbahBack = () => {
      if (!mobileIndexOpen) return false;
      setMobileIndexOpen(false);
      return true;
    };
    return () => {
      delete host.__misbahBack;
    };
  }, [mobileIndexOpen]);

  // Spacebar shortcut for play/pause when not typing in an input/textarea
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !playingSectionId) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A') {
        return;
      }
      e.preventDefault();
      handleTogglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playingSectionId, handleTogglePlay]);

  const ttsSection = ttsState.sectionId ? getSectionById(ttsState.sectionId) : undefined;
  const playerVisible = Boolean(ttsSection || playingSection);

  return (
    <div
      dir="rtl"
      className="font-ui flex h-dvh flex-col overflow-hidden bg-[#F8F5EE] text-[#1C1917] transition-colors dark:bg-[#121110] dark:text-[#EFEAE0]"
    >
      {/* Hidden native HTML5 audio element */}
      <audio
        ref={audioRef}
        preload="metadata"
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          e.currentTarget.playbackRate = playbackRate;
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          if (autoAdvance && playingIndex >= 0 && playingIndex < BOOK_SECTIONS.length - 1) {
            const next = BOOK_SECTIONS[playingIndex + 1];
            setSelectedSectionId(next.id);
            handlePlayOrGenerate(next.id);
          }
        }}
        onError={() => {
          setIsLoadingAudio(false);
          setIsPlaying(false);
        }}
      />

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        readyCount={status?.readyCount ?? 0}
        totalSections={BOOK_SECTIONS.length}
        isDownloading={isDownloadingPrimary}
        downloadPct={primaryDownloadPct}
        onPrimaryDownloadClick={handlePrimaryDownloadClick}
        onOpenMobileIndex={() => {
          const search = document.getElementById('book-index-search');
          if (window.matchMedia('(min-width: 1024px)').matches) {
            if (search instanceof HTMLInputElement) {
              search.scrollIntoView({ block: 'nearest' });
              search.focus();
            }
            return;
          }
          setMobileIndexOpen(true);
        }}
        availableTabs={IS_BUNDLED_APP ? ['reader', 'glossary'] : undefined}
        hidePrimaryDownload={IS_BUNDLED_APP}
      />

      {/* Global Direct 1-Click Save Banner when Full Audiobook Blob is Ready in Memory */}
      {readyPrimaryDownload && (
        <div className="border-b border-emerald-700/30 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-100">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>
                تم تجهيز ملف الكتاب الصوتي (<strong>{readyPrimaryDownload.filename}</strong> ·{' '}
                {formatBytes(readyPrimaryDownload.byteLength)}). اضغط زر الحفظ لحفظه مباشرة على جهازك:
              </span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={readyPrimaryDownload.blobUrl}
                download={readyPrimaryDownload.filename}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <Download className="h-3.5 w-3.5" />
                <span>حفظ الملف الصوتي على جهازك الآن (MP3)</span>
              </a>
              <button
                type="button"
                onClick={() => setReadyPrimaryDownload(null)}
                aria-label="إغلاق"
                className="rounded p-1 hover:bg-emerald-200/60 dark:hover:bg-emerald-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Error Banner (never hides real API errors) */}
      {errorMessage && (
        <div className="border-b border-red-300 bg-red-50 px-4 py-2.5 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              aria-label="إغلاق التنبيه"
              className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      {activeTab === 'reader' && (
        <div className="mx-auto flex w-full min-h-0 flex-1 max-w-[1440px] overflow-hidden">
          {/* Desktop Persistent Book Index Sidebar */}
          <div
            className={`sticky top-0 hidden h-full shrink-0 lg:block w-80 xl:w-88`}
          >
            <BookIndexSidebar
              selectedSectionId={selectedSection.id}
              playingSectionId={playingSectionId}
              isPlaying={isPlaying}
              generatingSectionId={generatingSectionId}
              statusMap={statusMap}
              onSelectSection={selectSection}
              onPlayOrGenerateSection={(id) => handlePlayOrGenerate(id)}
              bundledMode={IS_BUNDLED_APP}
            />
          </div>

          {/* Mobile Drawer for Book Index */}
          {mobileIndexOpen && (
            <div className="fixed inset-0 z-50 flex lg:hidden">
              <div className="h-full w-80 max-w-[85vw] shadow-xl">
                <BookIndexSidebar
                  selectedSectionId={selectedSection.id}
                  playingSectionId={playingSectionId}
                  isPlaying={isPlaying}
                  generatingSectionId={generatingSectionId}
                  statusMap={statusMap}
                  onSelectSection={selectSection}
                  onPlayOrGenerateSection={(id) => handlePlayOrGenerate(id)}
                  onCloseMobile={() => setMobileIndexOpen(false)}
                  bundledMode={IS_BUNDLED_APP}
                />
              </div>
              <button
                type="button"
                aria-label="إغلاق القائمة"
                onClick={() => setMobileIndexOpen(false)}
                className="flex-1 bg-black/40 backdrop-blur-[1px]"
              />
            </div>
          )}

          {/* Reading Canvas */}
          <main
            ref={readerScrollRef}
            className="min-w-0 min-h-0 flex-1 overflow-y-auto pb-10"
          >
            <ReaderCanvas
              section={selectedSection}
              prevSection={prevSection}
              nextSection={nextSection}
              audioStatus={statusMap[selectedSection.id]}
              isThisPlaying={
                playingSectionId === selectedSection.id &&
                (isPlaying || (ttsState.sectionId === selectedSection.id && ttsState.playing))
              }
              isThisGenerating={generatingSectionId === selectedSection.id}
              isAnyGenerating={Boolean(generatingSectionId)}
              voice={voice}
              pace={pace}
              includeFootnotes={includeFootnotes}
              fontScale={fontScale}
              onFontScaleChange={setFontScale}
              onSelectSection={selectSection}
              onPlayOrGenerate={handlePlayOrGenerate}
              onOpenPdfPage={handleOpenPdfPage}
              bundledMode={IS_BUNDLED_APP}
            />
          </main>
        </div>
      )}

      {activeTab === 'studio' && (
        <main>
          <AudiobookStudio
            status={status}
            statusMap={statusMap}
            voice={voice}
            pace={pace}
            includeFootnotes={includeFootnotes}
            isBatchRunning={isBatchRunning}
            generatingSectionId={generatingSectionId}
            playingSectionId={playingSectionId}
            isPlaying={isPlaying}
            onVoiceChange={setVoice}
            onPaceChange={setPace}
            onIncludeFootnotesChange={setIncludeFootnotes}
            onStartFullBookGeneration={() => handleStartFullBookGeneration(true)}
            onStartPartGeneration={handleStartPartGeneration}
            onStopBatchGeneration={handleStopBatchGeneration}
            onGenerateSingle={(id, force) => generateSection(id, { force })}
            onPlaySection={(id) => handlePlayOrGenerate(id)}
            onOpenSection={selectSection}
            onError={setErrorMessage}
          />
        </main>
      )}

      {activeTab === 'glossary' && (
        <main>
          <GlossaryView />
        </main>
      )}

      {activeTab === 'pdf' && (
        <main>
          <PdfViewer page={pdfPage} onPageChange={setPdfPage} />
        </main>
      )}

      {ttsSection ? (
        <TtsBar
          section={ttsSection}
          playing={ttsState.playing}
          chunkIndex={ttsState.chunkIndex}
          totalChunks={ttsState.totalChunks}
          error={ttsState.error}
          hasPrev={playingIndex > 0}
          hasNext={playingIndex >= 0 && playingIndex < BOOK_SECTIONS.length - 1}
          onToggle={handleTogglePlay}
          onPrev={handlePrevPlayingSection}
          onNext={handleNextPlayingSection}
          onStop={() => tts.stop()}
          onOpenSection={selectSection}
        />
      ) : (
        <AudioPlayerBar
          section={playingSection}
          isPlaying={isPlaying}
          isLoadingAudio={isLoadingAudio}
          currentTime={currentTime}
          duration={duration}
          playbackRate={playbackRate}
          autoAdvance={autoAdvance}
          voice={voice}
          pace={pace}
          hasPrev={playingIndex > 0}
          hasNext={playingIndex >= 0 && playingIndex < BOOK_SECTIONS.length - 1}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onSkip={handleSkip}
          onPrevSection={handlePrevPlayingSection}
          onNextSection={handleNextPlayingSection}
          onCyclePlaybackRate={handleCyclePlaybackRate}
          onToggleAutoAdvance={() => setAutoAdvance((v) => !v)}
          onOpenSection={selectSection}
          hideDownload={IS_BUNDLED_APP}
        />
      )}
    </div>
  );
}
