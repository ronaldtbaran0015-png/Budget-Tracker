import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import type {
  Budget,
  Category,
  CurrencyCode,
  SyncEntity,
  SyncOperation,
  SyncQueueItem,
  Transaction,
  UserProfile,
  UserSettings,
} from '../types/finance';
import { DEFAULT_LOCAL_USER_ID, isValidUuid, localDb, repairNonUuidIdsForUser } from './localDb';

export interface FlushSyncResult {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
  lastError: string | null;
}

export function extractErrorMessage(err: unknown): string {
  if (!err) return 'Unknown sync error';
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const code = typeof obj.code === 'string' ? obj.code : '';
    const message = typeof obj.message === 'string' ? obj.message : '';
    const details = typeof obj.details === 'string' ? obj.details : '';
    const hint = typeof obj.hint === 'string' ? obj.hint : '';

    if (
      code === '42P01' ||
      code === 'PGRST205' ||
      message.includes('does not exist') ||
      message.includes('schema cache')
    ) {
      return 'Supabase database tables are missing. Run supabase/migrations/0001_initial_schema.sql in your Supabase SQL Editor.';
    }

    if (code === '42501' || message.toLowerCase().includes('permission denied')) {
      return 'Supabase table permissions are missing (42501). Run supabase/migrations/0002_grant_permissions.sql in your Supabase SQL Editor, then click Sync Now.';
    }

    if (message.includes('Failed to fetch')) {
      return 'Network request failed while reaching Supabase. Check your connection and click Sync Now.';
    }

    const parts = [message, details, hint].filter(Boolean);
    if (parts.length > 0) {
      return code ? `[${code}] ${parts.join(' — ')}` : parts.join(' — ');
    }
  }
  return 'Sync failed';
}

export async function queueMutation(params: {
  entity: SyncEntity;
  operation: SyncOperation;
  entityId: string;
  clientMutationId: string;
  payload: Record<string, unknown>;
}): Promise<void> {
  const item: SyncQueueItem = {
    id: `sync-${params.entity}-${params.entityId}-${params.clientMutationId}`,
    clientMutationId: params.clientMutationId,
    entity: params.entity,
    operation: params.operation,
    entityId: params.entityId,
    payload: params.payload,
    attempts: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  };
  await localDb.enqueueSync(item);
}

async function ensureUserBootstrapInSupabase(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured) return;

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr) throw sessionErr;
  if (!sessionData.session?.user || sessionData.session.user.id !== userId) {
    throw new Error('Authentication session expired. Please sign in again to sync.');
  }

  const authUser = sessionData.session.user;
  const localProfile = await localDb.getProfile(userId);
  const localSettings = await localDb.getSettings(userId);

  const { error: profileErr } = await supabase.from('profiles').upsert(
    {
      id: userId,
      email: localProfile?.email || authUser.email || '',
      full_name:
        localProfile?.fullName ||
        (authUser.user_metadata?.full_name as string | undefined) ||
        (authUser.user_metadata?.name as string | undefined) ||
        authUser.email?.split('@')[0] ||
        'PennyWise Member',
      avatar_url: localProfile?.avatarUrl ?? (authUser.user_metadata?.avatar_url as string | null) ?? null,
      currency: localProfile?.currency || 'USD',
    },
    { onConflict: 'id', ignoreDuplicates: true }
  );
  if (profileErr) throw profileErr;

  const { error: settingsErr } = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      theme: localSettings.theme,
      currency: localSettings.currency,
      auto_backup_enabled: localSettings.autoBackupEnabled,
      auto_backup_frequency: localSettings.autoBackupFrequency,
      budget_alerts_enabled: localSettings.budgetAlertsEnabled,
      last_auto_backup_at: localSettings.lastAutoBackupAt,
    },
    { onConflict: 'user_id', ignoreDuplicates: true }
  );
  if (settingsErr) throw settingsErr;
}

async function reconcileCategoriesWithSupabase(
  userId: string,
  queue: SyncQueueItem[]
): Promise<Set<string>> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured) return new Set();

  const { data: remoteCatsData, error: fetchErr } = await supabase
    .from('categories')
    .select('*')
    .eq('user_id', userId);
  if (fetchErr) throw fetchErr;

  const remoteCats = (remoteCatsData ?? []) as Array<{
    id: string;
    name: string;
    type: 'income' | 'expense';
  }>;

  const validIds = new Set<string>(remoteCats.map((c) => c.id));
  const remoteByKey = new Map<string, string>();
  for (const rc of remoteCats) {
    remoteByKey.set(`${rc.name.trim().toLowerCase()}::${rc.type}`, rc.id);
  }

  const pendingDeleteCategoryIds = new Set(
    queue
      .filter((q) => q.entity === 'category' && q.operation === 'delete')
      .map((q) => q.entityId)
  );
  const pendingUpsertCategoryIds = new Set(
    queue
      .filter((q) => q.entity === 'category' && q.operation === 'upsert')
      .map((q) => q.entityId)
  );

  const localCats = await localDb.getCategories(userId);
  for (const lc of localCats) {
    if (pendingDeleteCategoryIds.has(lc.id)) continue;

    const key = `${lc.name.trim().toLowerCase()}::${lc.type}`;
    const existingRemoteId = remoteByKey.get(key);

    if (existingRemoteId) {
      if (existingRemoteId !== lc.id) {
        await localDb.remapCategoryId(userId, lc.id, existingRemoteId);
      } else if (pendingUpsertCategoryIds.has(lc.id)) {
        // Push updated icon/color/name when this category was edited locally
        await supabase
          .from('categories')
          .update({
            name: lc.name.trim().slice(0, 48),
            type: lc.type,
            icon: lc.icon || 'tag',
            color: /^#[0-9A-Fa-f]{6}$/.test(lc.color) ? lc.color : '#10B981',
          })
          .eq('id', existingRemoteId)
          .eq('user_id', userId);
      }
      validIds.add(existingRemoteId);
      continue;
    }

    const safeId = isValidUuid(lc.id) ? lc.id : crypto.randomUUID();
    if (safeId !== lc.id) {
      await localDb.remapCategoryId(userId, lc.id, safeId);
    }

    const payload = {
      id: safeId,
      user_id: userId,
      name: lc.name.trim().slice(0, 48),
      type: lc.type,
      icon: lc.icon || 'tag',
      color: /^#[0-9A-Fa-f]{6}$/.test(lc.color) ? lc.color : '#10B981',
      is_default: Boolean(lc.isDefault),
    };

    const onConflict = validIds.has(safeId) ? 'id' : 'user_id,name,type';
    const { data: upsertedCat, error: upsertErr } = await supabase
      .from('categories')
      .upsert(payload, { onConflict })
      .select('id')
      .single();

    if (upsertErr) throw upsertErr;

    const confirmedId = (upsertedCat?.id as string) || safeId;
    if (confirmedId !== safeId) {
      await localDb.remapCategoryId(userId, safeId, confirmedId);
    }
    remoteByKey.set(key, confirmedId);
    validIds.add(confirmedId);
  }

  return validIds;
}

async function syncSingleItemToSupabase(
  item: SyncQueueItem,
  userId: string,
  validCategoryIds: Set<string>
): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured) {
    return;
  }

  if (item.entity === 'transaction') {
    const tx = item.payload as unknown as Transaction;
    if (item.operation === 'delete') {
      if (!isValidUuid(item.entityId)) return;
      const { error } = await supabase
        .from('transactions')
        .update({ is_deleted: true, updated_at: new Date().toISOString() })
        .eq('id', item.entityId)
        .eq('user_id', userId);
      if (error) throw error;
    } else {
      const safeId = isValidUuid(tx.id) ? tx.id : crypto.randomUUID();
      const safeCategoryId =
        tx.categoryId && isValidUuid(tx.categoryId) && validCategoryIds.has(tx.categoryId)
          ? tx.categoryId
          : null;

      const { error } = await supabase.from('transactions').upsert(
        {
          id: safeId,
          user_id: userId,
          category_id: safeCategoryId,
          type: tx.type,
          amount: Number(tx.amount),
          currency: tx.currency || 'USD',
          title: (tx.title || 'Transaction').trim().slice(0, 120),
          notes: (tx.notes || '').slice(0, 1000),
          occurred_at: tx.occurredAt,
          client_mutation_id: tx.clientMutationId || safeId,
          is_deleted: Boolean(tx.isDeleted),
        },
        { onConflict: 'user_id,client_mutation_id' }
      );
      if (error) throw error;
    }
  } else if (item.entity === 'category') {
    const cat = item.payload as unknown as Category;
    if (item.operation === 'delete') {
      if (!isValidUuid(item.entityId)) return;
      const { error } = await supabase.from('categories').delete().eq('id', item.entityId).eq('user_id', userId);
      if (error) throw error;
      validCategoryIds.delete(item.entityId);
    } else {
      const safeId = isValidUuid(cat.id) ? cat.id : crypto.randomUUID();
      const catPayload = {
        id: safeId,
        user_id: userId,
        name: (cat.name || 'Category').trim().slice(0, 48),
        type: cat.type,
        icon: cat.icon || 'tag',
        color: /^#[0-9A-Fa-f]{6}$/.test(cat.color) ? cat.color : '#10B981',
        is_default: Boolean(cat.isDefault),
      };
      const onConflict = validCategoryIds.has(safeId) ? 'id' : 'user_id,name,type';
      const { data: upsertedCat, error } = await supabase
        .from('categories')
        .upsert(catPayload, { onConflict })
        .select('id')
        .single();
      if (error) throw error;
      const confirmedId = (upsertedCat?.id as string) || safeId;
      if (confirmedId !== safeId) {
        await localDb.remapCategoryId(userId, safeId, confirmedId);
      }
      validCategoryIds.add(confirmedId);
    }
  } else if (item.entity === 'budget') {
    const budget = item.payload as unknown as Budget;
    if (item.operation === 'delete') {
      if (!isValidUuid(item.entityId)) return;
      const { error } = await supabase.from('budgets').delete().eq('id', item.entityId).eq('user_id', userId);
      if (error) throw error;
    } else {
      const safeId = isValidUuid(budget.id) ? budget.id : crypto.randomUUID();
      const safeCategoryId =
        budget.categoryId && isValidUuid(budget.categoryId) && validCategoryIds.has(budget.categoryId)
          ? budget.categoryId
          : null;
      const monthKey =
        budget.monthKey === 'recurring' || /^\d{4}-(0[1-9]|1[0-2])$/.test(budget.monthKey)
          ? budget.monthKey
          : 'recurring';

      const { error } = await supabase.from('budgets').upsert({
        id: safeId,
        user_id: userId,
        category_id: safeCategoryId,
        name: (budget.name || 'Budget').trim().slice(0, 80),
        limit_amount: Number(budget.limitAmount),
        period: budget.period || 'monthly',
        month_key: monthKey,
        alert_threshold_pct: Math.min(100, Math.max(1, Math.round(Number(budget.alertThresholdPct) || 80))),
        is_active: Boolean(budget.isActive),
      });
      if (error) throw error;
    }
  } else if (item.entity === 'settings') {
    const settings = item.payload as unknown as UserSettings;
    const { error } = await supabase.from('user_settings').upsert(
      {
        user_id: userId,
        theme: settings.theme || 'system',
        currency: settings.currency || 'USD',
        auto_backup_enabled: Boolean(settings.autoBackupEnabled),
        auto_backup_frequency: settings.autoBackupFrequency || 'weekly',
        budget_alerts_enabled: Boolean(settings.budgetAlertsEnabled),
        last_auto_backup_at: settings.lastAutoBackupAt ?? null,
      },
      { onConflict: 'user_id' }
    );
    if (error) throw error;
  } else if (item.entity === 'profile') {
    const profile = item.payload as unknown as UserProfile;
    const { error } = await supabase.from('profiles').upsert(
      {
        id: userId,
        email: profile.email || '',
        full_name: profile.fullName || 'PennyWise Member',
        avatar_url: profile.avatarUrl ?? null,
        currency: profile.currency || 'USD',
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
  }
}

export async function pullFromSupabase(userId: string): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured || !userId || userId === DEFAULT_LOCAL_USER_ID) return false;

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session?.user || sessionData.session.user.id !== userId) {
    return false;
  }

  const [catsRes, txsRes, budsRes, profileRes, settingsRes, logsRes] = await Promise.all([
    supabase.from('categories').select('*').eq('user_id', userId),
    supabase.from('transactions').select('*').eq('user_id', userId).eq('is_deleted', false),
    supabase.from('budgets').select('*').eq('user_id', userId).eq('is_active', true),
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    supabase
      .from('backup_logs')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  if (catsRes.error || txsRes.error || budsRes.error) {
    return false;
  }

  if (logsRes.data && logsRes.data.length > 0) {
    for (const row of logsRes.data) {
      await localDb.saveBackupLog({
        id: row.id as string,
        userId,
        backupType: row.backup_type as 'cloud_manual' | 'cloud_scheduled' | 'local_json',
        status: row.status as 'completed' | 'failed' | 'restored',
        storagePath: (row.storage_path as string | null) ?? null,
        fileSizeBytes: Number(row.file_size_bytes ?? 0),
        checksumSha256: (row.checksum_sha256 as string | null) ?? null,
        recordCounts: (row.record_counts as {
          categories: number;
          transactions: number;
          budgets: number;
        }) ?? { categories: 0, transactions: 0, budgets: 0 },
        errorMessage: (row.error_message as string | null) ?? null,
        createdAt: row.created_at as string,
      });
    }
  }

  const remoteCategories: Category[] = (catsRes.data ?? []).map((c) => ({
    id: c.id as string,
    userId,
    name: c.name as string,
    type: c.type as Category['type'],
    icon: (c.icon as string) || 'tag',
    color: (c.color as string) || '#10B981',
    isDefault: Boolean(c.is_default),
    createdAt: c.created_at as string,
    updatedAt: c.updated_at as string,
  }));

  const remoteTransactions: Transaction[] = (txsRes.data ?? []).map((t) => ({
    id: t.id as string,
    userId,
    categoryId: (t.category_id as string | null) ?? null,
    type: t.type as Transaction['type'],
    amount: Number(t.amount),
    currency: (t.currency as CurrencyCode) || 'USD',
    title: t.title as string,
    notes: (t.notes as string) ?? '',
    occurredAt: t.occurred_at as string,
    clientMutationId: (t.client_mutation_id as string) || (t.id as string),
    syncState: 'synced',
    isDeleted: Boolean(t.is_deleted),
    createdAt: t.created_at as string,
    updatedAt: t.updated_at as string,
  }));

  const remoteBudgets: Budget[] = (budsRes.data ?? []).map((b) => ({
    id: b.id as string,
    userId,
    categoryId: (b.category_id as string | null) ?? null,
    name: b.name as string,
    limitAmount: Number(b.limit_amount),
    period: b.period as Budget['period'],
    monthKey: b.month_key as string,
    alertThresholdPct: Number(b.alert_threshold_pct),
    isActive: Boolean(b.is_active),
    createdAt: b.created_at as string,
    updatedAt: b.updated_at as string,
  }));

  // Preserve any pending local changes that have not synced yet so pullFromSupabase never deletes unsynced data
  const [queue, existingLocalCats, existingLocalTxs, existingLocalBuds] = await Promise.all([
    localDb.getSyncQueue(),
    localDb.getCategories(userId),
    localDb.getAllTransactionsRaw(userId),
    localDb.getBudgets(userId),
  ]);

  const pendingTxUpsertIds = new Set(
    queue.filter((q) => q.entity === 'transaction' && q.operation === 'upsert').map((q) => q.entityId)
  );
  const pendingTxDeleteIds = new Set(
    queue.filter((q) => q.entity === 'transaction' && q.operation === 'delete').map((q) => q.entityId)
  );
  const pendingBudUpsertIds = new Set(
    queue.filter((q) => q.entity === 'budget' && q.operation === 'upsert').map((q) => q.entityId)
  );
  const pendingBudDeleteIds = new Set(
    queue.filter((q) => q.entity === 'budget' && q.operation === 'delete').map((q) => q.entityId)
  );
  const pendingCatUpsertIds = new Set(
    queue.filter((q) => q.entity === 'category' && q.operation === 'upsert').map((q) => q.entityId)
  );
  const pendingCatDeleteIds = new Set(
    queue.filter((q) => q.entity === 'category' && q.operation === 'delete').map((q) => q.entityId)
  );

  const mergedCategories = (remoteCategories.length > 0 ? remoteCategories : existingLocalCats).filter(
    (c) => !pendingCatDeleteIds.has(c.id)
  );
  for (const localCat of existingLocalCats) {
    if (pendingCatUpsertIds.has(localCat.id) && !mergedCategories.some((c) => c.id === localCat.id)) {
      mergedCategories.push(localCat);
    }
  }

  const txMap = new Map<string, Transaction>();
  for (const rt of remoteTransactions) {
    if (!pendingTxDeleteIds.has(rt.id)) {
      txMap.set(rt.id, rt);
    }
  }
  for (const lt of existingLocalTxs) {
    if (!lt.isDeleted && pendingTxUpsertIds.has(lt.id)) {
      txMap.set(lt.id, lt);
    }
  }

  const budMap = new Map<string, Budget>();
  for (const rb of remoteBudgets) {
    if (!pendingBudDeleteIds.has(rb.id)) {
      budMap.set(rb.id, rb);
    }
  }
  for (const lb of existingLocalBuds) {
    if (lb.isActive && pendingBudUpsertIds.has(lb.id)) {
      budMap.set(lb.id, lb);
    }
  }

  await localDb.replaceUserLedgerData(userId, {
    categories: mergedCategories,
    transactions: Array.from(txMap.values()),
    budgets: Array.from(budMap.values()),
  });

  const hasPendingProfile = queue.some((q) => q.entity === 'profile' && q.entityId === userId);
  const hasPendingSettings = queue.some((q) => q.entity === 'settings' && q.entityId === userId);

  if (profileRes.data && !hasPendingProfile) {
    const existing = await localDb.getProfile(userId);
    if (existing) {
      const nextCurrency = (profileRes.data.currency as CurrencyCode) || existing.currency;
      await localDb.saveProfile({
        ...existing,
        fullName: (profileRes.data.full_name as string) || existing.fullName,
        email: (profileRes.data.email as string) || existing.email,
        currency: nextCurrency,
      });
    }
  }

  if (settingsRes.data && !hasPendingSettings) {
    const existingSettings = await localDb.getSettings(userId);
    const pulledTheme = (settingsRes.data.theme as typeof existingSettings.theme) ?? existingSettings.theme;
    const pulledCurrency = (settingsRes.data.currency as CurrencyCode) ?? existingSettings.currency;
    await localDb.saveSettings({
      ...existingSettings,
      theme: pulledTheme,
      currency: pulledCurrency,
      autoBackupEnabled: Boolean(settingsRes.data.auto_backup_enabled),
      autoBackupFrequency:
        (settingsRes.data.auto_backup_frequency as typeof existingSettings.autoBackupFrequency) ??
        existingSettings.autoBackupFrequency,
      budgetAlertsEnabled: Boolean(settingsRes.data.budget_alerts_enabled),
      lastAutoBackupAt: (settingsRes.data.last_auto_backup_at as string | null) ?? null,
    });
    localStorage.setItem(`pennywise_currency_${userId}`, pulledCurrency);
    const { useAppStore } = await import('../stores/useAppStore');
    useAppStore.getState().setTheme(pulledTheme);
  }

  return true;
}

const activeFlushMap = new Map<string, Promise<FlushSyncResult>>();

export async function flushSyncQueue(userId: string, isOnline: boolean): Promise<FlushSyncResult> {
  if (!isOnline || !isSupabaseConfigured || !userId || userId === DEFAULT_LOCAL_USER_ID) {
    const queue = await localDb.getSyncQueue();
    return { syncedCount: 0, failedCount: 0, remainingCount: queue.length, lastError: null };
  }

  const existing = activeFlushMap.get(userId);
  if (existing) {
    return existing;
  }

  const promise = runFlushSyncQueue(userId).finally(() => {
    activeFlushMap.delete(userId);
  });
  activeFlushMap.set(userId, promise);
  return promise;
}

async function runFlushSyncQueue(userId: string): Promise<FlushSyncResult> {
  // First repair any legacy non-UUID IDs stored locally
  await repairNonUuidIdsForUser(userId);

  let validCategoryIds = new Set<string>();
  let queue = await localDb.getSyncQueue();
  const userQueueItems = queue.filter((q) => {
    const payloadUserId = q.payload?.userId as string | undefined;
    return !payloadUserId || payloadUserId === userId;
  });

  if (userQueueItems.length === 0) {
    return { syncedCount: 0, failedCount: 0, remainingCount: queue.length, lastError: null };
  }

  try {
    await ensureUserBootstrapInSupabase(userId);
    validCategoryIds = await reconcileCategoriesWithSupabase(userId, userQueueItems);
    // Re-read queue after category reconciliation in case categoryIds were remapped
    queue = await localDb.getSyncQueue();
  } catch (bootstrapErr) {
    const msg = extractErrorMessage(bootstrapErr);
    for (const item of userQueueItems) {
      await localDb.updateSyncItem({
        ...item,
        attempts: item.attempts + 1,
        lastError: msg,
      });
    }
    return {
      syncedCount: 0,
      failedCount: userQueueItems.length,
      remainingCount: queue.length,
      lastError: msg,
    };
  }

  const itemsToFlush = queue.filter((q) => {
    const payloadUserId = q.payload?.userId as string | undefined;
    return !payloadUserId || payloadUserId === userId;
  });

  let syncedCount = 0;
  let failedCount = 0;
  let lastError: string | null = null;

  for (const item of itemsToFlush) {
    try {
      await syncSingleItemToSupabase(item, userId, validCategoryIds);

      if (item.entity === 'transaction' && item.operation === 'upsert') {
        const txs = await localDb.getAllTransactionsRaw(userId);
        const match = txs.find((t) => t.id === item.entityId);
        if (match && match.syncState !== 'synced') {
          await localDb.saveTransaction({ ...match, syncState: 'synced' });
        }
      }

      await localDb.removeSyncItem(item.id);
      syncedCount += 1;
    } catch (err) {
      failedCount += 1;
      const msg = extractErrorMessage(err);
      lastError = msg;

      if (item.entity === 'transaction' && item.operation === 'upsert') {
        const txs = await localDb.getAllTransactionsRaw(userId);
        const match = txs.find((t) => t.id === item.entityId);
        if (match) {
          await localDb.saveTransaction({ ...match, syncState: 'error' });
        }
      }

      await localDb.updateSyncItem({
        ...item,
        attempts: item.attempts + 1,
        lastError: msg,
      });
    }
  }

  const remaining = await localDb.getSyncQueue();
  return { syncedCount, failedCount, remainingCount: remaining.length, lastError };
}
