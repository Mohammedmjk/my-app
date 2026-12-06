import { useMemo, useState } from 'react';
import { Download, Loader2, Pause, Play, Search, Volume2, X } from 'lucide-react';
import { BOOK_PARTS, BOOK_SECTIONS, type BookSection } from '../data/bookData';
import {
  formatDuration,
  toArabicDigits,
  type SectionAudioStatus,
} from '../types/audiobook';

interface BookIndexSidebarProps {
  selectedSectionId: string;
  playingSectionId: string | null;
  isPlaying: boolean;
  generatingSectionId: string | null;
  statusMap: Record<string, SectionAudioStatus>;
  onSelectSection: (sectionId: string) => void;
  onPlayOrGenerateSection: (sectionId: string) => void;
  onCloseMobile?: () => void;
  bundledMode?: boolean;
}

export function BookIndexSidebar({
  selectedSectionId,
  playingSectionId,
  isPlaying,
  generatingSectionId,
  statusMap,
  onSelectSection,
  onPlayOrGenerateSection,
  onCloseMobile,
  bundledMode = false,
}: BookIndexSidebarProps) {
  const [query, setQuery] = useState('');

  const filteredSections = useMemo(() => {
    const q = query.trim();
    if (!q) return BOOK_SECTIONS;
    return BOOK_SECTIONS.filter((sec) => {
      if (sec.title.includes(q) || sec.label.includes(q)) return true;
      return sec.paragraphs.some((p) => p.text.includes(q));
    });
  }, [query]);

  const sectionsByPart = useMemo(() => {
    const grouped = new Map<string, BookSection[]>();
    for (const part of BOOK_PARTS) {
      grouped.set(part.id, []);
    }
    for (const sec of filteredSections) {
      grouped.get(sec.partId)?.push(sec);
    }
    return grouped;
  }, [filteredSections]);

  const readyCount = Object.values(statusMap).filter((s) => s.ready).length;

  return (
    <aside className="flex h-full flex-col border-l border-[#DDD4C4] bg-[#F3EFE6] dark:border-[#2E2A25] dark:bg-[#171513]">
      {/* Sidebar Header & Search */}
      <div className="border-b border-[#DDD4C4] p-4 dark:border-[#2E2A25]">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#1C1917] dark:text-[#EFEAE0]">
              فهرس الكتاب
            </h2>
            <p className="mt-0.5 text-xs text-[#6B6357] tabular-nums dark:text-[#A69E93]">
              {toArabicDigits(readyCount)} من {toArabicDigits(BOOK_SECTIONS.length)}{' '}
              {bundledMode ? 'فصلاً مسجّلاً مدمجاً' : 'فصلاً جاهزاً للاستماع'}
            </p>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="إغلاق الفهرس"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#575049] hover:bg-[#E7E0D2] lg:hidden dark:text-[#A69E93] dark:hover:bg-[#23201D]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6357] dark:text-[#A69E93]" />
          <input
            id="book-index-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في الفصول أو النص..."
            className="w-full rounded-md border border-[#DDD4C4] bg-[#FDFBF7] py-1.5 pr-9 pl-3 text-xs text-[#1C1917] placeholder:text-[#6B6357] focus:border-[#1D3B6B] focus:outline-none dark:border-[#2E2A25] dark:bg-[#121110] dark:text-[#EFEAE0] dark:placeholder:text-[#A69E93] dark:focus:border-[#C99A5B]"
          />
        </div>
      </div>

      {/* Hierarchical Chapter List */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        {BOOK_PARTS.map((part) => {
          const items = sectionsByPart.get(part.id) ?? [];
          if (items.length === 0) return null;

          return (
            <div key={part.id} className="mb-5 last:mb-0">
              <div className="mb-2 px-2">
                <div className="text-[11px] font-semibold leading-[1.9] tracking-wide text-[#8B5E2B] dark:text-[#C99A5B]">
                  {part.title}
                </div>
                <div className="text-[11px] leading-[1.9] text-[#6B6357] tabular-nums dark:text-[#A69E93]">
                  ص {part.pageRange}
                </div>
              </div>

              <ul className="space-y-1.5">
                {items.map((sec) => {
                  const isSelected = sec.id === selectedSectionId;
                  const isThisPlaying = sec.id === playingSectionId && isPlaying;
                  const isThisGenerating = sec.id === generatingSectionId;
                  const audioMeta = statusMap[sec.id];
                  const isReady = Boolean(audioMeta?.ready);

                  return (
                    <li key={sec.id}>
                      <div
                        className={`group flex items-start gap-2 rounded-md px-2.5 py-2 transition-colors ${
                          isSelected
                            ? 'bg-[#FDFBF7] shadow-[0_1px_2px_rgba(28,25,23,0.06)] ring-1 ring-[#DDD4C4] dark:bg-[#23201D] dark:ring-[#3A352E]'
                            : 'hover:bg-[#EAE3D5]/70 dark:hover:bg-[#1E1B18]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSection(sec.id);
                            onCloseMobile?.();
                          }}
                          className="min-w-0 flex-1 text-right focus:outline-none"
                        >
                          <div className="flex items-center gap-1.5 text-[11px] leading-[1.9] text-[#6B6357] tabular-nums dark:text-[#A69E93]">
                            <span>{toArabicDigits(sec.order)}.</span>
                            <span className="truncate">{sec.label}</span>
                          </div>
                          <div
                            className={`mt-1 break-words pb-0.5 text-xs leading-[2] ${
                              isSelected
                                ? 'font-semibold text-[#1D3B6B] dark:text-[#EFEAE0]'
                                : 'font-medium text-[#1C1917] dark:text-[#D9D2C7]'
                            }`}
                          >
                            {sec.title}
                          </div>
                          <div className="mt-2.5 text-[11px] leading-[2.4] text-[#6B6357] tabular-nums dark:text-[#A69E93]">
                            {`ص ${toArabicDigits(sec.pageStart)}–${toArabicDigits(sec.pageEnd)}${
                              isReady ? ` · جاهز · ${formatDuration(audioMeta.durationSeconds)}` : ''
                            }`}
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onPlayOrGenerateSection(sec.id);
                            onCloseMobile?.();
                          }}
                          disabled={Boolean(generatingSectionId && !isThisGenerating)}
                          title={
                            isThisGenerating
                              ? 'جارٍ التوليد الصوتي...'
                              : isThisPlaying
                                ? 'إيقاف مؤقت'
                                : isReady
                                  ? 'تشغيل الفصل'
                                  : bundledMode
                                    ? 'قراءة هذا الفصل بالصوت الآلي'
                                    : 'توليد وتشغيل الصوت'
                          }
                          className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            isThisPlaying
                              ? 'border-[#1D3B6B] bg-[#1D3B6B] text-[#FDFBF7] dark:border-[#C99A5B] dark:bg-[#C99A5B] dark:text-[#121110]'
                              : isReady
                                ? 'border-[#DDD4C4] bg-[#FDFBF7] text-[#1D3B6B] hover:border-[#1D3B6B] dark:border-[#3A352E] dark:bg-[#1B1917] dark:text-[#C99A5B]'
                                : 'border-transparent text-[#6B6357] hover:border-[#DDD4C4] hover:bg-[#FDFBF7] hover:text-[#1C1917] dark:text-[#A69E93] dark:hover:border-[#3A352E] dark:hover:bg-[#1B1917] dark:hover:text-[#EFEAE0]'
                          }`}
                        >
                          {isThisGenerating ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : isThisPlaying ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : isReady ? (
                            <Play className="h-3.5 w-3.5" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {filteredSections.length === 0 && (
          <div className="px-4 py-8 text-center text-xs text-[#6B6357] dark:text-[#A69E93]">
            لا توجد نتائج مطابقة للبحث.
          </div>
        )}
      </div>

      {!bundledMode && (
        <div className="border-t border-[#DDD4C4] px-3 py-3 dark:border-[#2E2A25]">
          <a
            href="/misbah-reader-1.0.apk"
            download="misbah-reader-1.0.apk"
            className="flex items-center justify-center gap-2 rounded-md border border-[#1D3B6B] bg-[#1D3B6B] px-3 py-2 text-xs font-medium text-[#FDFBF7] transition-colors hover:bg-[#16304f] dark:border-[#C99A5B] dark:bg-[#C99A5B] dark:text-[#121110] dark:hover:bg-[#b98a4c]"
          >
            <Download className="h-3.5 w-3.5" />
            تحميل تطبيق الأندرويد (APK)
          </a>
        </div>
      )}
    </aside>
  );
}
