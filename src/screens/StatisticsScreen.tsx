import { Download, FileSpreadsheet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CashFlowChart, CategoryDonutChart } from '../components/Charts';
import { exportFinancialPdfReport, exportTransactionsCsv } from '../services/reportExport';
import { useAppStore } from '../stores/useAppStore';
import type { Category, CurrencyCode, Transaction } from '../types/finance';
import {
  computeCategoryBreakdown,
  computeFinancialSummary,
  computeMonthlyFlowSeries,
} from '../utils/calculations';
import { formatCurrency } from '../utils/format';

type PeriodWindow = '30d' | '90d' | '6m' | '1y' | 'all';

export function StatisticsScreen({
  transactions,
  categories,
  currency,
  userName,
}: {
  transactions: Transaction[];
  categories: Category[];
  currency: CurrencyCode;
  userName: string;
}) {
  const [period, setPeriod] = useState<PeriodWindow>('6m');
  const [breakdownType, setBreakdownType] = useState<'expense' | 'income'>('expense');
  const pushToast = useAppStore((s) => s.pushToast);

  const scopedTransactions = useMemo(() => {
    if (period === 'all') return transactions;
    const daysMap: Record<Exclude<PeriodWindow, 'all'>, number> = {
      '30d': 30,
      '90d': 90,
      '6m': 183,
      '1y': 365,
    };
    const cutoff = Date.now() - daysMap[period] * 86_400_000;
    return transactions.filter((t) => new Date(t.occurredAt).getTime() >= cutoff);
  }, [transactions, period]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    let maxExpense = 0;
    let expenseCount = 0;
    for (const tx of scopedTransactions) {
      if (tx.type === 'income') {
        income += tx.amount;
      } else {
        expense += tx.amount;
        expenseCount += 1;
        if (tx.amount > maxExpense) maxExpense = tx.amount;
      }
    }
    const net = income - expense;
    const rate = income > 0 ? (net / income) * 100 : 0;
    const avgExpense = expenseCount > 0 ? expense / expenseCount : 0;
    return { income, expense, net, rate, avgExpense, maxExpense };
  }, [scopedTransactions]);

  const seriesMonths = period === '1y' ? 12 : period === '30d' ? 3 : 6;
  const flowSeries = useMemo(
    () => computeMonthlyFlowSeries(transactions, seriesMonths),
    [transactions, seriesMonths]
  );

  const breakdown = useMemo(
    () => computeCategoryBreakdown(scopedTransactions, categories, breakdownType),
    [scopedTransactions, categories, breakdownType]
  );

  const allTimeSummary = computeFinancialSummary(transactions);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Financial Statistics
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Cash flow velocity, category allocation, and real savings analytics
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900">
            {(['30d', '90d', '6m', '1y', 'all'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold uppercase transition-colors ${
                  period === p
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              exportTransactionsCsv({ transactions: scopedTransactions, categories });
              pushToast('success', 'Filtered statistics CSV exported.');
            }}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0D1A30] text-xs font-medium inline-flex items-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => {
              exportFinancialPdfReport({
                transactions: scopedTransactions,
                categories,
                currency,
                periodLabel: period.toUpperCase(),
                userName,
              });
              pushToast('success', 'PDF report generated.');
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#0B162C] dark:bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            PDF Report
          </button>
        </div>
      </div>

      {/* Period Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Period Income</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(totals.income, currency)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Period Expenses</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(totals.expense, currency)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg. Expense</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(totals.avgExpense, currency)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Period Savings Rate</p>
          <p className="mt-1.5 text-xl font-bold font-mono tabular-nums text-[#0B162C] dark:text-emerald-300">
            {totals.rate.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Income vs. Expense Trajectory
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All-time net balance: {formatCurrency(allTimeSummary.totalBalance, currency)}
              </p>
            </div>
          </div>
          <CashFlowChart data={flowSeries} currency={currency} />
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Category Distribution
            </h2>
            <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900">
              {(['expense', 'income'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setBreakdownType(t)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize ${
                    breakdownType === t
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <CategoryDonutChart items={breakdown} currency={currency} />
        </div>
      </div>

      {/* Category Ledger Table */}
      <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Category Breakdown Table ({breakdownType})
          </h2>
        </div>

        {breakdown.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            No {breakdownType} transactions in this period.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-6 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium text-right">Entries</th>
                  <th className="py-3 px-4 font-medium text-right">Share</th>
                  <th className="py-3 px-6 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {breakdown.map((row) => (
                  <tr key={row.categoryId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-3 px-6 font-medium text-slate-900 dark:text-slate-100">
                      <span className="inline-flex items-center gap-2.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        {row.name}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {row.count}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {row.sharePct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(row.total, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
