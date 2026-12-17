export type TransactionType = 'income' | 'expense';
export type BudgetPeriod = 'weekly' | 'monthly' | 'yearly';
export type ThemePreference = 'system' | 'light' | 'dark';
export type BackupFrequency = 'daily' | 'weekly' | 'monthly';
export type BackupType = 'cloud_manual' | 'cloud_scheduled' | 'local_json';
export type BackupStatus = 'completed' | 'failed' | 'restored';
export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD' | 'JPY' | 'PHP';
export type AppTab = 'home' | 'transactions' | 'statistics' | 'budgets' | 'profile';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  currency: CurrencyCode;
  emailVerified: boolean;
  provider: 'email' | 'google' | 'apple' | 'facebook' | 'local';
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  userId: string;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  userId: string;
  categoryId: string | null;
  type: TransactionType;
  amount: number;
  currency: CurrencyCode;
  title: string;
  notes: string;
  occurredAt: string;
  clientMutationId: string;
  syncState: 'synced' | 'pending' | 'error';
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Budget {
  id: string;
  userId: string;
  categoryId: string | null;
  name: string;
  limitAmount: number;
  period: BudgetPeriod;
  monthKey: string; // 'YYYY-MM' or 'recurring'
  alertThresholdPct: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettings {
  userId: string;
  theme: ThemePreference;
  currency: CurrencyCode;
  autoBackupEnabled: boolean;
  autoBackupFrequency: BackupFrequency;
  budgetAlertsEnabled: boolean;
  lastAutoBackupAt: string | null;
  updatedAt: string;
}

export interface BackupLog {
  id: string;
  userId: string;
  backupType: BackupType;
  status: BackupStatus;
  storagePath: string | null;
  fileSizeBytes: number;
  checksumSha256: string | null;
  recordCounts: {
    categories: number;
    transactions: number;
    budgets: number;
  };
  errorMessage: string | null;
  createdAt: string;
}

export interface BackupPayload {
  schemaVersion: '1.0.0';
  exportedAt: string;
  backupType: BackupType;
  userId: string;
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  settings: UserSettings | null;
}

export type SyncEntity = 'transaction' | 'category' | 'budget' | 'settings' | 'profile';
export type SyncOperation = 'upsert' | 'delete';

export interface SyncQueueItem {
  id: string;
  clientMutationId: string;
  entity: SyncEntity;
  operation: SyncOperation;
  entityId: string;
  payload: Record<string, unknown>;
  attempts: number;
  lastError: string | null;
  createdAt: string;
}

export interface BudgetAlert {
  id: string;
  budgetId: string;
  budgetName: string;
  categoryName: string | null;
  spent: number;
  limit: number;
  percentage: number;
  severity: 'warning' | 'exceeded';
}
