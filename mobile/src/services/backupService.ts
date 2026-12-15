import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  mobileSqlite,
  type MobileBudget,
  type MobileCategory,
  type MobileTransaction,
} from '../db/sqlite';
import { supabase } from '../lib/supabase';
import { mobileBackupSchema } from '../schemas/validation';

export async function createMobileCloudBackup(userId: string) {
  const [categories, transactions, budgets] = await Promise.all([
    mobileSqlite.listCategories(userId),
    mobileSqlite.listTransactions(userId),
    mobileSqlite.listBudgets(userId),
  ]);

  const payload = {
    schemaVersion: '1.0.0' as const,
    exportedAt: new Date().toISOString(),
    backupType: 'cloud_manual' as const,
    userId,
    categories,
    transactions,
    budgets,
  };

  const serialized = JSON.stringify(payload, null, 2);
  const checksum = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, serialized);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const storagePath = `${userId}/manual-${stamp}.json`;

  const { error: uploadErr } = await supabase.storage
    .from('pennywise-backups')
    .upload(storagePath, serialized, { contentType: 'application/json', upsert: false });

  if (uploadErr) throw uploadErr;

  const { error: logErr } = await supabase.from('backup_logs').insert({
    user_id: userId,
    backup_type: 'cloud_manual',
    status: 'completed',
    storage_path: storagePath,
    file_size_bytes: serialized.length,
    checksum_sha256: checksum,
    record_counts: {
      categories: categories.length,
      transactions: transactions.length,
      budgets: budgets.length,
    },
  });

  if (logErr) throw logErr;
  return { storagePath, checksum, count: transactions.length };
}

export async function exportMobileJsonBackup(userId: string) {
  const [categories, transactions, budgets] = await Promise.all([
    mobileSqlite.listCategories(userId),
    mobileSqlite.listTransactions(userId),
    mobileSqlite.listBudgets(userId),
  ]);

  const payload = {
    schemaVersion: '1.0.0' as const,
    exportedAt: new Date().toISOString(),
    backupType: 'local_json' as const,
    userId,
    categories,
    transactions,
    budgets,
  };

  const uri = `${FileSystem.documentDirectory}pennywise-backup-${new Date().toISOString().slice(0, 10)}.json`;
  await FileSystem.writeAsStringAsync(uri, JSON.stringify(payload, null, 2));
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/json' });
  }
  return uri;
}

export async function pickAndValidateLocalBackup() {
  const result = await DocumentPicker.getDocumentAsync({ type: 'application/json' });
  if (result.canceled || !result.assets[0]) return null;
  const content = await FileSystem.readAsStringAsync(result.assets[0].uri);
  const parsed = mobileBackupSchema.parse(JSON.parse(content));
  return parsed;
}

export async function downloadAndValidateCloudBackup(storagePath: string) {
  const { data, error } = await supabase.storage.from('pennywise-backups').download(storagePath);
  if (error || !data) throw error ?? new Error('Download failed');
  const text = await data.text();
  return mobileBackupSchema.parse(JSON.parse(text));
}

export async function applyMobileRestore(params: {
  userId: string;
  mode: 'merge' | 'replace';
  categories: MobileCategory[];
  transactions: MobileTransaction[];
  budgets: MobileBudget[];
}) {
  const { userId, mode, categories, transactions, budgets } = params;

  if (mode === 'replace') {
    await mobileSqlite.replaceAllUserData(userId, categories, transactions, budgets);
    return;
  }

  const existingTx = await mobileSqlite.listTransactions(userId);
  const existingMutations = new Set(existingTx.map((t) => t.client_mutation_id));
  const existingCats = new Set((await mobileSqlite.listCategories(userId)).map((c) => c.id));
  const existingBuds = new Set((await mobileSqlite.listBudgets(userId)).map((b) => b.id));

  for (const c of categories) {
    if (!existingCats.has(c.id)) await mobileSqlite.upsertCategory({ ...c, user_id: userId });
  }
  for (const t of transactions) {
    if (!existingMutations.has(t.client_mutation_id)) {
      await mobileSqlite.upsertTransaction({ ...t, user_id: userId, sync_state: 'synced' });
    }
  }
  for (const b of budgets) {
    if (!existingBuds.has(b.id)) await mobileSqlite.upsertBudget({ ...b, user_id: userId });
  }
}
