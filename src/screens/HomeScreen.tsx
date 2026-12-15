import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Plus,
  Wallet,
  X,
} from 'lucide-react';
import { CashFlowChart, CategoryDonutChart } from '../components/Charts';
import { CategoryIcon } from '../components/CategoryIcon';
import { useAppStore } from '../stores/useAppStore';
import type { Budget, Category, CurrencyCode, Transaction } from '../types/finance';
import {
  computeBudgetAlerts,
  computeCategoryBreakdown,
  computeFinancialSummary,
  computeMonthlyFlowSeries,
} from '../utils/calculations';
import { formatCurrency, formatShortDate, toMonthKey } from '../utils/format';

export function HomeScreen({
  transactions,
  categories,
  budgets,
  currency,
  budgetAlertsEnabled,
}: {
  transactions: Transaction[];
  categories: Category[];
  budgets: Budget[];
  currency: CurrencyCode;
  budgetAlertsEnabled: boolean;
}) {
  const openAddTransaction = useAppStore((s) => s.openAddTransaction);
  const openEditTransaction = useAppStore((s) => s.openEditTransaction);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const dismissedAlertIds = useAppStore((s) => s.dismissedAlertIds);
  const dismissAlert = useAppStore((s) => s.dismissAlert);

  const summary = computeFinancialSummary(transactions);
  const monthlySeries = computeMonthlyFlowSeries(transactions, 6);
  const currentMonthKey = toMonthKey();
  const currentMonthExpenses = transactions.filter(
    (t) => t.type === 'expense' && toMonthKey(new Date(t.occurredAt)) === currentMonthKey
  );
  const expenseBreakdown = computeCategoryBreakdown(currentMonthExpenses, categories, 'expense');
  const alerts = computeBudgetAlerts(budgets, transactions, categories, budgetAlertsEnabled).filter(
    (a) => !dismissedAlertIds.includes(a.id)
  );

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const recentTransactions = transactions.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Budget Limit Notification Banners */}
      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.slice(0, 2).map((alert) => (
            <div
              key={alert.id}
              className={`flex items-center justify-between gap-4 px-4 py-3 rounded-2xl border ${
                alert.severity === 'exceeded'
                  ? 'bg-rose-50 border-rose-200 text-rose-900 dark:bg-rose-950/40 dark:border-rose-900/70 dark:text-rose-200'
                  : 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-900/70 dark:text-amber-200'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <div className="text-sm min-w-0">
                  <span className="font-semibold">
                    {alert.severity === 'exceeded' ? 'Budget Exceeded' : 'Budget Warning'}:
                  </span>{' '}
                  <span>{alert.budgetName}</span>{' '}
                  <span className="font-mono tabular-nums text-xs opacity-85">
                    ({formatCurrency(alert.spent, currency)} of {formatCurrency(alert.limit, currency)} ·{' '}
                    {alert.percentage.toFixed(0)}%)
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('budgets')}
                  className="text-xs font-semibold underline underline-offset-2 whitespace-nowrap"
                >
                  Review
                </button>
                <button
                  type="button"
                  onClick={() => dismissAlert(alert.id)}
                  aria-label="Dismiss alert"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Primary Hero Balance Card + 3 Metric Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-3xl bg-[#0B162C] text-white p-6 sm:p-7 flex flex-col justify-between shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-emerald-300/90 tracking-wide">
                Available Net Balance
              </p>
              <p className="mt-2 text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight">
                {formatCurrency(summary.totalBalance, currency)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center text-emerald-300 shrink-0">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </div>
          </div>

          <div className="mt-8 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-300">Monthly Savings Rate</p>
              <p className="mt-0.5 text-lg font-semibold font-mono tabular-nums text-emerald-300">
                {summary.savingsRatePct.toFixed(1)}%
              </p>
            </div>
            <button
              type="button"
              onClick={openAddTransaction}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#061224] font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Log Transaction
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Monthly Income
              </span>
              <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <ArrowDownLeft className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-4">
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatCurrency(summary.monthlyIncome, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Current month inflow
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Monthly Expenses
              </span>
              <span className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0B162C] dark:text-sky-300 flex items-center justify-center">
                <ArrowUpRight className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-4">
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatCurrency(summary.monthlyExpenses, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Current month outflow
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Net Savings
              </span>
              <span className="text-xs font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                {summary.monthlyNetSavings >= 0 ? 'Surplus' : 'Deficit'}
              </span>
            </div>
            <div className="mt-4">
              <p
                className={`text-2xl font-bold font-mono tabular-nums ${
                  summary.monthlyNetSavings >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {summary.monthlyNetSavings >= 0 ? '+' : ''}
                {formatCurrency(summary.monthlyNetSavings, currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Income minus expenses
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                6-Month Cash Flow
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Monthly income vs. expenses from your ledger
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('statistics')}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Details <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <CashFlowChart data={monthlySeries} currency={currency} />
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                This Month’s Spending
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Category share breakdown
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('budgets')}
              className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Budgets <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <CategoryDonutChart items={expenseBreakdown} currency={currency} />
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent Activity
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tap any entry to inspect or edit
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap"
          >
            View All ({transactions.length})
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              No transactions logged yet.
            </p>
            <button
              type="button"
              onClick={openAddTransaction}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
            >
              Log First Transaction
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {recentTransactions.map((tx) => {
              const cat = tx.categoryId ? catMap.get(tx.categoryId) : null;
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => openEditTransaction(tx)}
                  className="w-full px-5 sm:px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-left transition-colors min-h-[60px]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: cat?.color ?? '#475569' }}
                    >
                      <CategoryIcon name={cat?.icon ?? 'tag'} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {tx.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {cat?.name ?? 'Uncategorized'} · {formatShortDate(tx.occurredAt)}
                        {tx.syncState === 'pending' ? ' · Pending sync' : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-sm font-semibold font-mono tabular-nums shrink-0 ${
                      tx.type === 'income'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : '-'}
                    {formatCurrency(tx.amount, tx.currency)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
