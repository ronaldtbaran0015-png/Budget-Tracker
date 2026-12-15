import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { categoryFormSchema, type CategoryFormValues } from '../schemas/finance';
import type { Category } from '../types/finance';
import { AVAILABLE_CATEGORY_ICONS, CategoryIcon } from './CategoryIcon';

const PRESET_COLORS = [
  '#10B981',
  '#059669',
  '#0F766E',
  '#0B162C',
  '#1E3A8A',
  '#2563EB',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#475569',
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

  useEffect(() => {
    if (!open) return;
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

  const submitHandler = handleSubmit(async (values) => {
    await onSave(values, editing?.id);
    onClose();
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
          <h2 id="cat-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {editing ? 'Edit Category' : 'Custom Category'}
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

        <form onSubmit={submitHandler} className="p-6 space-y-5">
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
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Color Accent
            </label>
            <div className="flex flex-wrap gap-2">
              {PRESET_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setValue('color', hex)}
                  aria-label={`Color ${hex}`}
                  className={`w-9 h-9 rounded-full border-2 transition-transform ${
                    selectedColor === hex
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Icon
            </label>
            <div className="grid grid-cols-6 gap-2">
              {AVAILABLE_CATEGORY_ICONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setValue('icon', icon)}
                  aria-label={`Icon ${icon}`}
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
