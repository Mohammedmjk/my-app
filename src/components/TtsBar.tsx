import { Pause, Play, SkipBack, SkipForward, Volume2, X } from 'lucide-react';
import { BOOK_SECTIONS, type BookSection } from '../data/bookData';
import { toArabicDigits } from '../types/audiobook';

interface TtsBarProps {
  section: BookSection;
  playing: boolean;
  chunkIndex: number;
  totalChunks: number;
  error: string | null;
  hasPrev: boolean;
  hasNext: boolean;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onStop: () => void;
  onOpenSection: (sectionId: string) => void;
}

export function TtsBar({
  section,
  playing,
  chunkIndex,
  totalChunks,
  error,
  hasPrev,
  hasNext,
  onToggle,
  onPrev,
  onNext,
  onStop,
  onOpenSection,
}: TtsBarProps) {
  const percent = totalChunks > 0 ? Math.min(100, Math.round((chunkIndex / totalChunks) * 100)) : 0;
  const position = BOOK_SECTIONS.findIndex((s) => s.id === section.id) + 1;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#DDD4C4] bg-[#FDFBF7] shadow-[0_-4px_20px_rgba(28,25,23,0.06)] dark:border-[#2E2A25] dark:bg-[#171513]">
      <div className="mx-auto max-w-[1440px] px-4 py-2.5 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:gap-6">
          <button
            type="button"
            onClick={() => onOpenSection(section.id)}
            className="flex min-w-0 flex-col items-start text-right md:w-64 lg:w-72"
          >
            <div className="truncate text-[11px] font-medium text-[#8B5E2B] dark:text-[#C99A5B]">
              قراءة آلية · {toArabicDigits(position)}. {section.label}
            </div>
            <div className="truncate font-book text-sm font-bold text-[#1C1917] dark:text-[#EFEAE0]">
              {section.title}
            </div>
          </button>

          <div className="flex flex-1 flex-col gap-1.5">
            <div className="flex items-center justify-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={onPrev}
                disabled={!hasPrev}
                aria-label="الفصل السابق"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] disabled:opacity-35 dark:text-[#A69E93] dark:hover:bg-[#23201D]"
              >
                <SkipForward className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onToggle}
                aria-label={playing ? 'إيقاف مؤقت' : 'متابعة القراءة'}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#1D3B6B] text-[#FDFBF7] transition-colors hover:bg-[#162F57] dark:bg-[#C99A5B] dark:text-[#121110]"
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={onNext}
                disabled={!hasNext}
                aria-label="الفصل التالي"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] disabled:opacity-35 dark:text-[#A69E93] dark:hover:bg-[#23201D]"
              >
                <SkipBack className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onStop}
                aria-label="إغلاق القراءة الآلية"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] dark:text-[#A69E93] dark:hover:bg-[#23201D]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#8B5E2B] dark:text-[#C99A5B]" />
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#E5DECF] dark:bg-[#2E2A25]">
                <div
                  className="h-full rounded-full bg-[#1D3B6B] transition-[width] duration-300 dark:bg-[#C99A5B]"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <span className="shrink-0 text-[11px] tabular-nums text-[#6B6357] dark:text-[#A69E93]">
                {toArabicDigits(percent)}٪
              </span>
            </div>
            {error && (
              <p className="text-center text-[11px] text-red-700 dark:text-red-400">{error}</p>
            )}
          </div>

          <p className="hidden text-[11px] leading-relaxed text-[#6B6357] md:block md:w-52 dark:text-[#A69E93]">
            يُقرأ هذا الفصل بمحرّك الصوت العربي المدمج في الجهاز لأنه غير مسجَّل بعد.
          </p>
        </div>
      </div>
    </div>
  );
}
