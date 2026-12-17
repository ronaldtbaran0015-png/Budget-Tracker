import { zodResolver } from '@hookform/resolvers/zod';
import { Palette, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { categoryFormSchema, type CategoryFormValues } from '../schemas/finance';
import type { Category } from '../types/finance';
import { AVAILABLE_CATEGORY_ICONS, CategoryIcon } from './CategoryIcon';

const PRESET_COLORS = [
  '#10B981',
  '#059669',
  '#0F766E',
  '#14B8A6',
  '#06B6D4',
  '#0284C7',
  '#2563EB',
  '#1E3A8A',
  '#4F46E5',
  '#7C3AED',
  '#9333EA',
  '#C026D3',
  '#DB2777',
  '#E11D48',
  '#DC2626',
  '#EA580C',
  '#D97706',
  '#CA8A04',
  '#65A30D',
  '#854D0E',
  '#475569',
  '#0B162C',
];

export function CategoryModal({
  open,
  editing,
  isSaving,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: Category | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (values: CategoryFormValues, existingId?: string) => Promise<void>;
}) {
  const [saveError, setSaveError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema) as any,
    defaultValues: {
      name: '',
      type: 'expense',
      icon: 'tag',
      color: '#10B981',
    },
  });

  const selectedType = watch('type');
  const selectedIcon = watch('icon');
  const selectedColor = watch('color');
  const categoryName = watch('name');

  useEffect(() => {
    if (!open) return;
    setSaveError(null);
    if (editing) {
      reset({
        name: editing.name,
        type: editing.type,
        icon: editing.icon,
        color: editing.color,
      });
    } else {
      reset({
        name: '',
        type: 'expense',
        icon: 'tag',
        color: '#10B981',
      });
    }
  }, [open, editing, reset]);

  if (!open) return null;

  const isCustomColor = !PRESET_COLORS.some(
    (hex) => hex.toLowerCase() === (selectedColor ?? '').toLowerCase()
  );

  const submitHandler = handleSubmit(async (values) => {
    setSaveError(null);
    try {
      await onSave(values, editing?.id);
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save category.');
    }
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cat-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm transition-colors"
              style={{ backgroundColor: selectedColor || '#10B981' }}
            >
              <CategoryIcon name={selectedIcon || 'tag'} className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 id="cat-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                {editing ? 'Edit Category' : 'Custom Category'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {categoryName?.trim() || 'Preview badge'} · {selectedType}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submitHandler} className="p-6 space-y-5">
          {saveError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
              {saveError}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setValue('type', t)}
                className={`min-h-[44px] rounded-lg text-sm font-medium capitalize transition-colors ${
                  selectedType === t
                    ? 'bg-[#0B162C] text-white dark:bg-emerald-600'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Category Name
            </label>
            <input
              type="text"
              placeholder="e.g., Pet Care or Consulting"
              {...register('name')}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name.message}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Color Accent
              </label>
              <span className="text-[11px] uppercase tabular-nums text-slate-500 dark:text-slate-400">
                {selectedColor}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESET_COLORS.map((hex) => {
                const active = selectedColor?.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setValue('color', hex, { shouldValidate: true })}
                    aria-label={`Color ${hex}`}
                    className={`w-8 h-8 rounded-full border-2 transition-transform ${
                      active
                        ? 'border-slate-900 dark:border-white scale-110 ring-2 ring-emerald-500/40'
                        : 'border-transparent hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}

              <label
                title="Pick custom color"
                className={`relative w-8 h-8 rounded-full border-2 flex items-center justify-center cursor-pointer transition-transform ${
                  isCustomColor
                    ? 'border-slate-900 dark:border-white scale-110 ring-2 ring-emerald-500/40'
                    : 'border-dashed border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 hover:scale-105'
                }`}
                style={isCustomColor ? { backgroundColor: selectedColor } : undefined}
              >
                <Palette
                  className={`w-3.5 h-3.5 ${
                    isCustomColor ? 'text-white drop-shadow' : 'text-slate-600 dark:text-slate-300'
                  }`}
                />
                <input
                  type="color"
                  aria-label="Custom color picker"
                  value={selectedColor || '#10B981'}
                  onChange={(e) => setValue('color', e.target.value, { shouldValidate: true })}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Icon
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {AVAILABLE_CATEGORY_ICONS.length} icons
              </span>
            </div>
            <div className="grid grid-cols-6 gap-2 max-h-48 overflow-y-auto pr-1">
              {AVAILABLE_CATEGORY_ICONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setValue('icon', icon, { shouldValidate: true })}
                  aria-label={`Icon ${icon}`}
                  title={icon}
                  className={`min-h-[44px] rounded-xl flex items-center justify-center border transition-colors ${
                    selectedIcon === icon
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <CategoryIcon name={icon} className="w-4 h-4" />
                </button>
              ))}
            </div>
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
              {isSaving ? 'Saving...' : 'Save Category'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
