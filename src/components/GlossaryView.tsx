import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { IRFANI_GLOSSARY, type GlossaryEntry } from '../data/bookData';
import { toArabicDigits } from '../types/audiobook';

type CategoryFilter = 'الكل' | GlossaryEntry['category'];

const CATEGORIES: CategoryFilter[] = [
  'الكل',
  'الحضرات الإلهية',
  'الفيض والتجلي',
  'النبوة والولاية',
  'السلوك والأسفار',
];

export function GlossaryView() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('الكل');

  const entries = useMemo(() => {
    const q = query.trim();
    return IRFANI_GLOSSARY.filter((item) => {
      if (category !== 'الكل' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.term.includes(q) ||
        item.vocalized.includes(q) ||
        item.definition.includes(q)
      );
    });
  }, [query, category]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 pb-36 sm:px-6 lg:px-8">
      <header className="border-b border-[#DDD4C4] pb-6 dark:border-[#2E2A25]">
        <p className="text-xs font-medium text-[#8B5E2B] dark:text-[#C99A5B]">
          ضبط الألفاظ والحركات والمصطلحات
        </p>
        <h1 className="font-book mt-1 text-2xl font-bold text-[#1C1917] sm:text-3xl dark:text-[#EFEAE0]">
          المُعْجَمُ العِرْفَانِيُّ لِمِصْبَاحِ الهِدَايَة
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#575049] dark:text-[#A69E93]">
          مرجع موجز لأبرز المصطلحات العرفانية والفلسفية الواردة في متن الكتاب، مضبوطةً بالشكل الكامل لبيان النطق الصحيح والمعنى الدقيق أثناء الاستماع والمطالعة.
        </p>

        {/* Search & Category Filter Bar */}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[#1D3B6B] bg-[#1D3B6B] text-[#FDFBF7] dark:border-[#C99A5B] dark:bg-[#C99A5B] dark:text-[#121110]'
                      : 'border-[#DDD4C4] bg-[#FDFBF7] text-[#575049] hover:bg-[#EFEAE0] dark:border-[#2E2A25] dark:bg-[#1B1917] dark:text-[#A69E93]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6357]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن مصطلح..."
              className="w-full rounded-md border border-[#DDD4C4] bg-[#FDFBF7] py-1.5 pr-9 pl-3 text-xs text-[#1C1917] placeholder:text-[#8E857B] focus:border-[#1D3B6B] focus:outline-none dark:border-[#2E2A25] dark:bg-[#1B1917] dark:text-[#EFEAE0]"
            />
          </div>
        </div>
      </header>

      <div className="mt-4 text-xs text-[#6B6357] tabular-nums dark:text-[#A69E93]">
        عرض {toArabicDigits(entries.length)} من {toArabicDigits(IRFANI_GLOSSARY.length)} مصطلحاً
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        {entries.map((entry) => (
          <article
            key={entry.term}
            className="rounded-md border border-[#DDD4C4] bg-[#FDFBF7] p-5 dark:border-[#2E2A25] dark:bg-[#1B1917]"
          >
            <div className="text-[11px] font-medium text-[#8B5E2B] dark:text-[#C99A5B]">
              {entry.category}
            </div>
            <h2 className="font-book mt-1 text-xl font-bold text-[#1D3B6B] dark:text-[#EFEAE0]">
              {entry.vocalized}
            </h2>
            <p className="font-book mt-2.5 text-[1.06rem] leading-[2.05] text-[#2F2A25] dark:text-[#CFC8BC]">
              {entry.definition}
            </p>
          </article>
        ))}
      </div>

      {entries.length === 0 && (
        <div className="py-16 text-center text-sm text-[#6B6357] dark:text-[#A69E93]">
          لم يُعثر على مصطلح مطابق للبحث.
        </div>
      )}
    </div>
  );
}
