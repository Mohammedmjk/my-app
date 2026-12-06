import { useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Square,
  Volume2,
} from 'lucide-react';
import {
  BOOK_METADATA,
  BOOK_PARTS,
  BOOK_SECTIONS,
  getSectionsByPart,
  type PartId,
} from '../data/bookData';
import {
  formatBytes,
  formatDuration,
  toArabicDigits,
  type AudiobookStatusResponse,
  type PaceId,
  type SectionAudioStatus,
  type VoiceId,
} from '../types/audiobook';
import { downloadAudioFile } from '../utils/downloadAudio';

interface AudiobookStudioProps {
  status: AudiobookStatusResponse | null;
  statusMap: Record<string, SectionAudioStatus>;
  voice: VoiceId;
  pace: PaceId;
  includeFootnotes: boolean;
  isBatchRunning: boolean;
  generatingSectionId: string | null;
  playingSectionId: string | null;
  isPlaying: boolean;
  onVoiceChange: (voice: VoiceId) => void;
  onPaceChange: (pace: PaceId) => void;
  onIncludeFootnotesChange: (val: boolean) => void;
  onStartFullBookGeneration: () => void;
  onStartPartGeneration: (partId: PartId) => void;
  onStopBatchGeneration: () => void;
  onGenerateSingle: (sectionId: string, force?: boolean) => void;
  onPlaySection: (sectionId: string) => void;
  onOpenSection: (sectionId: string) => void;
  onError?: (msg: string) => void;
}

export function AudiobookStudio({
  status,
  statusMap,
  voice,
  pace,
  includeFootnotes,
  isBatchRunning,
  generatingSectionId,
  playingSectionId,
  isPlaying,
  onVoiceChange,
  onPaceChange,
  onIncludeFootnotesChange,
  onStartFullBookGeneration,
  onStartPartGeneration,
  onStopBatchGeneration,
  onGenerateSingle,
  onPlaySection,
  onOpenSection,
  onError,
}: AudiobookStudioProps) {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadPct, setDownloadPct] = useState<number>(0);
  const [readyBlob, setReadyBlob] = useState<{
    blobUrl: string;
    filename: string;
    byteLength: number;
  } | null>(null);

  const readyCount = status?.readyCount ?? 0;
  const totalSections = BOOK_SECTIONS.length;
  const progressPct = totalSections > 0 ? Math.round((readyCount / totalSections) * 100) : 0;
  const isComplete = readyCount === totalSections;
  const fullMp3Url = `/api/audiobook/download/full?voice=${voice}&pace=${pace}&format=mp3`;
  const fullWavUrl = `/api/audiobook/download/full?voice=${voice}&pace=${pace}&format=wav`;

  const effectiveGenId = generatingSectionId || status?.generatingSectionId || null;
  const effectiveBatchRunning = isBatchRunning || Boolean(status?.batchRunning);

  const activeGeneratingSection = effectiveGenId
    ? BOOK_SECTIONS.find((s) => s.id === effectiveGenId)
    : null;

  const handleDownloadKey = async (key: string, url: string, filename: string) => {
    if (downloadingKey) return;
    setDownloadingKey(key);
    setDownloadPct(0);
    try {
      const result = await downloadAudioFile(url, filename, (loaded, total) => {
        if (total > 0) {
          setDownloadPct(Math.min(100, Math.round((loaded / total) * 100)));
        }
      });
      if (result) {
        setReadyBlob(result);
      }
    } catch (err) {
      if (onError) {
        onError(err instanceof Error ? err.message : 'تعذّر تحميل الملف الصوتي.');
      }
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 pb-36 sm:px-6 lg:px-8">
      {/* Studio Edition Header */}
      <section className="rounded-md border border-[#DDD4C4] bg-[#FDFBF7] p-6 sm:p-8 dark:border-[#2E2A25] dark:bg-[#1B1917]">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-[#8B5E2B] dark:text-[#C99A5B]">
              إصدار صوتي كامل عالي الدقة · متاح بصيغة MP3 القياسية وصيغة WAV الخام
            </p>
            <h1 className="font-book mt-1.5 text-2xl font-bold text-[#1C1917] sm:text-3xl dark:text-[#EFEAE0]">
              {BOOK_METADATA.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#575049] dark:text-[#A69E93]">
              قراءة صوتية كاملة للكتاب بجميع فصوله ومصطلحاته العرفانية المشكولة، بصوتٍ رجوليّ حكيم عميق وإلقاء نثريّ هادئ رصين للآيات القرآنية والأحاديث الشريفة دون أي تلحين أو تطريب.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
            {effectiveBatchRunning ? (
              <button
                type="button"
                onClick={onStopBatchGeneration}
                className="inline-flex h-11 items-center gap-2 rounded-md border border-[#8B5E2B] bg-[#EFEAE0] px-4 text-sm font-medium text-[#1C1917] transition-colors hover:bg-[#E5DCCD] dark:border-[#C99A5B] dark:bg-[#23201D] dark:text-[#EFEAE0]"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>إيقاف التوليد المتتابع</span>
              </button>
            ) : (
              !isComplete && (
                <button
                  type="button"
                  onClick={() => onStartFullBookGeneration()}
                  disabled={Boolean(effectiveGenId)}
                  className="inline-flex h-11 items-center gap-2 rounded-md bg-[#1D3B6B] px-5 text-sm font-medium text-[#FDFBF7] transition-colors hover:bg-[#162F57] disabled:opacity-50 dark:bg-[#C99A5B] dark:text-[#121110] dark:hover:bg-[#B88848]"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>
                    {readyCount > 0
                      ? `استكمال باقي الفصول (${toArabicDigits(totalSections - readyCount)} متبقية)`
                      : 'توليد وتحميل الكتاب الكامل'}
                  </span>
                </button>
              )
            )}

            {readyCount > 0 && (
              <>
                <button
                  type="button"
                  disabled={Boolean(downloadingKey)}
                  onClick={() =>
                    handleDownloadKey(
                      'full_mp3',
                      fullMp3Url,
                      isComplete
                        ? 'مصباح_الهداية_الكتاب_الصوتي_الكامل.mp3'
                        : `مصباح_الهداية_الكتاب_الصوتي_${readyCount}_فصول.mp3`
                    )
                  }
                  className={`inline-flex h-11 items-center gap-2 rounded-md px-5 text-sm font-medium transition-colors disabled:opacity-50 ${
                    isComplete
                      ? 'bg-[#1D3B6B] text-[#FDFBF7] hover:bg-[#162F57] dark:bg-[#C99A5B] dark:text-[#121110] dark:hover:bg-[#B88848]'
                      : 'border border-[#1D3B6B] bg-[#FDFBF7] text-[#1D3B6B] hover:bg-[#EFEAE0] dark:border-[#C99A5B] dark:bg-[#121110] dark:text-[#C99A5B] dark:hover:bg-[#23201D]'
                  }`}
                >
                  {downloadingKey === 'full_mp3' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  <span>
                    {downloadingKey === 'full_mp3'
                      ? `جارٍ التحميل... ${toArabicDigits(downloadPct)}٪`
                      : isComplete
                        ? 'تحميل الكتاب الكامل (MP3)'
                        : `تحميل المولَّد بصيغة MP3 (${toArabicDigits(readyCount)} فصول)`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(downloadingKey)}
                  onClick={() =>
                    handleDownloadKey(
                      'full_wav',
                      fullWavUrl,
                      isComplete
                        ? 'مصباح_الهداية_الكتاب_الصوتي_الكامل.wav'
                        : `مصباح_الهداية_الكتاب_الصوتي_${readyCount}_فصول.wav`
                    )
                  }
                  className="inline-flex h-11 items-center gap-1.5 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] px-3.5 text-xs font-medium text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] disabled:opacity-50 dark:border-[#2E2A25] dark:bg-[#121110] dark:text-[#A69E93] dark:hover:bg-[#23201D]"
                >
                  {downloadingKey === 'full_wav' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {downloadingKey === 'full_wav'
                      ? `WAV ${toArabicDigits(downloadPct)}٪`
                      : 'WAV خام'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Instant 1-Click Direct Save Banner once Blob is ready in browser RAM */}
        {readyBlob && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-700/30 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-100">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>
                الملف الصوتي جاهز في ذاكرة المتصفح (<strong>{readyBlob.filename}</strong> ·{' '}
                {formatBytes(readyBlob.byteLength)}). إذا لم يحفظه المتصفح تلقائياً اضغط زر الحفظ المباشر:
              </span>
            </div>
            <a
              href={readyBlob.blobUrl}
              download={readyBlob.filename}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>حفظ الملف الصوتي على جهازك الآن</span>
            </a>
          </div>
        )}

        {/* Progress Bar & Summary Metrics */}
        <div className="mt-7 border-t border-[#DDD4C4] pt-5 dark:border-[#2E2A25]">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#575049] dark:text-[#A69E93]">
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span className="font-semibold text-[#1C1917] dark:text-[#EFEAE0]">
                {toArabicDigits(readyCount)} / {toArabicDigits(totalSections)} فصلاً جاهزاً
              </span>
              <span>·</span>
              <span>المدة الإجمالية: {formatDuration(status?.totalDurationSeconds ?? 0)}</span>
              <span>·</span>
              <span>الحجم الإجمالي: {formatBytes(status?.totalBytes ?? 0)}</span>
            </div>
            <span className="font-semibold text-[#1D3B6B] tabular-nums dark:text-[#C99A5B]">
              {toArabicDigits(progressPct)}٪
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAE3D5] dark:bg-[#2A2622]">
            <div
              className="h-full rounded-full bg-[#1D3B6B] transition-all duration-500 dark:bg-[#C99A5B]"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {activeGeneratingSection && (
            <div className="mt-3 flex items-center gap-2 text-xs text-[#1D3B6B] dark:text-[#C99A5B]">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>
                جارٍ الآن توليد الفصل {toArabicDigits(activeGeneratingSection.order)} في الخلفية على الخادم:{' '}
                <strong className="font-semibold">{activeGeneratingSection.title}</strong> — يُحفظ كل فصل تلقائياً فور اكتماله.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Narrator Voice & Reading Style Controls */}
      <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Voice Selection */}
        <div className="rounded-md border border-[#DDD4C4] bg-[#FDFBF7] p-4 dark:border-[#2E2A25] dark:bg-[#1B1917]">
          <h2 className="text-xs font-semibold text-[#8B5E2B] dark:text-[#C99A5B]">
            نبرة القارئ
          </h2>
          <div className="mt-3 space-y-2">
            {(
              [
                {
                  id: 'Charon',
                  name: 'حكيم عميق ووقور',
                  desc: 'صوت رجولي دافئ وهادئ يلائم النصوص العرفانية (الافتراضي)',
                },
                {
                  id: 'Fenrir',
                  name: 'جهوري رخيم ورزين',
                  desc: 'صوت رجولي عميق ذو نبرة خطابية واضحة ومتزنة',
                },
              ] as const
            ).map((opt) => {
              const selected = voice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isBatchRunning || Boolean(generatingSectionId)}
                  onClick={() => onVoiceChange(opt.id)}
                  className={`flex w-full items-start justify-between gap-2 rounded-md border px-3 py-2.5 text-right transition-colors disabled:opacity-50 ${
                    selected
                      ? 'border-[#1D3B6B] bg-[#F3EFE6] dark:border-[#C99A5B] dark:bg-[#23201D]'
                      : 'border-[#DDD4C4] hover:bg-[#F8F5EE] dark:border-[#2E2A25] dark:hover:bg-[#1F1C19]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-[#1C1917] dark:text-[#EFEAE0]">
                      {opt.name}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-[#6B6357] dark:text-[#A69E93]">
                      {opt.desc}
                    </div>
                  </div>
                  {selected && (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#1D3B6B] dark:text-[#C99A5B]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pace Selection */}
        <div className="rounded-md border border-[#DDD4C4] bg-[#FDFBF7] p-4 dark:border-[#2E2A25] dark:bg-[#1B1917]">
          <h2 className="text-xs font-semibold text-[#8B5E2B] dark:text-[#C99A5B]">
            إيقاع القراءة
          </h2>
          <div className="mt-3 space-y-2">
            {(
              [
                {
                  id: 'contemplative',
                  name: 'تأملية هادئة ومتمهّلة',
                  desc: 'وقفات مدروسة تمنح المستمع فرصة تدبّر المعاني الدقيقة',
                },
                {
                  id: 'balanced',
                  name: 'فصيحة معتدلة ومتدفقة',
                  desc: 'سرعة كتاب صوتي كلاسيكي متّزن وواضح المخارج',
                },
              ] as const
            ).map((opt) => {
              const selected = pace === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isBatchRunning || Boolean(generatingSectionId)}
                  onClick={() => onPaceChange(opt.id)}
                  className={`flex w-full items-start justify-between gap-2 rounded-md border px-3 py-2.5 text-right transition-colors disabled:opacity-50 ${
                    selected
                      ? 'border-[#1D3B6B] bg-[#F3EFE6] dark:border-[#C99A5B] dark:bg-[#23201D]'
                      : 'border-[#DDD4C4] hover:bg-[#F8F5EE] dark:border-[#2E2A25] dark:hover:bg-[#1F1C19]'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-[#1C1917] dark:text-[#EFEAE0]">
                      {opt.name}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-[#6B6357] dark:text-[#A69E93]">
                      {opt.desc}
                    </div>
                  </div>
                  {selected && (
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#1D3B6B] dark:text-[#C99A5B]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pronunciation Standards & Footnotes */}
        <div className="flex flex-col justify-between rounded-md border border-[#DDD4C4] bg-[#FDFBF7] p-4 dark:border-[#2E2A25] dark:bg-[#1B1917]">
          <div>
            <h2 className="text-xs font-semibold text-[#8B5E2B] dark:text-[#C99A5B]">
              ضوابط الأداء الصوتي
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#575049] dark:text-[#A69E93]">
              <li>• التزام تام بالحركات والتشكيل والإعراب والمصطلحات العرفانية.</li>
              <li>• قراءة الآيات القرآنية والأحاديث قراءةً نثريةً وقورةً بلا تلحين أو تطريب.</li>
              <li>• دمج تلقائي للفصول بوقفات هادئة عند تحميل الكتاب الكامل.</li>
            </ul>
          </div>

          <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 border-t border-[#DDD4C4] pt-3 dark:border-[#2E2A25]">
            <span className="text-xs font-medium text-[#1C1917] dark:text-[#EFEAE0]">
              تضمين الهوامش في القراءة
            </span>
            <input
              type="checkbox"
              checked={includeFootnotes}
              disabled={isBatchRunning || Boolean(generatingSectionId)}
              onChange={(e) => onIncludeFootnotesChange(e.target.checked)}
              className="h-4 w-4 rounded border-[#DDD4C4] accent-[#1D3B6B] dark:accent-[#C99A5B]"
            />
          </label>
        </div>
      </section>

      {/* Parts & Chapters Production Matrix */}
      <section className="mt-8 space-y-6">
        {BOOK_PARTS.map((part) => {
          const partSections = getSectionsByPart(part.id);
          const partReadyCount = partSections.filter((s) => statusMap[s.id]?.ready).length;
          const partDuration = partSections.reduce(
            (acc, s) => acc + (statusMap[s.id]?.durationSeconds ?? 0),
            0
          );
          const partMp3Url = `/api/audiobook/download/part/${part.id}?voice=${voice}&pace=${pace}&format=mp3`;
          const partWavUrl = `/api/audiobook/download/part/${part.id}?voice=${voice}&pace=${pace}&format=wav`;

          return (
            <div
              key={part.id}
              className="overflow-hidden rounded-md border border-[#DDD4C4] bg-[#FDFBF7] dark:border-[#2E2A25] dark:bg-[#1B1917]"
            >
              {/* Part Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDD4C4] bg-[#F3EFE6] px-5 py-3.5 dark:border-[#2E2A25] dark:bg-[#171513]">
                <div>
                  <h3 className="font-book text-lg font-bold text-[#1C1917] dark:text-[#EFEAE0]">
                    {part.title}
                  </h3>
                  <p className="text-xs text-[#6B6357] tabular-nums dark:text-[#A69E93]">
                    ص {part.pageRange} · {toArabicDigits(partReadyCount)} من{' '}
                    {toArabicDigits(partSections.length)} فصول جاهزة
                    {partDuration > 0 ? ` · ${formatDuration(partDuration)}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {partReadyCount < partSections.length && (
                    <button
                      type="button"
                      disabled={isBatchRunning || Boolean(generatingSectionId)}
                      onClick={() => onStartPartGeneration(part.id)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] px-3 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#EFEAE0] disabled:opacity-45 dark:border-[#2E2A25] dark:bg-[#1B1917] dark:text-[#EFEAE0] dark:hover:bg-[#23201D]"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-[#1D3B6B] dark:text-[#C99A5B]" />
                      <span>توليد هذا القسم</span>
                    </button>
                  )}

                  {partReadyCount > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(downloadingKey)}
                        onClick={() =>
                          handleDownloadKey(
                            `part_mp3_${part.id}`,
                            partMp3Url,
                            `مصباح_الهداية_القسم_${String(part.order).padStart(2, '0')}.mp3`
                          )
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#1D3B6B]/40 bg-[#FDFBF7] px-3 text-xs font-medium text-[#1D3B6B] transition-colors hover:bg-[#EFEAE0] disabled:opacity-50 dark:border-[#C99A5B]/40 dark:bg-[#1B1917] dark:text-[#C99A5B]"
                      >
                        {downloadingKey === `part_mp3_${part.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {downloadingKey === `part_mp3_${part.id}`
                            ? 'جارٍ التحميل...'
                            : 'تحميل القسم (MP3)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(downloadingKey)}
                        onClick={() =>
                          handleDownloadKey(
                            `part_wav_${part.id}`,
                            partWavUrl,
                            `مصباح_الهداية_القسم_${String(part.order).padStart(2, '0')}.wav`
                          )
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] px-2.5 text-xs text-[#575049] transition-colors hover:bg-[#EFEAE0] disabled:opacity-50 dark:border-[#2E2A25] dark:bg-[#1B1917] dark:text-[#A69E93]"
                      >
                        {downloadingKey === `part_wav_${part.id}` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span>WAV</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Chapters Table Rows */}
              <ul className="divide-y divide-[#DDD4C4]/70 dark:divide-[#2E2A25]">
                {partSections.map((sec) => {
                  const meta = statusMap[sec.id];
                  const ready = Boolean(meta?.ready);
                  const isThisGen = generatingSectionId === sec.id;
                  const isThisPlaying = playingSectionId === sec.id && isPlaying;
                  const secMp3Url = `/api/audiobook/download/section/${sec.id}?voice=${voice}&pace=${pace}&format=mp3`;
                  const secWavUrl = `/api/audiobook/download/section/${sec.id}?voice=${voice}&pace=${pace}&format=wav`;

                  return (
                    <li
                      key={sec.id}
                      className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6357] tabular-nums dark:text-[#A69E93]">
                          <span className="font-semibold text-[#8B5E2B] dark:text-[#C99A5B]">
                            {toArabicDigits(sec.order)}.
                          </span>
                          <span>{sec.label}</span>
                          <span>·</span>
                          <span>
                            ص {toArabicDigits(sec.pageStart)}–{toArabicDigits(sec.pageEnd)}
                          </span>
                          {ready && meta && (
                            <>
                              <span>·</span>
                              <span className="text-[#1D3B6B] dark:text-[#C99A5B]">
                                جاهز · {formatDuration(meta.durationSeconds)} ·{' '}
                                {formatBytes(meta.byteLength)}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenSection(sec.id)}
                          className="mt-0.5 text-right font-book text-base font-bold text-[#1C1917] hover:text-[#1D3B6B] dark:text-[#EFEAE0] dark:hover:text-[#C99A5B]"
                        >
                          {sec.title}
                        </button>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {ready ? (
                          <>
                            <button
                              type="button"
                              onClick={() => onPlaySection(sec.id)}
                              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
                                isThisPlaying
                                  ? 'bg-[#1D3B6B] text-[#FDFBF7] dark:bg-[#C99A5B] dark:text-[#121110]'
                                  : 'border border-[#DDD4C4] bg-[#F8F5EE] text-[#1C1917] hover:bg-[#EFEAE0] dark:border-[#2E2A25] dark:bg-[#121110] dark:text-[#EFEAE0]'
                              }`}
                            >
                              {isThisPlaying ? (
                                <>
                                  <Pause className="h-3.5 w-3.5" />
                                  <span>إيقاف</span>
                                </>
                              ) : (
                                <>
                                  <Play className="h-3.5 w-3.5" />
                                  <span>تشغيل</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(downloadingKey)}
                              onClick={() =>
                                handleDownloadKey(
                                  `sec_mp3_${sec.id}`,
                                  secMp3Url,
                                  `مصباح_الهداية_${String(sec.order).padStart(2, '0')}_${sec.label.replace(/\s+/g, '_')}.mp3`
                                )
                              }
                              title="تحميل هذا الفصل بصيغة MP3"
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#1D3B6B]/40 bg-[#FDFBF7] px-2.5 text-xs font-medium text-[#1D3B6B] transition-colors hover:bg-[#EFEAE0] disabled:opacity-50 dark:border-[#C99A5B]/40 dark:bg-[#121110] dark:text-[#C99A5B] dark:hover:bg-[#23201D]"
                            >
                              {downloadingKey === `sec_mp3_${sec.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              <span>MP3</span>
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(downloadingKey)}
                              onClick={() =>
                                handleDownloadKey(
                                  `sec_wav_${sec.id}`,
                                  secWavUrl,
                                  `مصباح_الهداية_${String(sec.order).padStart(2, '0')}_${sec.label.replace(/\s+/g, '_')}.wav`
                                )
                              }
                              title="تحميل هذا الفصل بصيغة WAV خام"
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-[#DDD4C4] px-2 text-xs text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] disabled:opacity-50 dark:border-[#2E2A25] dark:text-[#A69E93] dark:hover:bg-[#23201D]"
                            >
                              {downloadingKey === `sec_wav_${sec.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              <span>WAV</span>
                            </button>

                            <button
                              type="button"
                              disabled={Boolean(generatingSectionId)}
                              onClick={() => onGenerateSingle(sec.id, true)}
                              title="إعادة التوليد"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#DDD4C4] text-[#6B6357] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] disabled:opacity-40 dark:border-[#2E2A25] dark:text-[#A69E93] dark:hover:bg-[#23201D]"
                            >
                              {isThisGen ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(generatingSectionId)}
                            onClick={() => onGenerateSingle(sec.id, false)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#1D3B6B]/40 bg-[#F8F5EE] px-3 text-xs font-medium text-[#1D3B6B] transition-colors hover:bg-[#EFEAE0] disabled:opacity-45 dark:border-[#C99A5B]/40 dark:bg-[#121110] dark:text-[#C99A5B]"
                          >
                            {isThisGen ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>جارٍ التوليد...</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3.5 w-3.5" />
                                <span>توليد الصوت</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </section>
    </div>
  );
}
