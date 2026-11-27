import { useEffect, useRef, type ReactNode } from 'react';
import {
  Bot,
  CalendarDays,
  ChefHat,
  Flame,
  Package,
  Search,
  Settings,
  ShoppingBasket,
  Timer,
  X,
} from 'lucide-react';
import type { PantrySummary } from '../types/api';

export type ActiveTab =
  | 'cook-now'
  | 'pantry'
  | 'meal-plan'
  | 'shop-list'
  | 'meal-prep';

interface LayoutShellProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  summary: PantrySummary;
  shopRemainingCount: number;
  prepRemainingCount: number;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onJumpToUseSoon: () => void;
  apiConnected: boolean | null;
  offlineQueueCount?: number;
  onFlushOfflineQueue?: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  onOpenSettings: () => void;
  rightPanel?: ReactNode;
  children: ReactNode;
}

export function LayoutShell({
  activeTab,
  onTabChange,
  summary,
  shopRemainingCount,
  prepRemainingCount,
  searchQuery,
  onSearchChange,
  onJumpToUseSoon,
  apiConnected,
  offlineQueueCount = 0,
  onFlushOfflineQueue,
  copilotOpen,
  onToggleCopilot,
  onOpenSettings,
  rightPanel,
  children,
}: LayoutShellProps) {
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="min-h-[100dvh] bg-[#FAF7F2] text-[#1C1A17] flex flex-col md:flex-row">
      {/* Desktop Left Navigation Rail (240px) */}
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex md:w-[240px] md:shrink-0 md:flex-col md:fixed md:inset-y-0 md:left-0 bg-[#F2ECE1] border-r border-[#E4DDD0] z-40"
      >
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-[#E4DDD0]">
          <span className="w-8 h-8 rounded-lg bg-[#4D7C0F] text-[#FAF7F2] flex items-center justify-center shrink-0">
            <ChefHat className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <span className="font-display font-semibold text-[16px] tracking-[-0.02em] text-[#1C1A17]">
            OneStopMealPrep
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 flex flex-col gap-1 overflow-y-auto">
          <button
            type="button"
            onClick={() => onTabChange('cook-now')}
            aria-current={activeTab === 'cook-now' ? 'page' : undefined}
            className={`w-full min-h-[42px] px-3 py-2 rounded-lg flex items-center justify-between text-left text-[14px] transition-colors duration-150 ${
              activeTab === 'cook-now'
                ? 'bg-[#FFFFFF] text-[#1C1A17] font-semibold border border-[#E4DDD0] shadow-[0_1px_2px_rgba(28,26,23,0.04)]'
                : 'text-[#575148] hover:bg-[#FAF7F2]/70 hover:text-[#1C1A17] border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Flame
                className={`w-4 h-4 ${
                  activeTab === 'cook-now' ? 'text-[#4D7C0F]' : 'text-[#575148]'
                }`}
                strokeWidth={1.75}
              />
              <span>Cook Now</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('pantry')}
            aria-current={activeTab === 'pantry' ? 'page' : undefined}
            className={`w-full min-h-[42px] px-3 py-2 rounded-lg flex items-center justify-between text-left text-[14px] transition-colors duration-150 ${
              activeTab === 'pantry'
                ? 'bg-[#FFFFFF] text-[#1C1A17] font-semibold border border-[#E4DDD0] shadow-[0_1px_2px_rgba(28,26,23,0.04)]'
                : 'text-[#575148] hover:bg-[#FAF7F2]/70 hover:text-[#1C1A17] border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Package
                className={`w-4 h-4 ${
                  activeTab === 'pantry' ? 'text-[#4D7C0F]' : 'text-[#575148]'
                }`}
                strokeWidth={1.75}
              />
              <span>Pantry</span>
            </span>
            <span className="font-mono-data text-[12px] px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] text-[#575148]">
              {summary.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('meal-plan')}
            aria-current={activeTab === 'meal-plan' ? 'page' : undefined}
            className={`w-full min-h-[42px] px-3 py-2 rounded-lg flex items-center justify-between text-left text-[14px] transition-colors duration-150 ${
              activeTab === 'meal-plan'
                ? 'bg-[#FFFFFF] text-[#1C1A17] font-semibold border border-[#E4DDD0] shadow-[0_1px_2px_rgba(28,26,23,0.04)]'
                : 'text-[#575148] hover:bg-[#FAF7F2]/70 hover:text-[#1C1A17] border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <CalendarDays
                className={`w-4 h-4 ${
                  activeTab === 'meal-plan' ? 'text-[#4D7C0F]' : 'text-[#575148]'
                }`}
                strokeWidth={1.75}
              />
              <span>Meal Plan</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('shop-list')}
            aria-current={activeTab === 'shop-list' ? 'page' : undefined}
            className={`w-full min-h-[42px] px-3 py-2 rounded-lg flex items-center justify-between text-left text-[14px] transition-colors duration-150 ${
              activeTab === 'shop-list'
                ? 'bg-[#FFFFFF] text-[#1C1A17] font-semibold border border-[#E4DDD0] shadow-[0_1px_2px_rgba(28,26,23,0.04)]'
                : 'text-[#575148] hover:bg-[#FAF7F2]/70 hover:text-[#1C1A17] border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ShoppingBasket
                className={`w-4 h-4 ${
                  activeTab === 'shop-list' ? 'text-[#4D7C0F]' : 'text-[#575148]'
                }`}
                strokeWidth={1.75}
              />
              <span>Shop List</span>
            </span>
            <span className="font-mono-data text-[12px] px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] text-[#575148]">
              {shopRemainingCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('meal-prep')}
            aria-current={activeTab === 'meal-prep' ? 'page' : undefined}
            className={`w-full min-h-[42px] px-3 py-2 rounded-lg flex items-center justify-between text-left text-[14px] transition-colors duration-150 ${
              activeTab === 'meal-prep'
                ? 'bg-[#FFFFFF] text-[#1C1A17] font-semibold border border-[#E4DDD0] shadow-[0_1px_2px_rgba(28,26,23,0.04)]'
                : 'text-[#575148] hover:bg-[#FAF7F2]/70 hover:text-[#1C1A17] border border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Timer
                className={`w-4 h-4 ${
                  activeTab === 'meal-prep' ? 'text-[#4D7C0F]' : 'text-[#575148]'
                }`}
                strokeWidth={1.75}
              />
              <span>Meal Prep</span>
            </span>
            <span className="font-mono-data text-[12px] px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] text-[#575148]">
              {prepRemainingCount}
            </span>
          </button>
        </nav>

        <div className="p-3 border-t border-[#E4DDD0] space-y-2">
          <button
            type="button"
            onClick={onToggleCopilot}
            aria-pressed={copilotOpen}
            className={`w-full min-h-[42px] px-3 py-2 rounded-lg border flex items-center justify-between text-[13px] font-medium transition-colors duration-150 ${
              copilotOpen
                ? 'bg-[#ECFCCB] border-[#4D7C0F] text-[#365314]'
                : 'bg-[#FAF7F2] border-[#E4DDD0] hover:border-[#4D7C0F] text-[#1C1A17]'
            }`}
          >
            <span className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
              <span>AI Co-pilot</span>
            </span>
            <span className="text-[11px] font-medium">
              {copilotOpen ? 'Open' : 'Chat'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full min-h-[38px] px-3 py-1.5 rounded-lg text-[#575148] hover:text-[#1C1A17] hover:bg-[#FAF7F2]/70 flex items-center gap-2 text-[13px] transition-colors"
          >
            <Settings className="w-4 h-4" strokeWidth={1.75} />
            <span>Settings</span>
          </button>

          {offlineQueueCount > 0 && (
            <button
              type="button"
              onClick={onFlushOfflineQueue}
              className="w-full px-3 py-1.5 rounded-lg bg-[#FEF3C7] border border-[#F5D07A] text-[#92400E] text-[12px] font-medium flex items-center justify-between gap-2"
            >
              <span>{offlineQueueCount} offline change(s)</span>
              <span className="underline">Sync</span>
            </button>
          )}

          <div className="px-2 pt-1 flex items-center justify-between text-[12px] text-[#575148]">
            <span>Kitchen API</span>
            <span className="flex items-center gap-1.5 font-mono-data">
              <span
                className={`w-2 h-2 rounded-full ${
                  apiConnected === true
                    ? 'bg-[#4D7C0F]'
                    : apiConnected === false
                      ? 'bg-[#B91C1C]'
                      : 'bg-[#B45309]'
                }`}
              />
              {apiConnected === true
                ? 'Synced'
                : apiConnected === false
                  ? 'Offline'
                  : 'Checking'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content + Collapsible Right Co-pilot Panel */}
      <div className="flex-1 md:pl-[240px] flex min-w-0">
        <div className="flex-1 flex flex-col min-w-0 pb-20 md:pb-8">
          {/* Sticky Compact Header */}
          <header className="sticky top-0 z-30 h-14 bg-[#FAF7F2] border-b border-[#E4DDD0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 md:hidden shrink-0">
              <span className="w-7 h-7 rounded-md bg-[#4D7C0F] text-[#FAF7F2] flex items-center justify-center">
                <ChefHat className="w-4 h-4" strokeWidth={1.75} />
              </span>
              <span className="font-display font-semibold text-[15px] tracking-[-0.02em] text-[#1C1A17] hidden xs:inline">
                OneStopMealPrep
              </span>
            </div>

            {/* Global Quick Search */}
            <div className="relative flex-1 max-w-md">
              <Search
                className="w-4 h-4 text-[#7A7267] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={
                  activeTab === 'cook-now'
                    ? 'Search dishes or ingredients… (/)'
                    : activeTab === 'meal-plan'
                      ? 'Highlight dishes in week plan… (/)'
                      : activeTab === 'shop-list'
                        ? 'Search shopping checklist… (/)'
                        : activeTab === 'meal-prep'
                          ? 'Search meal prep tasks… (/)'
                          : 'Search pantry items… (/)'
                }
                aria-label="Global quick search"
                className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] text-[14px] text-[#1C1A17] placeholder:text-[#7A7267] focus:border-[#4D7C0F] focus:outline-none transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7A7267] hover:text-[#1C1A17] rounded"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Live Pantry Summary Pill */}
              <button
                type="button"
                onClick={summary.useSoon > 0 ? onJumpToUseSoon : () => onTabChange('pantry')}
                title="View live pantry stock"
                className="hidden sm:inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[13px] text-[#1C1A17] transition-colors"
              >
                <span className="w-2 h-2 rounded-full bg-[#4D7C0F]" />
                <span className="font-mono-data font-medium">{summary.plenty} Plenty</span>
                <span className="text-[#D0C6B4]">·</span>
                <span
                  className={`font-mono-data font-medium ${
                    summary.useSoon > 0 ? 'text-[#C2410C]' : 'text-[#575148]'
                  }`}
                >
                  {summary.useSoon} Use Soon
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Kitchen settings"
                title="Settings & Custom Shop Names"
                className="w-9 h-9 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center transition-colors"
              >
                <Settings className="w-4 h-4" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                onClick={onToggleCopilot}
                aria-pressed={copilotOpen}
                className={`hidden md:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-[13px] font-medium transition-colors ${
                  copilotOpen
                    ? 'bg-[#4D7C0F] border-[#4D7C0F] text-[#FAF7F2]'
                    : 'bg-[#FFFFFF] border-[#E4DDD0] hover:border-[#4D7C0F] text-[#1C1A17]'
                }`}
              >
                <Bot className="w-4 h-4" strokeWidth={1.75} />
                <span>AI Co-pilot</span>
              </button>
            </div>
          </header>

          {/* Workspace Container */}
          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 max-w-[1320px] w-full mx-auto">
            {children}
          </main>
        </div>

        {/* Right Co-pilot Panel */}
        {rightPanel}
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#F2ECE1] border-t border-[#E4DDD0] grid grid-cols-6 px-1 py-1"
      >
        <button
          type="button"
          onClick={() => onTabChange('cook-now')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium ${
            activeTab === 'cook-now'
              ? 'text-[#4D7C0F] bg-[#FFFFFF] border border-[#E4DDD0]'
              : 'text-[#575148]'
          }`}
        >
          <Flame className="w-4 h-4" strokeWidth={1.75} />
          <span>Cook</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('pantry')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium ${
            activeTab === 'pantry'
              ? 'text-[#4D7C0F] bg-[#FFFFFF] border border-[#E4DDD0]'
              : 'text-[#575148]'
          }`}
        >
          <Package className="w-4 h-4" strokeWidth={1.75} />
          <span>Pantry</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('meal-plan')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium ${
            activeTab === 'meal-plan'
              ? 'text-[#4D7C0F] bg-[#FFFFFF] border border-[#E4DDD0]'
              : 'text-[#575148]'
          }`}
        >
          <CalendarDays className="w-4 h-4" strokeWidth={1.75} />
          <span>Plan</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('shop-list')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium ${
            activeTab === 'shop-list'
              ? 'text-[#4D7C0F] bg-[#FFFFFF] border border-[#E4DDD0]'
              : 'text-[#575148]'
          }`}
        >
          <ShoppingBasket className="w-4 h-4" strokeWidth={1.75} />
          <span>Shop</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('meal-prep')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium ${
            activeTab === 'meal-prep'
              ? 'text-[#4D7C0F] bg-[#FFFFFF] border border-[#E4DDD0]'
              : 'text-[#575148]'
          }`}
        >
          <Timer className="w-4 h-4" strokeWidth={1.75} />
          <span>Prep</span>
        </button>

        <button
          type="button"
          onClick={onToggleCopilot}
          aria-pressed={copilotOpen}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium ${
            copilotOpen
              ? 'text-[#4D7C0F] bg-[#FFFFFF] border border-[#E4DDD0]'
              : 'text-[#575148]'
          }`}
        >
          <Bot className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
          <span>Co-pilot</span>
        </button>
      </nav>
    </div>
  );
}
