import { z } from 'zod';

export const currencyEnum = z.enum(['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'PHP']);
export const transactionTypeEnum = z.enum(['income', 'expense']);
export const budgetPeriodEnum = z.enum(['weekly', 'monthly', 'yearly']);

export const transactionFormSchema = z.object({
  type: transactionTypeEnum,
  amount: z.coerce
    .number()
    .positive('Amount must be greater than zero')
    .max(999999999, 'Amount exceeds maximum limit'),
  title: z
    .string()
    .trim()
    .min(1, 'Title is required')
    .max(120, 'Title must be 120 characters or less'),
  categoryId: z.string().min(1, 'Select a category'),
  occurredAt: z.string().min(1, 'Date is required'),
  notes: z.string().max(1000, 'Notes must be 1,000 characters or less').default(''),
});

export type TransactionFormValues = z.infer<typeof transactionFormSchema>;

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(48, 'Category name must be 48 characters or less'),
  type: transactionTypeEnum,
  icon: z.string().min(1).max(32),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Select a valid hex color'),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;

export const budgetFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Budget name is required')
    .max(80, 'Budget name must be 80 characters or less'),
  categoryId: z.string().nullable(),
  limitAmount: z.coerce
    .number()
    .positive('Budget limit must be greater than zero')
    .max(999999999, 'Budget limit exceeds maximum'),
  period: budgetPeriodEnum,
  monthKey: z
    .string()
    .regex(/^(recurring|\d{4}-(0[1-9]|1[0-2]))$/, 'Use YYYY-MM or recurring'),
  alertThresholdPct: z.coerce
    .number()
    .int()
    .min(10, 'Threshold must be at least 10%')
    .max(100, 'Threshold cannot exceed 100%'),
});

export type BudgetFormValues = z.infer<typeof budgetFormSchema>;

export const signInSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(80),
  email: z.string().trim().email('Enter a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Z]/, 'Include at least one uppercase letter')
    .regex(/[0-9]/, 'Include at least one number'),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

const backupCategorySchema = z.object({
  id: z.string().min(1),
  userId: z.string().optional(),
  name: z.string().min(1).max(48),
  type: transactionTypeEnum,
  icon: z.string().default('tag'),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#10B981'),
  isDefault: z.boolean().default(false),
  createdAt: z.string().default(() => new Date().toISOString()),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

const backupTransactionSchema = z.object({
  id: z.string().min(1),
  userId: z.string().optional(),
  categoryId: z.string().nullable().default(null),
  type: transactionTypeEnum,
  amount: z.number().positive(),
  currency: currencyEnum.default('USD'),
  title: z.string().min(1).max(120),
  notes: z.string().max(1000).default(''),
  occurredAt: z.string(),
  clientMutationId: z.string().default(() => crypto.randomUUID()),
  syncState: z.enum(['synced', 'pending', 'error']).default('synced'),
  isDeleted: z.boolean().default(false),
  createdAt: z.string().default(() => new Date().toISOString()),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

const backupBudgetSchema = z.object({
  id: z.string().min(1),
  userId: z.string().optional(),
  categoryId: z.string().nullable().default(null),
  name: z.string().min(1).max(80),
  limitAmount: z.number().positive(),
  period: budgetPeriodEnum.default('monthly'),
  monthKey: z.string().default('recurring'),
  alertThresholdPct: z.number().int().min(1).max(100).default(80),
  isActive: z.boolean().default(true),
  createdAt: z.string().default(() => new Date().toISOString()),
  updatedAt: z.string().default(() => new Date().toISOString()),
});

export const backupPayloadSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  exportedAt: z.string(),
  backupType: z.enum(['cloud_manual', 'cloud_scheduled', 'local_json']).default('local_json'),
  userId: z.string().optional().default(''),
  categories: z.array(backupCategorySchema),
  transactions: z.array(backupTransactionSchema),
  budgets: z.array(backupBudgetSchema),
  settings: z
    .object({
      theme: z.enum(['system', 'light', 'dark']).optional(),
      currency: currencyEnum.optional(),
      autoBackupEnabled: z.boolean().optional(),
      autoBackupFrequency: z.enum(['daily', 'weekly', 'monthly']).optional(),
      budgetAlertsEnabled: z.boolean().optional(),
    })
    .nullable()
    .optional(),
});
