import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { BOOK_METADATA, BOOK_PARTS, PDF_ASSET_URL } from '../data/bookData';
import { toArabicDigits } from '../types/audiobook';
import { downloadAudioFile } from '../utils/downloadAudio';

interface PdfViewerProps {
  page: number;
  onPageChange: (page: number) => void;
}

const PART_START_PAGES: { partId: string; title: string; page: number }[] = [
  { partId: 'muqaddima', title: 'المقدمة', page: 5 },
  { partId: 'khutba', title: 'خطبة الكتاب', page: 13 },
  { partId: 'mishkat_1', title: 'المشكاة الأولى', page: 15 },
  { partId: 'mishkat_2_m1', title: 'المصباح الأول', page: 79 },
  { partId: 'mishkat_2_m2', title: 'المصباح الثاني', page: 111 },
  { partId: 'mishkat_2_m3', title: 'المصباح الثالث والخاتمة', page: 148 },
];

export function PdfViewer({ page, onPageChange }: PdfViewerProps) {
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const safePage = Math.max(1, Math.min(BOOK_METADATA.totalPages, page));
  const viewerSrc = `${PDF_ASSET_URL}#page=${safePage}`;

  const handleDownloadPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadAudioFile(
        PDF_ASSET_URL,
        'مصباح_الهداية_إلى_الخلافة_والولاية.pdf'
      );
    } catch {
      // handled
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="mx-auto flex h-[calc(100vh-11rem)] max-w-6xl flex-col px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#DDD4C4] pb-4 dark:border-[#2E2A25]">
        <div>
          <h1 className="font-book text-xl font-bold text-[#1C1917] dark:text-[#EFEAE0]">
            النسخة المصوّرة الأصلية (PDF)
          </h1>
          <p className="mt-0.5 text-xs text-[#6B6357] dark:text-[#A69E93]">
            {BOOK_METADATA.publisher} · {toArabicDigits(BOOK_METADATA.totalPages)} صفحة · الصفحة الحالية {toArabicDigits(safePage)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#DDD4C4] bg-[#FDFBF7] px-3 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#EFEAE0] disabled:opacity-50 dark:border-[#2E2A25] dark:bg-[#1B1917] dark:text-[#EFEAE0]"
          >
            {downloadingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{downloadingPdf ? 'جارٍ التحميل...' : 'تحميل الكتاب PDF'}</span>
          </button>
        </div>
      </div>

      {/* Quick Part Jump Links */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {PART_START_PAGES.map((item) => {
          const partMeta = BOOK_PARTS.find((p) => p.id === item.partId);
          return (
            <button
              key={item.partId}
              type="button"
              onClick={() => onPageChange(item.page)}
              title={partMeta?.subtitle}
              className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                safePage === item.page
                  ? 'border-[#1D3B6B] bg-[#EFEAE0] font-medium text-[#1D3B6B] dark:border-[#C99A5B] dark:bg-[#23201D] dark:text-[#C99A5B]'
                  : 'border-[#DDD4C4] bg-[#FDFBF7] text-[#575049] hover:bg-[#EFEAE0] dark:border-[#2E2A25] dark:bg-[#1B1917] dark:text-[#A69E93]'
              }`}
            >
              {item.title} · ص {toArabicDigits(item.page)}
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-hidden rounded-md border border-[#DDD4C4] bg-[#FDFBF7] dark:border-[#2E2A25] dark:bg-[#1B1917]">
        <iframe
          key={viewerSrc}
          src={viewerSrc}
          title="النسخة المصورة لكتاب مصباح الهداية إلى الخلافة والولاية"
          className="h-full w-full border-0"
        />
      </div>
    </div>
  );
}
