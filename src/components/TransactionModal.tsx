import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { transactionFormSchema, type TransactionFormValues } from '../schemas/finance';
import type { Category, CurrencyCode, Transaction } from '../types/finance';
import { toInputDateTime } from '../utils/format';
import { CategoryIcon } from './CategoryIcon';

export function TransactionModal({
  open,
  editing,
  categories,
  currency,
  isSaving,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: Transaction | null;
  categories: Category[];
  currency: CurrencyCode;
  isSaving: boolean;
  onClose: () => void;
  onSave: (values: TransactionFormValues, existing?: Transaction | null) => Promise<void>;
}) {
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionFormSchema) as any,
    defaultValues: {
      type: 'expense',
      amount: '' as unknown as number,
      title: '',
      categoryId: '',
      occurredAt: toInputDateTime(),
      notes: '',
    },
  });

  const selectedType = watch('type');
  const selectedCategoryId = watch('categoryId');

  const filteredCategories = categories.filter((c) => c.type === selectedType);
  const wasOpenRef = useRef(false);

  const buildEmptyValues = (): TransactionFormValues => ({
    type: 'expense',
    amount: '' as unknown as number,
    title: '',
    categoryId: categories.find((c) => c.type === 'expense')?.id ?? '',
    occurredAt: toInputDateTime(),
    notes: '',
  });

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        reset(buildEmptyValues());
      }
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    if (editing) {
      reset({
        type: editing.type,
        amount: editing.amount,
        title: editing.title,
        categoryId: editing.categoryId ?? '',
        occurredAt: toInputDateTime(editing.occurredAt),
        notes: editing.notes ?? '',
      });
    } else {
      reset(buildEmptyValues());
    }
  }, [open, editing, categories, reset]);

  useEffect(() => {
    if (!open) return;
    const stillValid = filteredCategories.some((c) => c.id === selectedCategoryId);
    if (!stillValid && filteredCategories[0]) {
      setValue('categoryId', filteredCategories[0].id);
    }
  }, [selectedType, filteredCategories, selectedCategoryId, setValue, open]);

  if (!open) return null;

  const submitHandler = handleSubmit(async (values) => {
    await onSave(values, editing);
    reset(buildEmptyValues());
    onClose();
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 id="tx-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {editing ? 'Edit Transaction' : 'New Transaction'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submitHandler} className="p-6 space-y-5">
          {/* Type Switch */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900/90">
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setValue('type', t)}
                className={`min-h-[44px] rounded-lg text-sm font-medium capitalize transition-colors ${
                  selectedType === t
                    ? t === 'income'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-[#0B162C] text-white dark:bg-slate-700 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Amount ({currency})
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                {...register('amount')}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {errors.amount && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.amount.message}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Date &amp; Time
              </label>
              <input
                type="datetime-local"
                {...register('occurredAt')}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              {errors.occurredAt && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.occurredAt.message}</p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Title / Merchant
            </label>
            <input
              type="text"
              placeholder={selectedType === 'income' ? 'e.g., Monthly Salary' : 'e.g., Whole Foods Market'}
              {...register('title')}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {errors.title && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.title.message}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Category
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
              {filteredCategories.map((cat) => {
                const active = selectedCategoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setValue('categoryId', cat.id, { shouldValidate: true })}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-left flex items-center gap-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                      style={{ backgroundColor: cat.color }}
                    >
                      <CategoryIcon name={cat.icon} className="w-3.5 h-3.5" />
                    </span>
                    <span className="truncate">{cat.name}</span>
                  </button>
                );
              })}
            </div>
            {errors.categoryId && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{errors.categoryId.message}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Notes (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="Add reference details, receipt memo, or tags..."
              {...register('notes')}
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 transition-colors disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : editing ? 'Save Changes' : 'Add Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
