import {
  ArrowLeftRight,
  BarChart3,
  Home,
  Moon,
  PieChart,
  Plus,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useAppStore } from '../stores/useAppStore';
import type { AppTab } from '../types/finance';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'statistics', label: 'Statistics', icon: BarChart3 },
  { id: 'budgets', label: 'Budgets', icon: PieChart },
  { id: 'profile', label: 'Profile', icon: User },
];

export function AppShell({
  children,
  isOnline,
  pendingSyncCount,
  isDark,
  onToggleTheme,
}: {
  children: ReactNode;
  isOnline: boolean;
  pendingSyncCount: number;
  isDark: boolean;
  onToggleTheme: () => void;
}) {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const openAddTransaction = useAppStore((s) => s.openAddTransaction);

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#060D1A] text-slate-900 dark:text-slate-100">
      {/* Desktop Deep Navy Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#0B162C] text-slate-200 border-r border-slate-800/80 z-30">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-white/10">
          <div className="w-8 h-8 rounded-xl bg-emerald-500 text-[#061224] font-bold flex items-center justify-center text-sm">
            PW
          </div>
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            PennyWise
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1.5" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          {(!isOnline || pendingSyncCount > 0) && (
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="w-full px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/25 text-amber-200 text-xs flex items-center gap-2 text-left hover:bg-amber-500/25 transition-colors"
            >
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>
                {!isOnline ? 'Offline mode' : `${pendingSyncCount} pending sync — Tap to sync`}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={openAddTransaction}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#061224] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Transaction
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 px-4 sm:px-8 bg-white/90 dark:bg-[#0B162C]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 md:hidden">
            <div className="w-7 h-7 rounded-lg bg-[#0B162C] dark:bg-emerald-500 text-emerald-400 dark:text-[#061224] font-bold text-xs flex items-center justify-center">
              PW
            </div>
            <span className="text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">
              PennyWise
            </span>
          </div>

          <div className="hidden md:flex items-center gap-3 text-sm font-medium text-slate-600 dark:text-slate-300 capitalize">
            {activeTab}
          </div>

          <div className="flex items-center gap-2.5">
            {!isOnline && (
              <span className="text-xs font-medium text-amber-600 dark:text-amber-400 inline-flex items-center gap-1 whitespace-nowrap">
                <WifiOff className="w-3.5 h-3.5" />
                Offline
              </span>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={openAddTransaction}
              className="md:hidden min-h-[40px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (Home, Transactions, Statistics, Budgets, Profile) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#0B162C]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 h-16"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[10px] font-medium tracking-tight leading-none">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
