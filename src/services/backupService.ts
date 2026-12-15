import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { backupPayloadSchema } from '../schemas/finance';
import type {
  BackupFrequency,
  BackupLog,
  BackupPayload,
  Budget,
  Category,
  Transaction,
  UserSettings,
} from '../types/finance';
import { localDb } from './localDb';

export async function buildApiHeaders(userId: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-pennywise-user': userId,
  };
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`;
    }
  }
  return headers;
}

export async function computeSha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function buildBackupSnapshot(
  userId: string,
  backupType: BackupPayload['backupType']
): Promise<BackupPayload> {
  const [categories, transactions, budgets, settings] = await Promise.all([
    localDb.getCategories(userId),
    localDb.getTransactions(userId),
    localDb.getBudgets(userId),
    localDb.getSettings(userId),
  ]);

  return {
    schemaVersion: '1.0.0',
    exportedAt: new Date().toISOString(),
    backupType,
    userId,
    categories,
    transactions,
    budgets,
    settings,
  };
}

export async function exportLocalJsonBackup(userId: string): Promise<BackupLog> {
  const snapshot = await buildBackupSnapshot(userId, 'local_json');
  const serialized = JSON.stringify(snapshot, null, 2);
  const checksum = await computeSha256Hex(serialized);
  const sizeBytes = new TextEncoder().encode(serialized).byteLength;

  const blob = new Blob([serialized], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  anchor.href = url;
  anchor.download = `pennywise-backup-${stamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  const log: BackupLog = {
    id: crypto.randomUUID(),
    userId,
    backupType: 'local_json',
    status: 'completed',
    storagePath: `pennywise-backup-${stamp}.json`,
    fileSizeBytes: sizeBytes,
    checksumSha256: checksum,
    recordCounts: {
      categories: snapshot.categories.length,
      transactions: snapshot.transactions.length,
      budgets: snapshot.budgets.length,
    },
    errorMessage: null,
    createdAt: new Date().toISOString(),
  };

  await localDb.saveBackupLog(log);
  return log;
}

export async function createManualCloudBackup(userId: string): Promise<BackupLog> {
  const snapshot = await buildBackupSnapshot(userId, 'cloud_manual');
  const serialized = JSON.stringify(snapshot, null, 2);
  const checksum = await computeSha256Hex(serialized);
  const sizeBytes = new TextEncoder().encode(serialized).byteLength;
  const supabase = getSupabaseClient();

  if (supabase && isSupabaseConfigured) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const storagePath = `${userId}/manual-${stamp}.json`;
    const { error: uploadErr } = await supabase.storage
      .from('pennywise-backups')
      .upload(storagePath, serialized, {
        contentType: 'application/json',
        upsert: false,
      });
    if (uploadErr) {
      throw new Error(`Cloud upload failed: ${uploadErr.message}`);
    }

    const log: BackupLog = {
      id: crypto.randomUUID(),
      userId,
      backupType: 'cloud_manual',
      status: 'completed',
      storagePath,
      fileSizeBytes: sizeBytes,
      checksumSha256: checksum,
      recordCounts: {
        categories: snapshot.categories.length,
        transactions: snapshot.transactions.length,
        budgets: snapshot.budgets.length,
      },
      errorMessage: null,
      createdAt: new Date().toISOString(),
    };

    await supabase.from('backup_logs').insert({
      id: log.id,
      user_id: userId,
      backup_type: log.backupType,
      status: log.status,
      storage_path: log.storagePath,
      file_size_bytes: log.fileSizeBytes,
      checksum_sha256: log.checksumSha256,
      record_counts: log.recordCounts,
    });
    await localDb.saveBackupLog(log);
    return log;
  }

  // Server-backed cloud backup vault endpoint in Express
  const response = await fetch('/api/backups/cloud', {
    method: 'POST',
    headers: await buildApiHeaders(userId),
    body: JSON.stringify({ payload: snapshot }),
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? 'Cloud backup upload failed');
  }

  const data = (await response.json()) as {
    backup: {
      id: string;
      userId: string;
      backupType: 'cloud_manual';
      status: 'completed';
      storagePath: string;
      fileSizeBytes: number;
      checksumSha256: string;
      recordCounts: { categories: number; transactions: number; budgets: number };
      createdAt: string;
    };
  };

  const log: BackupLog = {
    ...data.backup,
    errorMessage: null,
  };
  await localDb.saveBackupLog(log);
  return log;
}

export async function syncScheduledBackupPreference(
  userId: string,
  enabled: boolean,
  frequency: BackupFrequency
): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    await supabase.from('user_settings').upsert({
      user_id: userId,
      auto_backup_enabled: enabled,
      auto_backup_frequency: frequency,
    });
    return;
  }

  const snapshot = await buildBackupSnapshot(userId, 'cloud_scheduled');
  await fetch('/api/backups/schedule', {
    method: 'POST',
    headers: await buildApiHeaders(userId),
    body: JSON.stringify({ enabled, frequency, snapshot }),
  });
}

export async function triggerScheduledBackupNow(userId: string): Promise<BackupLog> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    const snapshot = await buildBackupSnapshot(userId, 'cloud_scheduled');
    const serialized = JSON.stringify(snapshot, null, 2);
    const checksum = await computeSha256Hex(serialized);
    const sizeBytes = new TextEncoder().encode(serialized).byteLength;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const storagePath = `${userId}/auto-${stamp}.json`;

    const { error: uploadErr } = await supabase.storage
      .from('pennywise-backups')
      .upload(storagePath, serialized, {
        contentType: 'application/json',
        upsert: false,
      });
    if (uploadErr) {
      throw new Error(`Scheduled cloud upload failed: ${uploadErr.message}`);
    }

    const now = new Date().toISOString();
    const log: BackupLog = {
      id: crypto.randomUUID(),
      userId,
      backupType: 'cloud_scheduled',
      status: 'completed',
      storagePath,
      fileSizeBytes: sizeBytes,
      checksumSha256: checksum,
      recordCounts: {
        categories: snapshot.categories.length,
        transactions: snapshot.transactions.length,
        budgets: snapshot.budgets.length,
      },
      errorMessage: null,
      createdAt: now,
    };

    await supabase.from('backup_logs').insert({
      id: log.id,
      user_id: userId,
      backup_type: log.backupType,
      status: log.status,
      storage_path: log.storagePath,
      file_size_bytes: log.fileSizeBytes,
      checksum_sha256: log.checksumSha256,
      record_counts: log.recordCounts,
    });
    await supabase
      .from('user_settings')
      .update({ last_auto_backup_at: now })
      .eq('user_id', userId);
    await localDb.saveBackupLog(log);
    const currentSettings = await localDb.getSettings(userId);
    await localDb.saveSettings({ ...currentSettings, lastAutoBackupAt: now });
    return log;
  }

  const snapshot = await buildBackupSnapshot(userId, 'cloud_scheduled');
  const response = await fetch('/api/backups/run-scheduled', {
    method: 'POST',
    headers: await buildApiHeaders(userId),
    body: JSON.stringify({ snapshot }),
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? 'Scheduled backup execution failed');
  }

  const data = (await response.json()) as {
    backup: {
      id: string;
      userId: string;
      backupType: 'cloud_scheduled';
      status: 'completed';
      storagePath: string;
      fileSizeBytes: number;
      checksumSha256: string;
      recordCounts: { categories: number; transactions: number; budgets: number };
      createdAt: string;
    };
  };

  const log: BackupLog = {
    ...data.backup,
    errorMessage: null,
  };
  await localDb.saveBackupLog(log);
  const currentSettings = await localDb.getSettings(userId);
  await localDb.saveSettings({ ...currentSettings, lastAutoBackupAt: log.createdAt });
  return log;
}

export async function fetchCloudBackupPayload(userId: string, backupLog: BackupLog): Promise<BackupPayload> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured && backupLog.storagePath) {
    const { data, error } = await supabase.storage
      .from('pennywise-backups')
      .download(backupLog.storagePath);
    if (error || !data) {
      throw new Error(error?.message ?? 'Unable to download backup from Supabase Storage');
    }
    const text = await data.text();
    return validateBackupJson(text);
  }

  const response = await fetch(`/api/backups/cloud/${encodeURIComponent(backupLog.id)}`, {
    headers: await buildApiHeaders(userId),
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? 'Failed to fetch cloud backup');
  }
  const json = (await response.json()) as { payload: unknown };
  return validateBackupJson(JSON.stringify(json.payload));
}

export async function deleteCloudBackup(userId: string, backupLog: BackupLog): Promise<void> {
  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured && backupLog.storagePath) {
    await supabase.storage.from('pennywise-backups').remove([backupLog.storagePath]);
    await supabase.from('backup_logs').delete().eq('id', backupLog.id).eq('user_id', userId);
    return;
  }

  const response = await fetch(`/api/backups/cloud/${encodeURIComponent(backupLog.id)}`, {
    method: 'DELETE',
    headers: await buildApiHeaders(userId),
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error ?? 'Failed to delete cloud backup');
  }
}

export function validateBackupJson(rawText: string): BackupPayload {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error('Selected file is not valid JSON');
  }

  const result = backupPayloadSchema.safeParse(parsedJson);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new Error(`Invalid backup format: ${issue?.path.join('.') || 'root'} ${issue?.message ?? ''}`);
  }

  return result.data as unknown as BackupPayload;
}

export async function restoreFromBackupPayload(params: {
  userId: string;
  payload: BackupPayload;
  mode: 'merge' | 'replace';
}): Promise<{ categoriesRestored: number; transactionsRestored: number; budgetsRestored: number }> {
  const { userId, payload, mode } = params;
  const now = new Date().toISOString();

  const normalizedCategories: Category[] = payload.categories.map((c) => ({
    ...c,
    userId,
    updatedAt: now,
  }));

  const normalizedTransactions: Transaction[] = payload.transactions.map((t) => ({
    ...t,
    userId,
    syncState: 'synced',
    isDeleted: false,
    updatedAt: now,
  }));

  const normalizedBudgets: Budget[] = payload.budgets.map((b) => ({
    ...b,
    userId,
    updatedAt: now,
  }));

  if (mode === 'replace') {
    await localDb.replaceUserLedgerData(userId, {
      categories: normalizedCategories,
      transactions: normalizedTransactions,
      budgets: normalizedBudgets,
    });
  } else {
    const [existingCats, existingTxs, existingBuds] = await Promise.all([
      localDb.getCategories(userId),
      localDb.getTransactions(userId),
      localDb.getBudgets(userId),
    ]);

    const catIds = new Set(existingCats.map((c) => c.id));
    for (const cat of normalizedCategories) {
      if (!catIds.has(cat.id)) {
        await localDb.saveCategory(cat);
      }
    }

    const txMutationIds = new Set(existingTxs.map((t) => t.clientMutationId));
    const txIds = new Set(existingTxs.map((t) => t.id));
    for (const tx of normalizedTransactions) {
      if (!txIds.has(tx.id) && !txMutationIds.has(tx.clientMutationId)) {
        await localDb.saveTransaction(tx);
      }
    }

    const budIds = new Set(existingBuds.map((b) => b.id));
    for (const bud of normalizedBudgets) {
      if (!budIds.has(bud.id)) {
        await localDb.saveBudget(bud);
      }
    }
  }

  if (payload.settings) {
    const current = await localDb.getSettings(userId);
    const mergedSettings: UserSettings = {
      ...current,
      theme: payload.settings.theme ?? current.theme,
      currency: payload.settings.currency ?? current.currency,
      autoBackupEnabled: payload.settings.autoBackupEnabled ?? current.autoBackupEnabled,
      autoBackupFrequency: payload.settings.autoBackupFrequency ?? current.autoBackupFrequency,
      budgetAlertsEnabled: payload.settings.budgetAlertsEnabled ?? current.budgetAlertsEnabled,
      updatedAt: now,
    };
    await localDb.saveSettings(mergedSettings);
  }

  const restoreLog: BackupLog = {
    id: crypto.randomUUID(),
    userId,
    backupType: payload.backupType ?? 'local_json',
    status: 'restored',
    storagePath: `Restored (${mode})`,
    fileSizeBytes: new TextEncoder().encode(JSON.stringify(payload)).byteLength,
    checksumSha256: await computeSha256Hex(JSON.stringify(payload)),
    recordCounts: {
      categories: normalizedCategories.length,
      transactions: normalizedTransactions.length,
      budgets: normalizedBudgets.length,
    },
    errorMessage: null,
    createdAt: now,
  };
  await localDb.saveBackupLog(restoreLog);

  const supabase = getSupabaseClient();
  if (supabase && isSupabaseConfigured) {
    if (mode === 'replace') {
      await supabase.from('transactions').delete().eq('user_id', userId);
      await supabase.from('budgets').delete().eq('user_id', userId);
      await supabase.from('categories').delete().eq('user_id', userId);
    }

    if (normalizedCategories.length > 0) {
      await supabase.from('categories').upsert(
        normalizedCategories.map((c) => ({
          id: c.id,
          user_id: userId,
          name: c.name,
          type: c.type,
          icon: c.icon,
          color: c.color,
          is_default: c.isDefault,
        }))
      );
    }

    if (normalizedBudgets.length > 0) {
      await supabase.from('budgets').upsert(
        normalizedBudgets.map((b) => ({
          id: b.id,
          user_id: userId,
          category_id: b.categoryId,
          name: b.name,
          limit_amount: b.limitAmount,
          period: b.period,
          month_key: b.monthKey,
          alert_threshold_pct: b.alertThresholdPct,
          is_active: b.isActive,
        }))
      );
    }

    if (normalizedTransactions.length > 0) {
      await supabase.from('transactions').upsert(
        normalizedTransactions.map((t) => ({
          id: t.id,
          user_id: userId,
          category_id: t.categoryId,
          type: t.type,
          amount: t.amount,
          currency: t.currency,
          title: t.title,
          notes: t.notes,
          occurred_at: t.occurredAt,
          client_mutation_id: t.clientMutationId,
          is_deleted: false,
        })),
        { onConflict: 'user_id,client_mutation_id' }
      );
    }

    await supabase.from('backup_logs').insert({
      id: restoreLog.id,
      user_id: userId,
      backup_type: restoreLog.backupType,
      status: restoreLog.status,
      storage_path: restoreLog.storagePath,
      file_size_bytes: restoreLog.fileSizeBytes,
      checksum_sha256: restoreLog.checksumSha256,
      record_counts: restoreLog.recordCounts,
    });
  }

  return {
    categoriesRestored: normalizedCategories.length,
    transactionsRestored: normalizedTransactions.length,
    budgetsRestored: normalizedBudgets.length,
  };
}
