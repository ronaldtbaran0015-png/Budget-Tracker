import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import {
  mobileSqlite,
  type MobileBudget,
  type MobileCategory,
  type MobileTransaction,
} from '../db/sqlite';
import { isMobileSupabaseConfigured, supabase } from '../lib/supabase';
import { sendBudgetLimitNotification } from '../services/notifications';
import {
  enqueueOfflineMutation,
  flushMobileSyncQueue,
  pullMobileFromSupabase,
} from '../services/syncService';
import { useMobileStore } from '../stores/useMobileStore';

export function useMobileLedger() {
  const session = useMobileStore((s) => s.session);
  const isOnline = useMobileStore((s) => s.isOnline);
  const currency = useMobileStore((s) => s.currency);
  const userId = session?.user?.id ?? 'local-offline-user';
  const queryClient = useQueryClient();

  const transactionsQuery = useQuery({
    queryKey: ['mobile-transactions', userId],
    queryFn: () => mobileSqlite.listTransactions(userId),
  });

  const categoriesQuery = useQuery({
    queryKey: ['mobile-categories', userId],
    queryFn: () => mobileSqlite.listCategories(userId),
  });

  const budgetsQuery = useQuery({
    queryKey: ['mobile-budgets', userId],
    queryFn: () => mobileSqlite.listBudgets(userId),
  });

  const syncQueueQuery = useQuery({
    queryKey: ['mobile-sync-queue', userId],
    queryFn: () => mobileSqlite.listSyncQueue(),
  });

  const backupLogsQuery = useQuery({
    queryKey: ['mobile-backup-logs', userId],
    queryFn: async () => {
      if (!isMobileSupabaseConfigured || !session?.user) return [];
      const { data, error } = await supabase
        .from('backup_logs')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const userSettingsQuery = useQuery({
    queryKey: ['mobile-user-settings', userId],
    queryFn: async () => {
      if (!isMobileSupabaseConfigured || !session?.user) {
        return {
          theme: 'system' as const,
          currency,
          auto_backup_enabled: false,
          auto_backup_frequency: 'weekly' as const,
          budget_alerts_enabled: true,
        };
      }
      const { data, error } = await supabase
        .from('user_settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return (
        data ?? {
          theme: 'system' as const,
          currency,
          auto_backup_enabled: false,
          auto_backup_frequency: 'weekly' as const,
          budget_alerts_enabled: true,
        }
      );
    },
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['mobile-transactions', userId] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-categories', userId] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-budgets', userId] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-sync-queue', userId] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-backup-logs', userId] }),
      queryClient.invalidateQueries({ queryKey: ['mobile-user-settings', userId] }),
    ]);
  };

  const saveTransaction = useMutation({
    mutationFn: async (input: {
      id?: string;
      clientMutationId?: string;
      type: 'income' | 'expense';
      amount: number;
      title: string;
      categoryId: string | null;
      occurredAt: string;
      notes: string;
    }) => {
      const now = new Date().toISOString();
      const tx: MobileTransaction = {
        id: input.id ?? Crypto.randomUUID(),
        user_id: userId,
        category_id: input.categoryId,
        type: input.type,
        amount: input.amount,
        currency,
        title: input.title.trim(),
        notes: input.notes.trim(),
        occurred_at: input.occurredAt,
        client_mutation_id: input.clientMutationId ?? Crypto.randomUUID(),
        sync_state: isOnline ? 'synced' : 'pending',
        is_deleted: 0,
        created_at: now,
        updated_at: now,
      };

      await mobileSqlite.upsertTransaction(tx);
      await enqueueOfflineMutation({
        entity: 'transaction',
        operation: 'upsert',
        entityId: tx.id,
        clientMutationId: tx.client_mutation_id,
        payload: tx as unknown as Record<string, unknown>,
      });

      if (isOnline) {
        await flushMobileSyncQueue(userId);
      }

      if (tx.type === 'expense') {
        const currentMonth = tx.occurred_at.slice(0, 7);
        const allTx = await mobileSqlite.listTransactions(userId);
        const budgets = await mobileSqlite.listBudgets(userId);
        for (const b of budgets) {
          if (b.category_id && b.category_id !== tx.category_id) continue;
          const spent = allTx
            .filter(
              (t) =>
                t.type === 'expense' &&
                t.occurred_at.slice(0, 7) === currentMonth &&
                (!b.category_id || t.category_id === b.category_id)
            )
            .reduce((sum, t) => sum + t.amount, 0);
          const pct = (spent / b.limit_amount) * 100;
          if (pct >= b.alert_threshold_pct) {
            await sendBudgetLimitNotification({ budgetName: b.name, percentage: pct });
          }
        }
      }

      return tx;
    },
    onSuccess: invalidateAll,
  });

  const deleteTransaction = useMutation({
    mutationFn: async (tx: MobileTransaction) => {
      await mobileSqlite.softDeleteTransaction(userId, tx.id);
      await enqueueOfflineMutation({
        entity: 'transaction',
        operation: 'delete',
        entityId: tx.id,
        payload: { id: tx.id },
      });
      if (isOnline) {
        await flushMobileSyncQueue(userId);
      }
    },
    onSuccess: invalidateAll,
  });

  const saveCategory = useMutation({
    mutationFn: async (cat: Omit<MobileCategory, 'user_id' | 'created_at' | 'updated_at' | 'is_default'>) => {
      const now = new Date().toISOString();
      const row: MobileCategory = {
        ...cat,
        user_id: userId,
        is_default: 0,
        created_at: now,
        updated_at: now,
      };
      await mobileSqlite.upsertCategory(row);
      await enqueueOfflineMutation({
        entity: 'category',
        operation: 'upsert',
        entityId: row.id,
        payload: row as unknown as Record<string, unknown>,
      });
      if (isOnline) await flushMobileSyncQueue(userId);
    },
    onSuccess: invalidateAll,
  });

  const saveBudget = useMutation({
    mutationFn: async (b: Omit<MobileBudget, 'user_id' | 'created_at' | 'updated_at' | 'is_active'>) => {
      const now = new Date().toISOString();
      const row: MobileBudget = {
        ...b,
        user_id: userId,
        is_active: 1,
        created_at: now,
        updated_at: now,
      };
      await mobileSqlite.upsertBudget(row);
      await enqueueOfflineMutation({
        entity: 'budget',
        operation: 'upsert',
        entityId: row.id,
        payload: row as unknown as Record<string, unknown>,
      });
      if (isOnline) await flushMobileSyncQueue(userId);
    },
    onSuccess: invalidateAll,
  });

  const updateUserSettings = useMutation({
    mutationFn: async (patch: {
      theme?: 'light' | 'dark' | 'system';
      currency?: string;
      auto_backup_enabled?: boolean;
      auto_backup_frequency?: 'daily' | 'weekly' | 'monthly';
      budget_alerts_enabled?: boolean;
    }) => {
      if (isMobileSupabaseConfigured && session?.user) {
        const { error } = await supabase.from('user_settings').upsert({
          user_id: userId,
          ...patch,
        });
        if (error) throw error;
      }
      return patch;
    },
    onSuccess: invalidateAll,
  });

  const syncNow = useMutation({
    mutationFn: async () => {
      const result = await flushMobileSyncQueue(userId);
      await pullMobileFromSupabase(userId);
      return result;
    },
    onSuccess: invalidateAll,
  });

  return {
    userId,
    isOnline,
    currency,
    transactions: transactionsQuery.data ?? [],
    categories: categoriesQuery.data ?? [],
    budgets: budgetsQuery.data ?? [],
    syncQueue: syncQueueQuery.data ?? [],
    backupLogs: backupLogsQuery.data ?? [],
    userSettings: userSettingsQuery.data ?? null,
    isLoading: transactionsQuery.isLoading || categoriesQuery.isLoading || budgetsQuery.isLoading,
    invalidateAll,
    saveTransaction,
    deleteTransaction,
    saveCategory,
    saveBudget,
    updateUserSettings,
    syncNow,
  };
}
