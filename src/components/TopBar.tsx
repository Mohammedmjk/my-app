import { BookOpen, Download, Loader2, Moon, PanelRight, Sun } from 'lucide-react';
import { toArabicDigits, type ViewTab } from '../types/audiobook';

interface TopBarProps {
  activeTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  readyCount: number;
  totalSections: number;
  isDownloading?: boolean;
  downloadPct?: number;
  onPrimaryDownloadClick: () => void;
  onOpenMobileIndex: () => void;
  /** Tabs available in this build (the bundled app has no server-side studio or PDF view). */
  availableTabs?: ViewTab[];
  hidePrimaryDownload?: boolean;
}

const NAV_ITEMS: { id: ViewTab; label: string }[] = [
  { id: 'reader', label: 'القراءة والاستماع' },
  { id: 'studio', label: 'الكتاب الصوتي الكامل' },
  { id: 'glossary', label: 'المعجم العرفاني' },
  { id: 'pdf', label: 'النسخة المصوّرة' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  darkMode,
  onToggleDarkMode,
  readyCount,
  totalSections,
  isDownloading = false,
  downloadPct = 0,
  onPrimaryDownloadClick,
  onOpenMobileIndex,
  availableTabs,
  hidePrimaryDownload = false,
}: TopBarProps) {
  const isComplete = readyCount === totalSections && totalSections > 0;
  const navItems = availableTabs
    ? NAV_ITEMS.filter((item) => availableTabs.includes(item.id))
    : NAV_ITEMS;

  return (
    <header className="sticky top-0 z-30 border-b border-[#DDD4C4] bg-[#F8F5EE] dark:border-[#2E2A25] dark:bg-[#121110]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8 lg:px-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 whitespace-nowrap">
          {activeTab === 'reader' && (
            <button
              type="button"
              onClick={onOpenMobileIndex}
              aria-label="فهرس الكتاب"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md border border-[#DDD4C4] px-2.5 text-xs font-medium text-[#1C1917] transition-colors hover:bg-[#EFEAE0] dark:border-[#2E2A25] dark:text-[#EFEAE0] dark:hover:bg-[#23201D]"
            >
              <PanelRight className="h-3.5 w-3.5" />
              <span className="hidden min-[380px]:inline">الفهرس</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onSelectTab('reader')}
            className="flex items-center gap-2.5 text-right focus:outline-none"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[#8B5E2B]/35 bg-[#EFEAE0] text-[#1D3B6B] dark:border-[#C99A5B]/35 dark:bg-[#1B1917] dark:text-[#C99A5B]">
              <BookOpen className="h-4 w-4" />
            </span>
            <span className="font-book text-xl font-bold tracking-tight text-[#1C1917] dark:text-[#EFEAE0]">
              مصباح الهداية
            </span>
          </button>
        </div>

        {/* Zone 2: Primary Navigation Links */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden items-center gap-7 md:flex lg:gap-8"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative whitespace-nowrap py-5 text-sm font-medium transition-colors ${
                  active
                    ? 'text-[#1D3B6B] dark:text-[#C99A5B]'
                    : 'text-[#575049] hover:text-[#1C1917] dark:text-[#A69E93] dark:hover:text-[#EFEAE0]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#1D3B6B] dark:bg-[#C99A5B]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme Toggle + Single Primary CTA */}
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          <button
            type="button"
            onClick={onToggleDarkMode}
            title={darkMode ? 'الوضع النهاري الورقي' : 'وضع القراءة الليلي'}
            aria-label={darkMode ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[#DDD4C4] text-[#575049] transition-colors hover:bg-[#EFEAE0] hover:text-[#1C1917] dark:border-[#2E2A25] dark:text-[#A69E93] dark:hover:bg-[#23201D] dark:hover:text-[#EFEAE0]"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            disabled={isDownloading}
            onClick={onPrimaryDownloadClick}
            aria-label={
              isDownloading
                ? `جارٍ التحميل ${toArabicDigits(downloadPct)}٪`
                : 'إنتاج وتحميل الكتاب بصيغة MP3'
            }
            className={`h-9 items-center gap-2 rounded-md bg-[#1D3B6B] px-2.5 text-sm font-medium text-[#FDFBF7] transition-colors hover:bg-[#162F57] disabled:opacity-60 sm:px-3.5 dark:bg-[#C99A5B] dark:text-[#121110] dark:hover:bg-[#B88848] ${
              hidePrimaryDownload ? 'hidden' : 'inline-flex'
            }`}
          >
            {isDownloading ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            ) : (
              <Download className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden whitespace-nowrap sm:inline">
              {isDownloading
                ? `جارٍ التحميل... ${toArabicDigits(downloadPct)}٪`
                : isComplete
                  ? 'تحميل الكتاب الكامل (MP3)'
                  : readyCount > 0
                    ? `تحميل الكتاب (${toArabicDigits(readyCount)} فصول MP3)`
                    : 'إنتاج وتحميل الكتاب'}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Secondary Navigation Strip */}
      <div className="flex flex-wrap items-center gap-1 border-t border-[#DDD4C4]/70 px-3 py-1.5 md:hidden dark:border-[#2E2A25]">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#EFEAE0] text-[#1D3B6B] dark:bg-[#23201D] dark:text-[#C99A5B]'
                  : 'text-[#575049] dark:text-[#A69E93]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
