import type { Budget, BudgetAlert, Category, Transaction } from '../types/finance';
import { toMonthKey } from './format';

export interface FinancialSummary {
  totalBalance: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  monthlyNetSavings: number;
  savingsRatePct: number;
  allTimeIncome: number;
  allTimeExpenses: number;
}

export function computeFinancialSummary(transactions: Transaction[], monthKey = toMonthKey()): FinancialSummary {
  let allTimeIncome = 0;
  let allTimeExpenses = 0;
  let monthlyIncome = 0;
  let monthlyExpenses = 0;

  for (const tx of transactions) {
    if (tx.isDeleted) continue;
    const txMonth = toMonthKey(new Date(tx.occurredAt));
    if (tx.type === 'income') {
      allTimeIncome += tx.amount;
      if (txMonth === monthKey) monthlyIncome += tx.amount;
    } else {
      allTimeExpenses += tx.amount;
      if (txMonth === monthKey) monthlyExpenses += tx.amount;
    }
  }

  const totalBalance = allTimeIncome - allTimeExpenses;
  const monthlyNetSavings = monthlyIncome - monthlyExpenses;
  const savingsRatePct =
    monthlyIncome > 0 ? Math.max(-100, Math.min(100, (monthlyNetSavings / monthlyIncome) * 100)) : 0;

  return {
    totalBalance,
    monthlyIncome,
    monthlyExpenses,
    monthlyNetSavings,
    savingsRatePct,
    allTimeIncome,
    allTimeExpenses,
  };
}

export function computeBudgetSpending(
  budget: Budget,
  transactions: Transaction[],
  referenceDate = new Date()
): { spent: number; remaining: number; percentage: number } {
  const activeMonth = budget.monthKey === 'recurring' ? toMonthKey(referenceDate) : budget.monthKey;
  const now = referenceDate;

  let spent = 0;
  for (const tx of transactions) {
    if (tx.isDeleted || tx.type !== 'expense') continue;
    if (budget.categoryId && tx.categoryId !== budget.categoryId) continue;

    const txDate = new Date(tx.occurredAt);
    if (budget.period === 'monthly') {
      if (toMonthKey(txDate) !== activeMonth) continue;
    } else if (budget.period === 'weekly') {
      const diffDays = (now.getTime() - txDate.getTime()) / (1000 * 60 * 60 * 24);
      if (diffDays < 0 || diffDays > 7) continue;
    } else if (budget.period === 'yearly') {
      if (txDate.getFullYear() !== now.getFullYear()) continue;
    }

    spent += tx.amount;
  }

  const remaining = budget.limitAmount - spent;
  const percentage = budget.limitAmount > 0 ? (spent / budget.limitAmount) * 100 : 0;
  return { spent, remaining, percentage };
}

export function computeBudgetAlerts(
  budgets: Budget[],
  transactions: Transaction[],
  categories: Category[],
  alertsEnabled: boolean
): BudgetAlert[] {
  if (!alertsEnabled) return [];
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const alerts: BudgetAlert[] = [];

  for (const b of budgets) {
    if (!b.isActive) continue;
    const { spent, percentage } = computeBudgetSpending(b, transactions);
    if (percentage >= 100) {
      alerts.push({
        id: `${b.id}-exceeded`,
        budgetId: b.id,
        budgetName: b.name,
        categoryName: b.categoryId ? catMap.get(b.categoryId) ?? null : 'All Expenses',
        spent,
        limit: b.limitAmount,
        percentage,
        severity: 'exceeded',
      });
    } else if (percentage >= b.alertThresholdPct) {
      alerts.push({
        id: `${b.id}-warning`,
        budgetId: b.id,
        budgetName: b.name,
        categoryName: b.categoryId ? catMap.get(b.categoryId) ?? null : 'All Expenses',
        spent,
        limit: b.limitAmount,
        percentage,
        severity: 'warning',
      });
    }
  }

  return alerts.sort((a, b) => b.percentage - a.percentage);
}

export interface MonthlyFlowPoint {
  monthKey: string;
  label: string;
  income: number;
  expenses: number;
  net: number;
}

export function computeMonthlyFlowSeries(transactions: Transaction[], monthsCount = 6): MonthlyFlowPoint[] {
  const now = new Date();
  const points: MonthlyFlowPoint[] = [];

  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = toMonthKey(d);
    const label = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(d);
    points.push({ monthKey: key, label, income: 0, expenses: 0, net: 0 });
  }

  const map = new Map(points.map((p) => [p.monthKey, p]));
  for (const tx of transactions) {
    if (tx.isDeleted) continue;
    const key = toMonthKey(new Date(tx.occurredAt));
    const bucket = map.get(key);
    if (!bucket) continue;
    if (tx.type === 'income') bucket.income += tx.amount;
    else bucket.expenses += tx.amount;
  }

  for (const p of points) {
    p.net = p.income - p.expenses;
  }

  return points;
}

export interface CategoryBreakdownItem {
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  total: number;
  count: number;
  sharePct: number;
}

export function computeCategoryBreakdown(
  transactions: Transaction[],
  categories: Category[],
  type: 'expense' | 'income' = 'expense'
): CategoryBreakdownItem[] {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string, { total: number; count: number }>();

  let grandTotal = 0;
  for (const tx of transactions) {
    if (tx.isDeleted || tx.type !== type) continue;
    const key = tx.categoryId ?? 'uncategorized';
    const prev = totals.get(key) ?? { total: 0, count: 0 };
    prev.total += tx.amount;
    prev.count += 1;
    totals.set(key, prev);
    grandTotal += tx.amount;
  }

  const items: CategoryBreakdownItem[] = [];
  for (const [key, stat] of totals.entries()) {
    const cat = catMap.get(key);
    items.push({
      categoryId: key,
      name: cat?.name ?? 'Uncategorized',
      color: cat?.color ?? '#64748B',
      icon: cat?.icon ?? 'tag',
      total: stat.total,
      count: stat.count,
      sharePct: grandTotal > 0 ? (stat.total / grandTotal) * 100 : 0,
    });
  }

  return items.sort((a, b) => b.total - a.total);
}
