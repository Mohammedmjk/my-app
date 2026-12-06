import { useState } from 'react';
import {
  Download,
  ListMusic,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type { BookSection } from '../data/bookTypes';
import {
  formatDuration,
  toArabicDigits,
  type PaceId,
  type VoiceId,
} from '../types/audiobook';
import { downloadAudioFile } from '../utils/downloadAudio';

interface AudioPlayerBarProps {
  section: BookSection | null;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  autoAdvance: boolean;
  voice: VoiceId;
  pace: PaceId;
  hasPrev: boolean;
  hasNext: boolean;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSkip: (deltaSeconds: number) => void;
  onPrevSection: () => void;
  onNextSection: () => void;
  onCyclePlaybackRate: () => void;
  onToggleAutoAdvance: () => void;
  onOpenSection: (sectionId: string) => void;
  hideDownload?: boolean;
}

export function AudioPlayerBar({
  section,
  isPlaying,
  isLoadingAudio,
  currentTime,
  duration,
  playbackRate,
  autoAdvance,
  voice,
  pace,
  hasPrev,
  hasNext,
  onTogglePlay,
  onSeek,
  onSkip,
  onPrevSection,
  onNextSection,
  onCyclePlaybackRate,
  onToggleAutoAdvance,
  onOpenSection,
  hideDownload = false,
}: AudioPlayerBarProps) {
  const [downloading, setDownloading] = useState(false);

  if (!section) return null;

  const downloadUrl = `/api/audiobook/download/section/${section.id}?voice=${voice}&pace=${pace}&format=mp3`;
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const safeCurrent = Math.min(currentTime, safeDuration || currentTime);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const orderStr = String(section.order).padStart(2, '0');
      await downloadAudioFile(
        downloadUrl,
        `مصباح_الهداية_${orderStr}_${section.label.replace(/\s+/g, '_')}.mp3`
      );
    } catch {
      // ignore or handled
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#DDD4C4] bg-[#FDFBF7] shadow-[0_-4px_20px_rgba(28,25,23,0.06)] dark:border-[#2E2A25] dark:bg-[#171513]">
      <div className="mx-auto max-w-[1440px] px-4 py-2.5 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-6">
          {/* Track Title */}
          <button
            type="button"
            onClick={() => onOpenSection(section.id)}
            className="flex min-w-0 items-center justify-between gap-3 text-right md:w-64 lg:w-72"
          >
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-[#8B5E2B] dark:text-[#C99A5B]">
                {toArabicDigits(section.order)}. {section.label}
              </div>
              <div className="truncate font-book text-sm font-bold text-[#1C1917] dark:text-[#EFEAE0]">
                {section.title}
              </div>
            </div>
          </button>

          {/* Transport + Scrubber */}
          <div className="flex flex-1 flex-col gap-1.5">
            <div className="flex items-center justify-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={onPrevSection}
                disabled={!hasPrev}
                title="الفصل السابق"
                aria-label="الفصل السابق"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] disabled:opacity-35 dark:text-[#A69E93] dark:hover:bg-[#23201D] dark:hover:text-[#EFEAE0]"
              >
                <SkipForward className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onSkip(-15)}
                title="تراجع ١٥ ثانية"
                aria-label="تراجع ١٥ ثانية"
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] dark:text-[#A69E93] dark:hover:bg-[#23201D] dark:hover:text-[#EFEAE0]"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span className="hidden tabular-nums sm:inline">١٥</span>
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={isLoadingAudio}
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#1D3B6B] text-[#FDFBF7] transition-colors hover:bg-[#162F57] disabled:opacity-60 dark:bg-[#C99A5B] dark:text-[#121110] dark:hover:bg-[#B88848]"
              >
                {isLoadingAudio ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4 translate-x-[-1px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => onSkip(15)}
                title="تقدم ١٥ ثانية"
                aria-label="تقدم ١٥ ثانية"
                className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] dark:text-[#A69E93] dark:hover:bg-[#23201D] dark:hover:text-[#EFEAE0]"
              >
                <span className="hidden tabular-nums sm:inline">١٥</span>
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={onNextSection}
                disabled={!hasNext}
                title="الفصل التالي"
                aria-label="الفصل التالي"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] disabled:opacity-35 dark:text-[#A69E93] dark:hover:bg-[#23201D] dark:hover:text-[#EFEAE0]"
              >
                <SkipBack className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2.5" dir="ltr">
              <span className="w-11 text-right text-[11px] text-[#6B6357] tabular-nums dark:text-[#A69E93]">
                {formatDuration(safeCurrent)}
              </span>
              <input
                type="range"
                min={0}
                max={safeDuration || 100}
                step={0.1}
                value={safeCurrent}
                onChange={(e) => onSeek(Number(e.target.value))}
                disabled={safeDuration <= 0}
                aria-label="شريط تقدم الصوت"
                className="audio-scrubber flex-1 cursor-pointer accent-[#1D3B6B] dark:accent-[#C99A5B]"
              />
              <span className="w-11 text-left text-[11px] text-[#6B6357] tabular-nums dark:text-[#A69E93]">
                {formatDuration(safeDuration)}
              </span>
            </div>
          </div>

          {/* Utility Actions */}
          <div className="hidden items-center justify-end gap-2 md:flex md:w-52">
            <button
              type="button"
              onClick={onCyclePlaybackRate}
              title="سرعة التشغيل"
              className="inline-flex h-8 min-w-[46px] items-center justify-center rounded-md border border-[#DDD4C4] px-2 text-xs font-medium text-[#1C1917] tabular-nums transition-colors hover:bg-[#EFEAE0] dark:border-[#2E2A25] dark:text-[#EFEAE0] dark:hover:bg-[#23201D]"
            >
              {playbackRate}×
            </button>

            <button
              type="button"
              onClick={onToggleAutoAdvance}
              title={autoAdvance ? 'التشغيل المتتابع مُفعَّل' : 'التشغيل المتتابع مُعطَّل'}
              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs transition-colors ${
                autoAdvance
                  ? 'border-[#1D3B6B]/40 bg-[#EFEAE0] text-[#1D3B6B] dark:border-[#C99A5B]/40 dark:bg-[#23201D] dark:text-[#C99A5B]'
                  : 'border-[#DDD4C4] text-[#6B6357] hover:text-[#1C1917] dark:border-[#2E2A25] dark:text-[#A69E93]'
              }`}
            >
              <ListMusic className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">متتابع</span>
            </button>

            {!hideDownload && (
              <button
                type="button"
                onClick={handleDownload}
                disabled={downloading}
                title="تحميل هذا الفصل بصيغة MP3"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DDD4C4] px-2.5 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#EFEAE0] disabled:opacity-50 dark:border-[#2E2A25] dark:text-[#EFEAE0] dark:hover:bg-[#23201D]"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>MP3</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
