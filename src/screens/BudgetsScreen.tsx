import { AlertTriangle, Bell, BellOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { BudgetModal } from '../components/BudgetModal';
import { CategoryIcon } from '../components/CategoryIcon';
import { CategoryModal } from '../components/CategoryModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { BudgetFormValues, CategoryFormValues } from '../schemas/finance';
import { useAppStore } from '../stores/useAppStore';
import type { Budget, Category, CurrencyCode, Transaction } from '../types/finance';
import { computeBudgetAlerts, computeBudgetSpending } from '../utils/calculations';
import { formatCurrency } from '../utils/format';

export function BudgetsScreen({
  budgets,
  categories,
  transactions,
  currency,
  budgetAlertsEnabled,
  onSaveBudget,
  onDeleteBudget,
  onSaveCategory,
  onDeleteCategory,
  onToggleAlerts,
  isSavingBudget,
  isSavingCategory,
}: {
  budgets: Budget[];
  categories: Category[];
  transactions: Transaction[];
  currency: CurrencyCode;
  budgetAlertsEnabled: boolean;
  onSaveBudget: (values: BudgetFormValues, existingId?: string) => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
  onSaveCategory: (values: CategoryFormValues, existingId?: string) => Promise<void>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
  onToggleAlerts: (enabled: boolean) => Promise<void>;
  isSavingBudget: boolean;
  isSavingCategory: boolean;
}) {
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
  const [budgetToDelete, setBudgetToDelete] = useState<Budget | null>(null);

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);

  const pushToast = useAppStore((s) => s.pushToast);

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const alerts = computeBudgetAlerts(budgets, transactions, categories, budgetAlertsEnabled);

  const now = new Date();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysLeft = Math.max(1, daysInMonth - now.getDate() + 1);

  const handleEnableBrowserAlerts = async () => {
    await onToggleAlerts(!budgetAlertsEnabled);
    if (!budgetAlertsEnabled && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
    pushToast('info', !budgetAlertsEnabled ? 'Budget notifications enabled.' : 'Budget notifications paused.');
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Budgets &amp; Categories
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Set monthly spending limits, configure alerts, and manage custom categories
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleEnableBrowserAlerts}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1A30] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 whitespace-nowrap"
          >
            {budgetAlertsEnabled ? (
              <>
                <Bell className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Alerts Active
              </>
            ) : (
              <>
                <BellOff className="w-4 h-4 text-slate-400" />
                Alerts Paused
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingBudget(null);
              setBudgetModalOpen(true);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            New Budget
          </button>
        </div>
      </div>

      {/* Active Alerts Summary */}
      {alerts.length > 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4" />
            Active Budget Threshold Notifications ({alerts.length})
          </div>
          <div className="space-y-1">
            {alerts.map((a) => (
              <p key={a.id} className="text-xs text-amber-800 dark:text-amber-300 tabular-nums">
                {a.budgetName}: {formatCurrency(a.spent, currency)} / {formatCurrency(a.limit, currency)} ({a.percentage.toFixed(0)}%) —{' '}
                {a.severity === 'exceeded' ? 'Over limit' : 'Threshold reached'}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Budgets Grid */}
      {budgets.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No active budgets configured.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create an overall monthly cap or category-specific spending target.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingBudget(null);
              setBudgetModalOpen(true);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
          >
            Create First Budget
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {budgets.map((budget) => {
            const cat = budget.categoryId ? catMap.get(budget.categoryId) : null;
            const { spent, remaining, percentage } = computeBudgetSpending(budget, transactions);
            const clampedPct = Math.min(100, Math.max(0, percentage));
            const isExceeded = percentage >= 100;
            const isWarning = !isExceeded && percentage >= budget.alertThresholdPct;

            const statusLabel = isExceeded
              ? 'Over Budget'
              : isWarning
              ? 'Approaching Limit'
              : 'On Track';

            return (
              <div
                key={budget.id}
                className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: cat?.color ?? '#0B162C' }}
                    >
                      <CategoryIcon name={cat?.icon ?? 'shield'} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {budget.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 capitalize truncate">
                        {cat ? cat.name : 'All Expenses'} · {budget.period}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBudget(budget);
                        setBudgetModalOpen(true);
                      }}
                      aria-label={`Edit ${budget.name}`}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setBudgetToDelete(budget)}
                      aria-label={`Delete ${budget.name}`}
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(spent, currency)}
                    </span>
                    <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      of {formatCurrency(budget.limitAmount, currency)}
                    </span>
                  </div>

                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isExceeded
                          ? 'bg-rose-600'
                          : isWarning
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${clampedPct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`font-medium ${
                        isExceeded
                          ? 'text-rose-600 dark:text-rose-400'
                          : isWarning
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {statusLabel} ({percentage.toFixed(0)}%)
                    </span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400">
                      {remaining >= 0
                        ? `${formatCurrency(remaining / daysLeft, currency)}/day left`
                        : `${formatCurrency(Math.abs(remaining), currency)} over`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Categories Manager */}
      <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Expense &amp; Income Categories
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Customize categories used across transactions and budgets
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingCategory(null);
              setCategoryModalOpen(true);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0B162C] dark:bg-slate-800 hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Category
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y divide-slate-100 dark:divide-slate-800 sm:divide-y-0">
          {categories.map((cat) => (
            <div
              key={cat.id}
              className="bg-white dark:bg-[#0D1A30] px-5 py-3.5 flex items-center justify-between gap-3 sm:border-b sm:border-r border-slate-100 dark:border-slate-800/80"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: cat.color }}
                >
                  <CategoryIcon name={cat.icon} className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {cat.name}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {cat.type} {cat.isDefault ? '· Default' : '· Custom'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCategory(cat);
                    setCategoryModalOpen(true);
                  }}
                  aria-label={`Edit ${cat.name}`}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-100"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryToDelete(cat)}
                  aria-label={`Delete ${cat.name}`}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <BudgetModal
        open={budgetModalOpen}
        editing={editingBudget}
        categories={categories}
        currency={currency}
        isSaving={isSavingBudget}
        onClose={() => setBudgetModalOpen(false)}
        onSave={onSaveBudget}
      />

      <CategoryModal
        open={categoryModalOpen}
        editing={editingCategory}
        isSaving={isSavingCategory}
        onClose={() => setCategoryModalOpen(false)}
        onSave={onSaveCategory}
      />

      <ConfirmDialog
        open={Boolean(budgetToDelete)}
        title="Delete Budget"
        description={`Remove "${budgetToDelete?.name ?? ''}"? Your historical transactions will not be deleted.`}
        confirmLabel="Delete Budget"
        destructive
        onCancel={() => setBudgetToDelete(null)}
        onConfirm={async () => {
          if (!budgetToDelete) return;
          await onDeleteBudget(budgetToDelete.id);
          pushToast('info', 'Budget removed.');
          setBudgetToDelete(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(categoryToDelete)}
        title="Delete Category"
        description={`Delete "${categoryToDelete?.name ?? ''}"? Existing transactions using it will remain in your ledger as uncategorized.`}
        confirmLabel="Delete Category"
        destructive
        onCancel={() => setCategoryToDelete(null)}
        onConfirm={async () => {
          if (!categoryToDelete) return;
          await onDeleteCategory(categoryToDelete.id);
          pushToast('info', 'Category deleted.');
          setCategoryToDelete(null);
        }}
      />
    </div>
  );
}
