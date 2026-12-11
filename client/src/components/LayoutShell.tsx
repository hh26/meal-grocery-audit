import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AmbientKitchenLayer } from './AmbientKitchenLayer';
import {
  CalendarDays,
  CheckSquare,
  ChefHat,
  Flame,
  HardDrive,
  Home,
  Loader2,
  LogOut,
  Package,
  Search,
  Settings,
  ShoppingBasket,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { DEFAULT_ENABLED_FEATURES, type EnabledFeatures } from '../lib/features';
import type { PantrySummary } from '../types/api';

export type ActiveTab =
  | 'home'
  | 'cook-now'
  | 'pantry'
  | 'meal-plan'
  | 'shop-list'
  | 'tasks';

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
  syncingWorkspace?: boolean;
  offlineQueueCount?: number;
  onFlushOfflineQueue?: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  onOpenSettings: () => void;
  onOpenHousehold: () => void;
  householdName?: string;
  userEmail?: string | null;
  onSignOut?: () => void;
  ambientEnabled?: boolean;
  enabledFeatures?: EnabledFeatures;
  isGuestMode?: boolean;
  onOpenAuthFromGuest?: () => void;
  rightPanel?: ReactNode;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  key: ActiveTab;
  label: string;
  shortLabel: string;
  icon: typeof Flame;
}> = [
  { key: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
  { key: 'cook-now', label: 'Cook Now', shortLabel: 'Cook', icon: Flame },
  { key: 'pantry', label: 'Pantry', shortLabel: 'Pantry', icon: Package },
  { key: 'meal-plan', label: 'Meal Plan', shortLabel: 'Plan', icon: CalendarDays },
  { key: 'shop-list', label: 'Shop List', shortLabel: 'Shop', icon: ShoppingBasket },
  { key: 'tasks', label: 'Tasks', shortLabel: 'Tasks', icon: CheckSquare },
];

export function LayoutShell({
  activeTab,
  onTabChange,
  summary: _summary,
  shopRemainingCount,
  prepRemainingCount,
  searchQuery,
  onSearchChange,
  onJumpToUseSoon: _onJumpToUseSoon,
  apiConnected,
  syncingWorkspace = false,
  offlineQueueCount = 0,
  onFlushOfflineQueue,
  copilotOpen: _copilotOpen,
  onToggleCopilot: _onToggleCopilot,
  onOpenSettings,
  onOpenHousehold,
  householdName,
  userEmail,
  onSignOut,
  ambientEnabled = true,
  enabledFeatures = DEFAULT_ENABLED_FEATURES,
  isGuestMode = false,
  onOpenAuthFromGuest,
  rightPanel,
  children,
}: LayoutShellProps) {
  const visibleNavItems = useMemo(
    () =>
      NAV_ITEMS.filter(
        (item) => item.key === 'home' || enabledFeatures[item.key],
      ),
    [enabledFeatures],
  );
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
    }
    function handleOffline() {
      setIsOnline(false);
    }
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const tag = document.activeElement?.tagName;
      const isEditing =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;
      if (isEditing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < visibleNavItems.length && e.key >= '1' && e.key <= '6') {
        e.preventDefault();
        onTabChange(visibleNavItems[idx].key);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onTabChange, visibleNavItems]);

  function getBadgeCount(tab: ActiveTab): number | null {
    if (tab === 'shop-list' && shopRemainingCount > 0) return shopRemainingCount;
    if (tab === 'tasks' && prepRemainingCount > 0) return prepRemainingCount;
    return null;
  }

  return (
    <div className="min-h-[100dvh] bg-[#FAF7F2] text-[#1C1A17] flex flex-col relative">
      <AmbientKitchenLayer activeTab={activeTab} enabled={ambientEnabled} />
      {/* Single-Row Top Header Navigation */}
      <header className="sticky top-0 z-30 min-h-14 pt-[env(safe-area-inset-top,0px)] bg-[#FFFFFF]/95 backdrop-blur-md border-b border-[#E4DDD0] px-3 sm:px-5 lg:px-8 flex items-center justify-between gap-2 lg:gap-3">
        <div className="flex items-center gap-3.5 md:gap-4 lg:gap-5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onTabChange('home')}
            className="flex items-center gap-2 shrink-0 text-left"
          >
            <span className="w-7 h-7 rounded-lg bg-[#4D7C0F] text-[#FAF7F2] flex items-center justify-center">
              <ChefHat className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <span className="font-display font-semibold text-[15px] tracking-[-0.02em] text-[#1C1A17] hidden sm:inline md:hidden lg:inline">
              OneStopMealPrep
            </span>
          </button>

          <span className="hidden md:block h-5 w-px bg-[#E4DDD0] shrink-0" aria-hidden="true" />

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-0.5 lg:gap-1 min-w-0 overflow-x-auto"
          >
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.key;
              const badge = getBadgeCount(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onTabChange(item.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`h-8 px-2 lg:px-3 rounded-lg inline-flex items-center gap-1 lg:gap-1.5 text-[13px] transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#ECFCCB] text-[#365314] font-semibold'
                      : 'text-[#575148] hover:text-[#1C1A17] hover:bg-[#FAF7F2]'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 ${isActive ? 'text-[#4D7C0F]' : 'text-[#6B6358]'}`}
                    strokeWidth={1.75}
                  />
                  <span className="hidden lg:inline">{item.label}</span>
                  <span className="lg:hidden">{item.shortLabel}</span>
                  {badge !== null && (
                    <span className="font-mono-data text-[11px] px-1.5 py-0.2 rounded-full bg-[#FFFFFF] border border-[#E4DDD0] text-[#575148]">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Controls: Syncing, Offline Sync (if needed), Household, Settings */}
        <div className="flex items-center gap-2 shrink-0 justify-end">
          {syncingWorkspace && (
            <span
              role="status"
              aria-label="Syncing house data"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#ECFCCB] border border-[#BEF264] text-[12px] font-medium text-[#365314]"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4D7C0F]" strokeWidth={2} />
              <span className="hidden sm:inline">Syncing…</span>
            </span>
          )}
          {offlineQueueCount > 0 && (
            <button
              type="button"
              onClick={onFlushOfflineQueue}
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg bg-[#FEF3C7] border border-[#F5D07A] text-[12px] font-medium text-[#92400E]"
            >
              <span>Sync ({offlineQueueCount})</span>
            </button>
          )}

          {isGuestMode ? (
            <button
              type="button"
              onClick={onOpenAuthFromGuest}
              title="Local Mode — data is saved on this device only. Click to Sign Up & Sync to Cloud."
              className="h-9 px-2.5 rounded-lg bg-[#FEF3C7] border border-[#F5D07A] hover:border-[#B45309] text-[#92400E] inline-flex items-center gap-1.5 transition-colors"
            >
              <HardDrive className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} />
              <span className="text-[12px] font-medium">Local Mode</span>
              <span className="hidden lg:inline text-[11px] opacity-80">· Sign up</span>
            </button>
          ) : (
          <button
            type="button"
            onClick={onOpenHousehold}
            aria-label="Household & Sharing"
            title={householdName ? `Household: ${householdName}` : 'Household & Sharing'}
            className="h-9 px-2.5 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] inline-flex items-center gap-1.5 transition-colors"
          >
            <Users className="w-4 h-4 text-[#4D7C0F]" strokeWidth={1.75} />
            <span className="hidden lg:inline text-[12.5px] font-medium max-w-[110px] truncate">
              {householdName || 'Household'}
            </span>
          </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Kitchen settings"
            title={
              apiConnected === false
                ? 'Settings (Kitchen API offline)'
                : 'Settings & Custom Shop Names'
            }
            className="relative w-9 h-9 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#D0C6B4] text-[#575148] hover:text-[#1C1A17] flex items-center justify-center transition-colors"
          >
            <Settings className="w-4 h-4" strokeWidth={1.75} />
            {apiConnected === false && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#B91C1C]" />
            )}
          </button>

          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title={userEmail ? `Signed in as ${userEmail} — Sign out` : 'Sign out'}
              className="w-9 h-9 rounded-lg bg-[#FFFFFF] border border-[#E4DDD0] hover:border-[#FCA5A5] text-[#575148] hover:text-[#991B1B] flex items-center justify-center transition-colors"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </header>

      {/* Calm Centered Workspace */}
      <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:pb-12">
        {(!isOnline || apiConnected === false) && (
          <div
            role="status"
            className="mb-4 px-4 py-2.5 rounded-xl bg-[#FEF3C7] border border-[#F5D07A] text-[#92400E] text-[12.5px] font-medium flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" strokeWidth={1.75} />
              <span>
                {!isOnline
                  ? 'You are offline — viewing saved kitchen data. Pantry & Shop List changes will sync when reconnected.'
                  : 'Kitchen API is temporarily unreachable — showing saved data.'}
              </span>
            </div>
            {offlineQueueCount > 0 && onFlushOfflineQueue && isOnline && (
              <button
                type="button"
                onClick={onFlushOfflineQueue}
                className="h-7 px-2.5 rounded-lg bg-[#FFFFFF] border border-[#F5D07A] text-[12px] font-semibold text-[#92400E]"
              >
                Sync Now ({offlineQueueCount})
              </button>
            )}
          </div>
        )}
        {/* Prominent Page-Level Search Bar */}
        <div className="mb-5">
          <div className="relative max-w-md">
            <Search
              className="w-4 h-4 text-[#575148] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={
                activeTab === 'home'
                  ? 'Search today’s kitchen…'
                  : activeTab === 'cook-now'
                    ? 'Search dishes or ingredients…'
                    : activeTab === 'meal-plan'
                      ? 'Find dishes in your meal plan…'
                      : activeTab === 'shop-list'
                        ? 'Search shopping checklist…'
                        : activeTab === 'tasks'
                          ? 'Search tasks & meal prep…'
                          : 'Search pantry items…'
              }
              aria-label="Search current tab"
              className="w-full h-10 pl-10 pr-12 rounded-xl bg-[#FFFFFF] border border-[#D0C6B4] shadow-[0_1px_2px_rgba(28,26,23,0.04)] text-[14px] text-[#1C1A17] placeholder:text-[#6B6358] focus:border-[#4D7C0F] focus:outline-none transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B6358] hover:text-[#1C1A17] rounded"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            ) : (
              <kbd className="hidden sm:inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E4DDD0] font-mono-data text-[11px] text-[#6B6358] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                /
              </kbd>
            )}
          </div>
        </div>

        {children}
      </main>

      {/* Slide-over Co-pilot Drawer */}
      {rightPanel}

      {/* Mobile Bottom Tab Bar (Safe-area aware for curved screens & home bar) */}
      <nav
        aria-label="Mobile navigation"
        style={{
          gridTemplateColumns: `repeat(${visibleNavItems.length}, minmax(0, 1fr))`,
        }}
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-md border-t border-[#E4DDD0] shadow-[0_-4px_20px_rgba(28,26,23,0.06)] grid gap-1 px-3 pt-1.5 pb-[calc(env(safe-area-inset-bottom,0px)+0.5rem)] select-none"
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.key;
          const badge = getBadgeCount(item.key);
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onTabChange(item.key)}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] font-medium transition-all active:scale-95 ${
                isActive
                  ? 'text-[#365314] bg-[#ECFCCB] font-semibold'
                  : 'text-[#575148] hover:bg-[#FAF7F2]'
              }`}
            >
              <span className="relative">
                <Icon className="w-[18px] h-[18px]" strokeWidth={isActive ? 2 : 1.75} />
                {badge !== null && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#4D7C0F] text-[#FAF7F2] font-mono-data text-[9px] leading-[15px] text-center">
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </span>
              <span className="leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
