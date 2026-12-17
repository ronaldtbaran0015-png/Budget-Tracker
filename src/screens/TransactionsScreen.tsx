import {
  ArrowUpDown,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CategoryIcon } from '../components/CategoryIcon';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  exportFinancialPdfReport,
  exportTransactionsCsv,
  formatMonthLabel,
  getAvailableMonths,
} from '../services/reportExport';
import { useAppStore } from '../stores/useAppStore';
import type { Category, CurrencyCode, Transaction } from '../types/finance';
import { formatCurrency, formatDateTime, toMonthKey } from '../utils/format';

type SortKey = 'newest' | 'oldest' | 'highest' | 'lowest';
type TypeFilter = 'all' | 'income' | 'expense';
type RangeFilter = 'all' | 'month' | '30d' | '90d' | `month:${string}`;

const LONG_PRESS_MS = 450;
const MOVE_CANCEL_PX = 8;

export function TransactionsScreen({
  transactions,
  categories,
  currency,
  userName,
  onDelete,
  onDeleteMany,
  isDeleting,
}: {
  transactions: Transaction[];
  categories: Category[];
  currency: CurrencyCode;
  userName: string;
  onDelete: (tx: Transaction) => Promise<void>;
  onDeleteMany?: (txs: Transaction[]) => Promise<void>;
  isDeleting: boolean;
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [txToDelete, setTxToDelete] = useState<Transaction | null>(null);
  const [confirmBulkDeleteOpen, setConfirmBulkDeleteOpen] = useState(false);

  const longPressTimerRef = useRef<number | null>(null);
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickIdRef = useRef<string | null>(null);

  const openAddTransaction = useAppStore((s) => s.openAddTransaction);
  const openEditTransaction = useAppStore((s) => s.openEditTransaction);
  const pushToast = useAppStore((s) => s.pushToast);

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const availableMonths = useMemo(() => getAvailableMonths(transactions), [transactions]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const now = Date.now();
    const currentMonth = toMonthKey();

    const list = transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;

      if (rangeFilter === 'month') {
        if (toMonthKey(new Date(tx.occurredAt)) !== currentMonth) return false;
      } else if (rangeFilter.startsWith('month:')) {
        const targetMonth = rangeFilter.slice('month:'.length);
        if (toMonthKey(new Date(tx.occurredAt)) !== targetMonth) return false;
      } else if (rangeFilter === '30d') {
        if (now - new Date(tx.occurredAt).getTime() > 30 * 86_400_000) return false;
      } else if (rangeFilter === '90d') {
        if (now - new Date(tx.occurredAt).getTime() > 90 * 86_400_000) return false;
      }

      if (query) {
        const catName = tx.categoryId ? catMap.get(tx.categoryId)?.name.toLowerCase() ?? '' : '';
        const matches =
          tx.title.toLowerCase().includes(query) ||
          tx.notes.toLowerCase().includes(query) ||
          catName.includes(query);
        if (!matches) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'newest') return new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime();
      if (sortBy === 'oldest') return new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime();
      if (sortBy === 'highest') return b.amount - a.amount;
      return a.amount - b.amount;
    });
  }, [transactions, typeFilter, categoryFilter, rangeFilter, search, sortBy, catMap]);

  const filteredTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  // Drop stale selected IDs if underlying list changes
  useEffect(() => {
    const validIds = new Set(transactions.map((t) => t.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [transactions]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pressOriginRef.current = null;
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((tx) => selectedIds.has(tx.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((tx) => tx.id)));
    }
  };

  const selectedTransactions = useMemo(
    () => transactions.filter((tx) => selectedIds.has(tx.id)),
    [transactions, selectedIds]
  );

  const handleConfirmBulkDelete = async () => {
    if (selectedTransactions.length === 0) return;
    const count = selectedTransactions.length;
    if (onDeleteMany) {
      await onDeleteMany(selectedTransactions);
    } else {
      for (const tx of selectedTransactions) {
        await onDelete(tx);
      }
    }
    pushToast('info', `Deleted ${count} transaction${count === 1 ? '' : 's'}.`);
    setConfirmBulkDeleteOpen(false);
    exitSelectionMode();
  };

  return (
    <div className="space-y-5">
      {/* Header & Exports */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Transactions
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Long-press any card to multi-select and delete entries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              const periodSlug = rangeFilter.startsWith('month:')
                ? rangeFilter.slice('month:'.length)
                : rangeFilter === 'month'
                ? toMonthKey()
                : rangeFilter === 'all'
                ? 'full-ledger'
                : rangeFilter;
              exportTransactionsCsv({ transactions: filtered, categories, periodSlug });
              pushToast('success', `Exported ${filtered.length} transactions to CSV.`);
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1A30] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              const periodLabel = rangeFilter.startsWith('month:')
                ? formatMonthLabel(rangeFilter.slice('month:'.length))
                : rangeFilter === 'month'
                ? formatMonthLabel(toMonthKey())
                : rangeFilter === 'all'
                ? 'Full Ledger'
                : rangeFilter.toUpperCase();
              const periodSlug = rangeFilter.startsWith('month:')
                ? rangeFilter.slice('month:'.length)
                : rangeFilter === 'month'
                ? toMonthKey()
                : rangeFilter === 'all'
                ? 'full-ledger'
                : rangeFilter;
              exportFinancialPdfReport({
                transactions: filtered,
                categories,
                currency,
                periodLabel,
                periodSlug,
                userName,
              });
              pushToast('success', 'PDF financial statement downloaded.');
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1A30] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#0B162C] dark:text-sky-400" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={openAddTransaction}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Entry
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, notes, or category..."
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={rangeFilter}
              onChange={(e) => setRangeFilter(e.target.value as RangeFilter)}
              aria-label="Filter by date range"
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Dates (Full Ledger)</option>
              <option value="month">This Month</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <optgroup label="Monthly Statements">
                {availableMonths.map((mk) => (
                  <option key={mk} value={`month:${mk}`}>
                    {formatMonthLabel(mk)}
                  </option>
                ))}
              </optgroup>
            </select>

            <div className="col-span-2 sm:col-span-1 relative">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Sort transactions"
                className="w-full min-h-[44px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="highest">Highest Amount</option>
                <option value="lowest">Lowest Amount</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
            {(['all', 'expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium capitalize transition-colors ${
                  typeFilter === t
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-slate-600 dark:text-slate-300">
            <span>
              {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
              In: +{formatCurrency(filteredTotals.income, currency)}
            </span>
            <span className="font-medium">
              Out: -{formatCurrency(filteredTotals.expense, currency)}
            </span>
            {filtered.length > 0 && !selectionMode && (
              <button
                type="button"
                onClick={() => setSelectionMode(true)}
                className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline ml-1"
              >
                Select
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Select Action Bar (visible while selectionMode is active) */}
      {selectionMode && (
        <div className="sticky top-16 z-20 rounded-2xl bg-[#0B162C] text-white px-4 py-3 shadow-lg border border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={exitSelectionMode}
              aria-label="Cancel selection"
              className="min-w-[36px] min-h-[36px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
            <span className="text-xs sm:text-sm font-semibold tabular-nums">
              {selectedIds.size} selected
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSelectAllFiltered}
              className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium transition-colors whitespace-nowrap"
            >
              {allFilteredSelected ? 'Clear all' : 'Select all'}
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0 || isDeleting}
              onClick={() => setConfirmBulkDeleteOpen(true)}
              className="min-h-[36px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete ({selectedIds.size})
            </button>
          </div>
        </div>
      )}

      {/* Ledger List */}
      <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No matching transactions found.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Try adjusting your search query or filters, or log a new entry.
            </p>
            <button
              type="button"
              onClick={openAddTransaction}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
            >
              Add Transaction
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((tx) => {
              const cat = tx.categoryId ? catMap.get(tx.categoryId) : null;
              const isSelected = selectedIds.has(tx.id);

              return (
                <div
                  key={tx.id}
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === 'mouse') return;
                    clearLongPress();
                    pressOriginRef.current = { x: e.clientX, y: e.clientY };
                    longPressTimerRef.current = window.setTimeout(() => {
                      suppressClickIdRef.current = tx.id;
                      setSelectionMode(true);
                      setSelectedIds((prev) => {
                        const next = new Set(prev);
                        next.add(tx.id);
                        return next;
                      });
                      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                        try {
                          navigator.vibrate(15);
                        } catch {
                          // Ignore vibration restrictions
                        }
                      }
                      clearLongPress();
                    }, LONG_PRESS_MS);
                  }}
                  onPointerMove={(e) => {
                    const origin = pressOriginRef.current;
                    if (!origin) return;
                    if (
                      Math.abs(e.clientX - origin.x) > MOVE_CANCEL_PX ||
                      Math.abs(e.clientY - origin.y) > MOVE_CANCEL_PX
                    ) {
                      clearLongPress();
                    }
                  }}
                  onPointerUp={clearLongPress}
                  onPointerCancel={clearLongPress}
                  onContextMenu={(e) => {
                    if (
                      selectionMode ||
                      longPressTimerRef.current !== null ||
                      suppressClickIdRef.current === tx.id
                    ) {
                      e.preventDefault();
                    }
                  }}
                  onClick={() => {
                    if (suppressClickIdRef.current === tx.id) {
                      suppressClickIdRef.current = null;
                      return;
                    }
                    if (selectionMode) {
                      toggleSelectId(tx.id);
                    }
                  }}
                  role={selectionMode ? 'checkbox' : undefined}
                  aria-checked={selectionMode ? isSelected : undefined}
                  className={`select-none px-4 sm:px-6 py-3.5 flex items-start sm:items-center justify-between gap-3 transition-colors ${
                    selectionMode ? 'cursor-pointer' : ''
                  } ${
                    isSelected && selectionMode
                      ? 'bg-emerald-50/75 dark:bg-emerald-950/35'
                      : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    {selectionMode && (
                      <span
                        aria-hidden="true"
                        className={`mt-2 sm:mt-0 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                    )}

                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 mt-0.5 sm:mt-0"
                      style={{ backgroundColor: cat?.color ?? '#475569' }}
                    >
                      <CategoryIcon name={cat?.icon ?? 'tag'} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-1 sm:truncate">
                          {tx.title}
                        </p>
                        {tx.syncState === 'pending' && (
                          <span
                            title="Pending offline sync"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0"
                          >
                            <Clock className="w-3 h-3" />
                            Queued
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug mt-0.5 break-words sm:truncate">
                        {cat?.name ?? 'Uncategorized'} · {formatDateTime(tx.occurredAt)}
                        {tx.notes ? ` · ${tx.notes}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-2.5 shrink-0">
                    <span
                      className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                        tx.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatCurrency(tx.amount, tx.currency)}
                    </span>

                    {!selectionMode && (
                      <div className="flex items-center gap-0.5 sm:gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditTransaction(tx);
                          }}
                          aria-label={`Edit ${tx.title}`}
                          className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTxToDelete(tx);
                          }}
                          aria-label={`Delete ${tx.title}`}
                          className="hidden md:flex min-w-[40px] min-h-[40px] items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(txToDelete)}
        title="Delete Transaction"
        description={`Remove "${txToDelete?.title ?? ''}" from your ledger? This action will sync across devices.`}
        confirmLabel="Delete"
        destructive
        isPending={isDeleting}
        onCancel={() => setTxToDelete(null)}
        onConfirm={async () => {
          if (!txToDelete) return;
          await onDelete(txToDelete);
          pushToast('info', 'Transaction deleted.');
          setTxToDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmBulkDeleteOpen}
        title={`Delete ${selectedTransactions.length} Transaction${
          selectedTransactions.length === 1 ? '' : 's'
        }`}
        description={`Remove ${selectedTransactions.length} selected ${
          selectedTransactions.length === 1 ? 'entry' : 'entries'
        } from your ledger? This action will sync across devices.`}
        confirmLabel={`Delete (${selectedTransactions.length})`}
        destructive
        isPending={isDeleting}
        onCancel={() => setConfirmBulkDeleteOpen(false)}
        onConfirm={handleConfirmBulkDelete}
      />
    </div>
  );
}
