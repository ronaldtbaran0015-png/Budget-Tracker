import { z } from 'zod';

export const transactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.coerce.number().positive('Amount must be greater than zero'),
  title: z.string().trim().min(1, 'Title is required').max(120),
  categoryId: z.string().min(1, 'Category is required'),
  occurredAt: z.string().min(1),
  notes: z.string().max(1000).default(''),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(48),
  type: z.enum(['income', 'expense']),
  icon: z.string().min(1),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

export const budgetSchema = z.object({
  name: z.string().trim().min(1, 'Budget name is required').max(80),
  categoryId: z.string().nullable(),
  limitAmount: z.coerce.number().positive('Limit must be positive'),
  period: z.enum(['weekly', 'monthly', 'yearly']),
  monthKey: z.string().default('recurring'),
  alertThresholdPct: z.coerce.number().int().min(10).max(100),
});

export const signInSchema = z.object({
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(8, 'Minimum 8 characters'),
});

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name').max(80),
  email: z.string().trim().email('Enter a valid email'),
  password: z.string().min(8, 'Minimum 8 characters'),
});

export const mobileBackupSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  exportedAt: z.string(),
  categories: z.array(z.any()),
  transactions: z.array(z.any()),
  budgets: z.array(z.any()),
});
