import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileText,
  Loader2,
  Pause,
  PenLine,
  Play,
  RefreshCw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  BOOK_METADATA,
  buildSectionSpokenText,
  estimateReadingSeconds,
  getPartById,
  type BookSection,
} from '../data/bookData';
import {
  formatBytes,
  formatDuration,
  toArabicDigits,
  type FontScale,
  type PaceId,
  type SectionAudioStatus,
  type VoiceId,
} from '../types/audiobook';
import { downloadAudioFile } from '../utils/downloadAudio';

interface ReaderCanvasProps {
  section: BookSection;
  prevSection: BookSection | null;
  nextSection: BookSection | null;
  audioStatus: SectionAudioStatus | undefined;
  isThisPlaying: boolean;
  isThisGenerating: boolean;
  isAnyGenerating: boolean;
  voice: VoiceId;
  pace: PaceId;
  includeFootnotes: boolean;
  fontScale: FontScale;
  onFontScaleChange: (scale: FontScale) => void;
  onSelectSection: (sectionId: string) => void;
  onPlayOrGenerate: (sectionId: string, opts?: { force?: boolean; customText?: string }) => void;
  onOpenPdfPage: (pageNumber: number) => void;
  /** Inside the Android bundle: no server generation, no PDF viewer, chapters without recordings use the device voice. */
  bundledMode?: boolean;
}

const FONT_SCALE_CLASS: Record<FontScale, string> = {
  sm: 'text-[1.12rem] leading-[2.15]',
  md: 'text-[1.28rem] leading-[2.25]',
  lg: 'text-[1.45rem] leading-[2.3]',
};

export function ReaderCanvas({
  section,
  prevSection,
  nextSection,
  audioStatus,
  isThisPlaying,
  isThisGenerating,
  isAnyGenerating,
  voice,
  pace,
  includeFootnotes,
  fontScale,
  onFontScaleChange,
  onSelectSection,
  onPlayOrGenerate,
  onOpenPdfPage,
  bundledMode = false,
}: ReaderCanvasProps) {
  const part = getPartById(section.partId);
  const isReady = Boolean(audioStatus?.ready);

  const defaultSpokenText = useMemo(
    () => buildSectionSpokenText(section, includeFootnotes),
    [section, includeFootnotes]
  );

  const estimatedSeconds = useMemo(
    () => estimateReadingSeconds(defaultSpokenText),
    [defaultSpokenText]
  );

  const [editorOpen, setEditorOpen] = useState(false);
  const [draftText, setDraftText] = useState(defaultSpokenText);
  const [diacritizing, setDiacritizing] = useState(false);
  const [diacritizeError, setDiacritizeError] = useState<string | null>(null);

  useEffect(() => {
    setDraftText(defaultSpokenText);
    setEditorOpen(false);
    setDiacritizeError(null);
  }, [section.id, defaultSpokenText]);

  const handleDiacritize = async () => {
    setDiacritizing(true);
    setDiacritizeError(null);
    try {
      const res = await fetch('/api/diacritize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: draftText }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذّر تدقيق التشكيل.');
      }
      if (typeof data.text === 'string' && data.text.trim()) {
        setDraftText(data.text);
      }
    } catch (err) {
      setDiacritizeError(err instanceof Error ? err.message : 'تعذّر تدقيق التشكيل.');
    } finally {
      setDiacritizing(false);
    }
  };

  const [downloading, setDownloading] = useState(false);
  const downloadUrl = `/api/audiobook/download/section/${section.id}?voice=${voice}&pace=${pace}&format=mp3`;

  const handleDownloadChapter = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const orderStr = String(section.order).padStart(2, '0');
      await downloadAudioFile(
        downloadUrl,
        `مصباح_الهداية_${orderStr}_${section.label.replace(/\s+/g, '_')}.mp3`
      );
    } catch {
      // handled
    } finally {
      setDownloading(false);
    }
  };

  return (
    <article className="mx-auto w-full max-w-[76ch] px-5 py-8 pb-36 sm:px-8 sm:py-10 lg:px-10">
      {/* Archival Chapter Header */}
      <header className="border-b border-[#DDD4C4] pb-7 dark:border-[#2E2A25]">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B6357] dark:text-[#A69E93]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-[#8B5E2B] dark:text-[#C99A5B]">
              {part?.title}
            </span>
            <span>·</span>
            <span className="tabular-nums">
              الفصل {toArabicDigits(section.order)} من ٢٠
            </span>
            <span>·</span>
            <span className="tabular-nums">
              ص {toArabicDigits(section.pageStart)} – {toArabicDigits(section.pageEnd)}
            </span>
          </div>

          {/* Font Size Switcher */}
          <div className="flex items-center gap-1 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] p-0.5 dark:border-[#2E2A25] dark:bg-[#1B1917]">
            {(
              [
                { id: 'sm', label: 'أ-' },
                { id: 'md', label: 'أ' },
                { id: 'lg', label: 'أ+' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onFontScaleChange(opt.id)}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                  fontScale === opt.id
                    ? 'bg-[#EFEAE0] text-[#1D3B6B] dark:bg-[#2A2622] dark:text-[#C99A5B]'
                    : 'text-[#6B6357] hover:text-[#1C1917] dark:text-[#A69E93]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <p className="mt-4 text-sm font-medium text-[#8B5E2B] dark:text-[#C99A5B]">
          {section.label}
        </p>
        <h1 className="font-book mt-1.5 text-2xl font-bold leading-snug text-[#1C1917] sm:text-3xl dark:text-[#EFEAE0]">
          {section.title}
        </h1>
        <p className="mt-2 text-xs text-[#6B6357] dark:text-[#A69E93]">
          {section.partId === 'muqaddima'
            ? `بقلم ${BOOK_METADATA.introAuthor}`
            : BOOK_METADATA.author}
          {' · '}
          {isReady && audioStatus
            ? `المدة الصوتية ${formatDuration(audioStatus.durationSeconds)} · ${formatBytes(audioStatus.byteLength)}`
            : `المدة التقديرية ~ ${formatDuration(estimatedSeconds)}`}
        </p>

        {/* Chapter Audio & Scholarly Action Row */}
        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onPlayOrGenerate(section.id)}
            disabled={isAnyGenerating && !isThisGenerating}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-[#1D3B6B] px-4 text-sm font-medium text-[#FDFBF7] transition-colors hover:bg-[#162F57] disabled:opacity-50 dark:bg-[#C99A5B] dark:text-[#121110] dark:hover:bg-[#B88848]"
          >
            {isThisGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>جارٍ تسجيل الصوت...</span>
              </>
            ) : isThisPlaying ? (
              <>
                <Pause className="h-4 w-4" />
                <span>إيقاف مؤقت</span>
              </>
            ) : isReady ? (
              <>
                <Play className="h-4 w-4" />
                <span>الاستماع للفصل</span>
              </>
            ) : bundledMode ? (
              <>
                <Volume2 className="h-4 w-4" />
                <span>{isThisPlaying ? 'إيقاف القراءة الآلية' : 'قراءة هذا الفصل بالصوت الآلي'}</span>
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4" />
                <span>توليد والاستماع للفصل</span>
              </>
            )}
          </button>

          {isReady && !bundledMode && (
            <>
              <button
                type="button"
                onClick={handleDownloadChapter}
                disabled={downloading}
                className="inline-flex h-10 items-center gap-2 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] px-3.5 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#EFEAE0] disabled:opacity-50 dark:border-[#2E2A25] dark:bg-[#1B1917] dark:text-[#EFEAE0] dark:hover:bg-[#23201D]"
              >
                {downloading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#1D3B6B] dark:text-[#C99A5B]" />
                ) : (
                  <Download className="h-4 w-4 text-[#1D3B6B] dark:text-[#C99A5B]" />
                )}
                <span>{downloading ? 'جارٍ التحميل...' : 'تحميل الفصل (MP3)'}</span>
              </button>

              <button
                type="button"
                onClick={() => onPlayOrGenerate(section.id, { force: true })}
                disabled={isAnyGenerating}
                title="إعادة توليد الصوت بالإعدادات الحالية"
                className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#DDD4C4] px-3 text-xs font-medium text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] disabled:opacity-45 dark:border-[#2E2A25] dark:text-[#A69E93] dark:hover:bg-[#23201D] dark:hover:text-[#EFEAE0]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>إعادة التوليد</span>
              </button>
            </>
          )}

          {!bundledMode && (
            <>
              <button
                type="button"
                onClick={() => setEditorOpen((v) => !v)}
                className={`inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors ${
                  editorOpen
                    ? 'border-[#1D3B6B] bg-[#EFEAE0] text-[#1D3B6B] dark:border-[#C99A5B] dark:bg-[#23201D] dark:text-[#C99A5B]'
                    : 'border-[#DDD4C4] text-[#575049] hover:bg-[#EFEAE0] hover:text-[#1C1917] dark:border-[#2E2A25] dark:text-[#A69E93] dark:hover:bg-[#23201D]'
                }`}
              >
                <PenLine className="h-3.5 w-3.5" />
                <span>ضبط التشكيل والنص الصوتي</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenPdfPage(section.pageStart)}
                className="inline-flex h-10 items-center gap-1.5 rounded-md border border-[#DDD4C4] px-3 text-xs font-medium text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] dark:border-[#2E2A25] dark:text-[#A69E93] dark:hover:bg-[#23201D]"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>الأصل ص {toArabicDigits(section.pageStart)}</span>
              </button>
            </>
          )}
        </div>

        {/* Collapsible Scholarly Tashkeel & Spoken Script Editor */}
        {editorOpen && !bundledMode && (
          <div className="mt-5 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] p-4 dark:border-[#2E2A25] dark:bg-[#1B1917]">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#1C1917] dark:text-[#EFEAE0]">
                  النصّ المشكول المُعدّ للقراءة الصوتية
                </h3>
                <p className="mt-0.5 text-[11px] text-[#6B6357] dark:text-[#A69E93]">
                  يمكنك تعديل أي حركة أو مصطلح عرفاني ثم إعادة توليد الصوت لهذا الفصل مباشرة.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDiacritize}
                disabled={diacritizing}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DDD4C4] bg-[#F8F5EE] px-2.5 py-1.5 text-xs font-medium text-[#1D3B6B] transition-colors hover:bg-[#EFEAE0] disabled:opacity-50 dark:border-[#2E2A25] dark:bg-[#121110] dark:text-[#C99A5B]"
              >
                {diacritizing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>تدقيق التشكيل آلياً</span>
              </button>
            </div>

            {diacritizeError && (
              <p className="mb-2 text-xs text-red-700 dark:text-red-400">{diacritizeError}</p>
            )}

            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={8}
              dir="rtl"
              className="font-book w-full rounded-md border border-[#DDD4C4] bg-[#F8F5EE] p-3 text-base leading-[2.1] text-[#1C1917] focus:border-[#1D3B6B] focus:outline-none dark:border-[#2E2A25] dark:bg-[#121110] dark:text-[#EFEAE0] dark:focus:border-[#C99A5B]"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDraftText(defaultSpokenText)}
                className="text-xs text-[#6B6357] underline-offset-4 hover:underline dark:text-[#A69E93]"
              >
                استعادة النص الأصلي للكتاب
              </button>

              <button
                type="button"
                disabled={isAnyGenerating}
                onClick={() => {
                  onPlayOrGenerate(section.id, { force: true, customText: draftText });
                  setEditorOpen(false);
                }}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-[#1D3B6B] px-3.5 text-xs font-medium text-[#FDFBF7] transition-colors hover:bg-[#162F57] disabled:opacity-50 dark:bg-[#C99A5B] dark:text-[#121110]"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>توليد الصوت بهذا النص المعدَّل</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Scholarly Book Prose */}
      <div className={`font-book mt-8 space-y-6 text-[#1C1917] dark:text-[#EBE5DA] ${FONT_SCALE_CLASS[fontScale]}`}>
        {section.paragraphs.map((para, idx) => {
          const text = para.text.trim();
          if (!text) return null;

          if (/^\*+$/.test(text)) {
            return (
              <div
                key={idx}
                aria-hidden="true"
                className="py-3 text-center text-sm tracking-[0.6em] text-[#8B5E2B]/70 dark:text-[#C99A5B]/70"
              >
                ✦ ✦ ✦
              </div>
            );
          }

          if (para.type === 'heading') {
            return (
              <h2
                key={idx}
                className="pt-4 text-xl font-bold text-[#1D3B6B] sm:text-2xl dark:text-[#C99A5B]"
              >
                {text}
              </h2>
            );
          }

          if (para.type === 'quran') {
            return (
              <figure
                key={idx}
                className="my-6 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] px-6 py-5 text-center dark:border-[#2E2A25] dark:bg-[#1B1917]"
              >
                <blockquote className="text-[1.08em] leading-[2.6] text-[#1D3B6B] dark:text-[#E5CCA3]">
                  {text}
                </blockquote>
                <figcaption className="font-ui mt-3 text-[11px] leading-[1.9] text-[#6B6357] dark:text-[#A69E93]">
                  آية كريمة · تُقرأ صوتياً بأسلوب نثري هادئ رصين دون تلحين
                </figcaption>
              </figure>
            );
          }

          if (para.type === 'hadith') {
            return (
              <blockquote
                key={idx}
                className="my-5 rounded-md border border-[#DDD4C4] bg-[#F3EFE6] px-6 py-4 text-[#1C1917] dark:border-[#2E2A25] dark:bg-[#191714] dark:text-[#EFEAE0]"
              >
                {text}
              </blockquote>
            );
          }

          if (para.type === 'poetry') {
            const lines = text.split('\n').filter(Boolean);
            return (
              <div
                key={idx}
                className="my-5 rounded-md border border-[#DDD4C4]/80 bg-[#FDFBF7]/80 px-5 py-4 text-center text-[#3D352E] dark:border-[#2E2A25] dark:bg-[#1B1917]/70 dark:text-[#DDD4C4]"
              >
                {lines.map((line, lIdx) => (
                  <p key={lIdx} className="leading-[2.1]">
                    {line}
                  </p>
                ))}
              </div>
            );
          }

          if (para.type === 'persian') {
            return (
              <div
                key={idx}
                className="my-5 rounded-md border border-[#DDD4C4] bg-[#F3EFE6]/70 px-5 py-4 text-center text-[#4A4035] dark:border-[#2E2A25] dark:bg-[#1B1917] dark:text-[#D9CEBE]"
              >
                <p className="leading-[2.15]">{text}</p>
              </div>
            );
          }

          return (
            <p key={idx} className="text-justify">
              {text}
            </p>
          );
        })}
      </div>

      {/* Scholarly Footnotes */}
      {section.footnotes && section.footnotes.length > 0 && (
        <section className="mt-12 border-t border-[#DDD4C4] pt-6 dark:border-[#2E2A25]">
          <h3 className="text-xs font-semibold tracking-wide text-[#8B5E2B] dark:text-[#C99A5B]">
            هَوَامِشُ وَتَخْرِيجَاتُ الفَصْلِ
          </h3>
          <ol className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#575049] dark:text-[#A69E93]">
            {section.footnotes.map((fn) => (
              <li key={fn.number} className="flex gap-2.5">
                <span className="shrink-0 text-xs font-semibold text-[#8B5E2B] tabular-nums dark:text-[#C99A5B]">
                  ({toArabicDigits(fn.number)})
                </span>
                <span className="font-book text-[0.98rem] leading-[1.95]">{fn.text}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Prev / Next Chapter Footer Navigation */}
      <nav
        aria-label="التنقل بين الفصول"
        className="mt-12 grid grid-cols-1 gap-3 border-t border-[#DDD4C4] pt-7 sm:grid-cols-2 dark:border-[#2E2A25]"
      >
        {prevSection ? (
          <button
            type="button"
            onClick={() => onSelectSection(prevSection.id)}
            className="group flex items-center gap-3 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] px-4 py-3.5 text-right transition-colors hover:border-[#1D3B6B] dark:border-[#2E2A25] dark:bg-[#1B1917] dark:hover:border-[#C99A5B]"
          >
            <ArrowRight className="h-4 w-4 shrink-0 text-[#6B6357] transition-transform group-hover:translate-x-0.5 dark:text-[#A69E93]" />
            <div className="min-w-0">
              <div className="text-[11px] leading-[1.9] text-[#6B6357] dark:text-[#A69E93]">الفصل السابق</div>
              <div className="truncate font-book text-sm font-bold text-[#1C1917] dark:text-[#EFEAE0]">
                {prevSection.title}
              </div>
            </div>
          </button>
        ) : (
          <div />
        )}

        {nextSection && (
          <button
            type="button"
            onClick={() => onSelectSection(nextSection.id)}
            className="group flex items-center justify-end gap-3 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] px-4 py-3.5 text-left transition-colors hover:border-[#1D3B6B] dark:border-[#2E2A25] dark:bg-[#1B1917] dark:hover:border-[#C99A5B]"
          >
            <div className="min-w-0">
              <div className="text-[11px] leading-[1.9] text-[#6B6357] dark:text-[#A69E93]">الفصل التالي</div>
              <div className="truncate font-book text-sm font-bold text-[#1C1917] dark:text-[#EFEAE0]">
                {nextSection.title}
              </div>
            </div>
            <ArrowLeft className="h-4 w-4 shrink-0 text-[#6B6357] transition-transform group-hover:-translate-x-0.5 dark:text-[#A69E93]" />
          </button>
        )}
      </nav>
    </article>
  );
}
