import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { budgetFormSchema, type BudgetFormValues } from '../schemas/finance';
import type { Budget, Category, CurrencyCode } from '../types/finance';
import { toMonthKey } from '../utils/format';

export function BudgetModal({
  open,
  editing,
  categories,
  currency,
  isSaving,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: Budget | null;
  categories: Category[];
  currency: CurrencyCode;
  isSaving: boolean;
  onClose: () => void;
  onSave: (values: BudgetFormValues, existingId?: string) => Promise<void>;
}) {
  const expenseCategories = categories.filter((c) => c.type === 'expense');

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<BudgetFormValues>({
    resolver: zodResolver(budgetFormSchema) as any,
    defaultValues: {
      name: '',
      categoryId: null,
      limitAmount: 500,
      period: 'monthly',
      monthKey: toMonthKey(),
      alertThresholdPct: 80,
    },
  });

  const threshold = watch('alertThresholdPct');

  useEffect(() => {
    if (!open) return;
    if (editing) {
      reset({
        name: editing.name,
        categoryId: editing.categoryId,
        limitAmount: editing.limitAmount,
        period: editing.period,
        monthKey: editing.monthKey,
        alertThresholdPct: editing.alertThresholdPct,
      });
    } else {
      reset({
        name: '',
        categoryId: expenseCategories[0]?.id ?? null,
        limitAmount: 500,
        period: 'monthly',
        monthKey: toMonthKey(),
        alertThresholdPct: 80,
      });
    }
  }, [open, editing, reset]);

  if (!open) return null;

  const submitHandler = handleSubmit(async (values) => {
    await onSave(
      {
        ...values,
        categoryId: values.categoryId === '' ? null : values.categoryId,
      },
      editing?.id
    );
    onClose();
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="budget-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="budget-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {editing ? 'Edit Budget' : 'Create Budget'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submitHandler} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Budget Name
            </label>
            <input
              type="text"
              placeholder="e.g., Groceries Monthly Cap"
              {...register('name')}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Scope (Category or Overall)
            </label>
            <select
              {...register('categoryId')}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">All Expenses (Overall Cap)</option>
              {expenseCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Limit ({currency})
              </label>
              <input
                type="number"
                step="1"
                {...register('limitAmount')}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {errors.limitAmount && (
                <p className="mt-1 text-xs text-rose-600">{errors.limitAmount.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Period
              </label>
              <select
                {...register('period')}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Alert Threshold
              </label>
              <span className="text-xs font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                {threshold}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              {...register('alertThresholdPct')}
              className="w-full accent-emerald-600"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : 'Save Budget'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
