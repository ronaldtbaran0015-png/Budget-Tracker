import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import type {
  BudgetFormValues,
  CategoryFormValues,
  TransactionFormValues,
} from '../schemas/finance';
import { DEFAULT_LOCAL_USER_ID, ensureUserInitialized, localDb } from '../services/localDb';
import { flushSyncQueue, queueMutation } from '../services/syncEngine';
import { useAppStore } from '../stores/useAppStore';
import type { Budget, Category, Transaction, UserProfile, UserSettings } from '../types/finance';

export function usePennyWiseData() {
  const userId = useAppStore((s) => s.userId);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const browserOnline = useAppStore((s) => s.browserOnline);
  const simulateOffline = useAppStore((s) => s.simulateOffline);
  const isOnline = browserOnline && !simulateOffline;
  const queryClient = useQueryClient();

  const initQuery = useQuery({
    queryKey: ['user-init', userId],
    queryFn: () => ensureUserInitialized(userId),
    enabled: isAuthenticated,
  });

  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    queryFn: () => localDb.getProfile(userId),
    enabled: initQuery.isSuccess,
  });

  const settingsQuery = useQuery({
    queryKey: ['settings', userId],
    queryFn: () => localDb.getSettings(userId),
    enabled: initQuery.isSuccess,
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories', userId],
    queryFn: () => localDb.getCategories(userId),
    enabled: initQuery.isSuccess,
  });

  const transactionsQuery = useQuery({
    queryKey: ['transactions', userId],
    queryFn: () => localDb.getTransactions(userId),
    enabled: initQuery.isSuccess,
  });

  const budgetsQuery = useQuery({
    queryKey: ['budgets', userId],
    queryFn: () => localDb.getBudgets(userId),
    enabled: initQuery.isSuccess,
  });

  const backupLogsQuery = useQuery({
    queryKey: ['backup-logs', userId],
    queryFn: () => localDb.getBackupLogs(userId),
    enabled: initQuery.isSuccess,
  });

  const syncQueueQuery = useQuery({
    queryKey: ['sync-queue', userId],
    queryFn: () => localDb.getSyncQueue(),
    enabled: initQuery.isSuccess,
  });

  const invalidateAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['profile', userId] }),
      queryClient.invalidateQueries({ queryKey: ['settings', userId] }),
      queryClient.invalidateQueries({ queryKey: ['categories', userId] }),
      queryClient.invalidateQueries({ queryKey: ['transactions', userId] }),
      queryClient.invalidateQueries({ queryKey: ['budgets', userId] }),
      queryClient.invalidateQueries({ queryKey: ['backup-logs', userId] }),
      queryClient.invalidateQueries({ queryKey: ['sync-queue', userId] }),
    ]);
  }, [queryClient, userId]);

  const upsertTransaction = useMutation({
    mutationFn: async (params: { values: TransactionFormValues; existingId?: string; existingMutationId?: string }) => {
      const now = new Date().toISOString();
      const currency = settingsQuery.data?.currency ?? profileQuery.data?.currency ?? 'USD';
      const id = params.existingId ?? crypto.randomUUID();
      const clientMutationId = params.existingMutationId ?? crypto.randomUUID();

      const tx: Transaction = {
        id,
        userId,
        categoryId: params.values.categoryId || null,
        type: params.values.type,
        amount: Number(params.values.amount),
        currency,
        title: params.values.title.trim(),
        notes: params.values.notes?.trim() ?? '',
        occurredAt: new Date(params.values.occurredAt).toISOString(),
        clientMutationId,
        syncState: 'pending',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      };

      await localDb.saveTransaction(tx);
      await queueMutation({
        entity: 'transaction',
        operation: 'upsert',
        entityId: tx.id,
        clientMutationId: tx.clientMutationId,
        payload: tx as unknown as Record<string, unknown>,
      });

      if (isOnline && userId !== DEFAULT_LOCAL_USER_ID) {
        const res = await flushSyncQueue(userId, true);
        if (res.failedCount > 0 && res.lastError) {
          useAppStore.getState().pushToast('error', `Cloud sync failed: ${res.lastError}`);
        }
      }
      return tx;
    },
    onSuccess: invalidateAll,
  });

  const deleteTransaction = useMutation({
    mutationFn: async (tx: Transaction) => {
      await localDb.softDeleteTransaction(tx.id);
      await queueMutation({
        entity: 'transaction',
        operation: 'delete',
        entityId: tx.id,
        clientMutationId: `${tx.clientMutationId}-del-${Date.now()}`,
        payload: { id: tx.id },
      });
      if (isOnline && userId !== DEFAULT_LOCAL_USER_ID) {
        const res = await flushSyncQueue(userId, true);
        if (res.failedCount > 0 && res.lastError) {
          useAppStore.getState().pushToast('error', `Cloud sync failed: ${res.lastError}`);
        }
      }
    },
    onSuccess: invalidateAll,
  });

  const deleteTransactions = useMutation({
    mutationFn: async (txs: Transaction[]) => {
      const ts = Date.now();
      for (const tx of txs) {
        await localDb.softDeleteTransaction(tx.id);
        await queueMutation({
          entity: 'transaction',
          operation: 'delete',
          entityId: tx.id,
          clientMutationId: `${tx.clientMutationId}-del-${ts}`,
          payload: { id: tx.id },
        });
      }
      if (isOnline && userId !== DEFAULT_LOCAL_USER_ID) {
        const res = await flushSyncQueue(userId, true);
        if (res.failedCount > 0 && res.lastError) {
          useAppStore.getState().pushToast('error', `Cloud sync failed: ${res.lastError}`);
        }
      }
    },
    onSuccess: invalidateAll,
  });

  const upsertCategory = useMutation({
    mutationFn: async (params: { values: CategoryFormValues; existingId?: string }) => {
      const now = new Date().toISOString();
      const trimmedName = params.values.name.trim();
      const existingCats = await localDb.getCategories(userId);
      const duplicate = existingCats.find(
        (c) =>
          c.id !== params.existingId &&
          c.type === params.values.type &&
          c.name.trim().toLowerCase() === trimmedName.toLowerCase()
      );
      if (duplicate) {
        throw new Error(`A ${params.values.type} category named "${duplicate.name}" already exists.`);
      }
      const existingMatch = params.existingId
        ? existingCats.find((c) => c.id === params.existingId)
        : undefined;

      const cat: Category = {
        id: params.existingId ?? crypto.randomUUID(),
        userId,
        name: trimmedName,
        type: params.values.type,
        icon: params.values.icon,
        color: params.values.color,
        isDefault: existingMatch?.isDefault ?? false,
        createdAt: existingMatch?.createdAt ?? now,
        updatedAt: now,
      };
      await localDb.saveCategory(cat);
      await queueMutation({
        entity: 'category',
        operation: 'upsert',
        entityId: cat.id,
        clientMutationId: `cat-${cat.id}-${Date.now()}`,
        payload: cat as unknown as Record<string, unknown>,
      });
      if (isOnline && userId !== DEFAULT_LOCAL_USER_ID) {
        const res = await flushSyncQueue(userId, true);
        if (res.failedCount > 0 && res.lastError) {
          useAppStore.getState().pushToast('error', `Category sync failed: ${res.lastError}`);
        }
      }
      return cat;
    },
    onSuccess: invalidateAll,
  });

  const removeCategory = useMutation({
    mutationFn: async (categoryId: string) => {
      await localDb.deleteCategory(categoryId);
      await queueMutation({
        entity: 'category',
        operation: 'delete',
        entityId: categoryId,
        clientMutationId: crypto.randomUUID(),
        payload: { id: categoryId },
      });
      if (isOnline && userId !== DEFAULT_LOCAL_USER_ID) {
        await flushSyncQueue(userId, true);
      }
    },
    onSuccess: invalidateAll,
  });

  const upsertBudget = useMutation({
    mutationFn: async (params: { values: BudgetFormValues; existingId?: string }) => {
      const now = new Date().toISOString();
      const budget: Budget = {
        id: params.existingId ?? crypto.randomUUID(),
        userId,
        categoryId: params.values.categoryId || null,
        name: params.values.name.trim(),
        limitAmount: Number(params.values.limitAmount),
        period: params.values.period,
        monthKey: params.values.monthKey,
        alertThresholdPct: Number(params.values.alertThresholdPct),
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      await localDb.saveBudget(budget);
      await queueMutation({
        entity: 'budget',
        operation: 'upsert',
        entityId: budget.id,
        clientMutationId: crypto.randomUUID(),
        payload: budget as unknown as Record<string, unknown>,
      });
      if (isOnline && userId !== DEFAULT_LOCAL_USER_ID) {
        const res = await flushSyncQueue(userId, true);
        if (res.failedCount > 0 && res.lastError) {
          useAppStore.getState().pushToast('error', `Budget sync failed: ${res.lastError}`);
        }
      }
      return budget;
    },
    onSuccess: invalidateAll,
  });

  const removeBudget = useMutation({
    mutationFn: async (budgetId: string) => {
      await localDb.deleteBudget(budgetId);
      await queueMutation({
        entity: 'budget',
        operation: 'delete',
        entityId: budgetId,
        clientMutationId: crypto.randomUUID(),
        payload: { id: budgetId },
      });
      if (isOnline && userId !== DEFAULT_LOCAL_USER_ID) {
        await flushSyncQueue(userId, true);
      }
    },
    onSuccess: invalidateAll,
  });

  const updateSettings = useMutation({
    mutationFn: async (patch: Partial<UserSettings>) => {
      const current = await localDb.getSettings(userId);
      const next: UserSettings = { ...current, ...patch, updatedAt: new Date().toISOString() };
      await localDb.saveSettings(next);
      localStorage.setItem(`pennywise_currency_${userId}`, next.currency);

      if (userId !== DEFAULT_LOCAL_USER_ID) {
        await queueMutation({
          entity: 'settings',
          operation: 'upsert',
          entityId: userId,
          clientMutationId: `settings-${userId}`,
          payload: next as unknown as Record<string, unknown>,
        });
        if (isOnline) {
          const res = await flushSyncQueue(userId, true);
          if (res.failedCount > 0 && res.lastError) {
            useAppStore.getState().pushToast('error', `Settings sync failed: ${res.lastError}`);
          }
        }
      }
      return next;
    },
    onSuccess: invalidateAll,
  });

  const updateProfile = useMutation({
    mutationFn: async (patch: Partial<UserProfile>) => {
      const current = await localDb.getProfile(userId);
      if (!current) return null;
      const next: UserProfile = { ...current, ...patch, updatedAt: new Date().toISOString() };
      await localDb.saveProfile(next);
      localStorage.setItem(`pennywise_currency_${userId}`, next.currency);

      if (userId !== DEFAULT_LOCAL_USER_ID) {
        await queueMutation({
          entity: 'profile',
          operation: 'upsert',
          entityId: userId,
          clientMutationId: `profile-${userId}`,
          payload: next as unknown as Record<string, unknown>,
        });
        if (isOnline) {
          const res = await flushSyncQueue(userId, true);
          if (res.failedCount > 0 && res.lastError) {
            useAppStore.getState().pushToast('error', `Profile sync failed: ${res.lastError}`);
          }
        }
      }
      return next;
    },
    onSuccess: invalidateAll,
  });

  const syncNow = useMutation({
    mutationFn: async () => {
      const res = await flushSyncQueue(userId, isOnline);
      if (isOnline && userId !== DEFAULT_LOCAL_USER_ID && res.failedCount === 0) {
        const { pullFromSupabase } = await import('../services/syncEngine');
        await pullFromSupabase(userId);
      }
      return res;
    },
    onSuccess: invalidateAll,
  });

  return {
    isLoading:
      initQuery.isLoading ||
      categoriesQuery.isLoading ||
      transactionsQuery.isLoading ||
      budgetsQuery.isLoading,
    isError:
      initQuery.isError ||
      categoriesQuery.isError ||
      transactionsQuery.isError ||
      budgetsQuery.isError,
    profile: profileQuery.data ?? null,
    settings: settingsQuery.data ?? null,
    categories: categoriesQuery.data ?? [],
    transactions: transactionsQuery.data ?? [],
    budgets: budgetsQuery.data ?? [],
    backupLogs: backupLogsQuery.data ?? [],
    syncQueue: syncQueueQuery.data ?? [],
    isOnline,
    invalidateAll,
    upsertTransaction,
    deleteTransaction,
    deleteTransactions,
    upsertCategory,
    removeCategory,
    upsertBudget,
    removeBudget,
    updateSettings,
    updateProfile,
    syncNow,
  };
}
