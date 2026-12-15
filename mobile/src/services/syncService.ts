import NetInfo from '@react-native-community/netinfo';
import * as Crypto from 'expo-crypto';
import {
  mobileSqlite,
  type MobileBudget,
  type MobileCategory,
  type MobileSyncItem,
  type MobileTransaction,
} from '../db/sqlite';
import { isMobileSupabaseConfigured, supabase } from '../lib/supabase';

export async function enqueueOfflineMutation(params: {
  entity: MobileSyncItem['entity'];
  operation: MobileSyncItem['operation'];
  entityId: string;
  clientMutationId?: string;
  payload: Record<string, unknown>;
}): Promise<string> {
  const clientMutationId = params.clientMutationId ?? Crypto.randomUUID();
  await mobileSqlite.enqueueSync({
    id: Crypto.randomUUID(),
    client_mutation_id: clientMutationId,
    entity: params.entity,
    operation: params.operation,
    entity_id: params.entityId,
    payload_json: JSON.stringify(params.payload),
    attempts: 0,
    last_error: null,
    created_at: new Date().toISOString(),
  });
  return clientMutationId;
}

export async function flushMobileSyncQueue(userId: string): Promise<{ synced: number; remaining: number }> {
  const netState = await NetInfo.fetch();
  if (!netState.isConnected || !isMobileSupabaseConfigured) {
    const queue = await mobileSqlite.listSyncQueue();
    return { synced: 0, remaining: queue.length };
  }

  const queue = await mobileSqlite.listSyncQueue();
  let synced = 0;

  for (const item of queue) {
    try {
      const payload = JSON.parse(item.payload_json) as Record<string, unknown>;
      if (item.entity === 'transaction') {
        const tx = payload as unknown as MobileTransaction;
        if (item.operation === 'delete') {
          const { error } = await supabase
            .from('transactions')
            .update({ is_deleted: true })
            .eq('id', item.entity_id)
            .eq('user_id', userId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('transactions').upsert(
            {
              id: tx.id,
              user_id: userId,
              category_id: tx.category_id,
              type: tx.type,
              amount: tx.amount,
              currency: tx.currency,
              title: tx.title,
              notes: tx.notes,
              occurred_at: tx.occurred_at,
              client_mutation_id: tx.client_mutation_id,
              is_deleted: Boolean(tx.is_deleted),
            },
            { onConflict: 'user_id,client_mutation_id' }
          );
          if (error) throw error;
          await mobileSqlite.markTransactionSynced(tx.id);
        }
      } else if (item.entity === 'category') {
        const cat = payload as unknown as MobileCategory;
        if (item.operation === 'delete') {
          const { error } = await supabase.from('categories').delete().eq('id', item.entity_id).eq('user_id', userId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('categories').upsert(
            {
              id: cat.id,
              user_id: userId,
              name: cat.name,
              type: cat.type,
              icon: cat.icon,
              color: cat.color,
              is_default: Boolean(cat.is_default),
            },
            { onConflict: 'user_id,name,type' }
          );
          if (error) throw error;
        }
      } else if (item.entity === 'budget') {
        const bud = payload as unknown as MobileBudget;
        if (item.operation === 'delete') {
          const { error } = await supabase.from('budgets').delete().eq('id', item.entity_id).eq('user_id', userId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('budgets').upsert({
            id: bud.id,
            user_id: userId,
            category_id: bud.category_id,
            name: bud.name,
            limit_amount: bud.limit_amount,
            period: bud.period,
            month_key: bud.month_key,
            alert_threshold_pct: bud.alert_threshold_pct,
            is_active: Boolean(bud.is_active),
          });
          if (error) throw error;
        }
      }

      await mobileSqlite.removeSyncItem(item.id);
      synced += 1;
    } catch {
      // Leave in queue for retry when transient failure clears
    }
  }

  const remaining = (await mobileSqlite.listSyncQueue()).length;
  return { synced, remaining };
}

export async function pullMobileFromSupabase(userId: string): Promise<boolean> {
  if (!isMobileSupabaseConfigured || !userId || userId === 'local-offline-user') {
    return false;
  }
  const netState = await NetInfo.fetch();
  if (!netState.isConnected) {
    return false;
  }

  const [catsRes, txsRes, budsRes, settingsRes] = await Promise.all([
    supabase.from('categories').select('*').eq('user_id', userId),
    supabase.from('transactions').select('*').eq('user_id', userId).eq('is_deleted', false),
    supabase.from('budgets').select('*').eq('user_id', userId).eq('is_active', true),
    supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
  ]);

  if (catsRes.error || txsRes.error || budsRes.error) {
    return false;
  }

  const categories: MobileCategory[] = (catsRes.data ?? []).map((c: Record<string, unknown>) => ({
    id: String(c.id),
    user_id: userId,
    name: String(c.name),
    type: (c.type === 'income' ? 'income' : 'expense') as 'income' | 'expense',
    icon: String(c.icon || 'tag'),
    color: String(c.color || '#10B981'),
    is_default: c.is_default ? 1 : 0,
    created_at: String(c.created_at),
    updated_at: String(c.updated_at),
  }));

  const transactions: MobileTransaction[] = (txsRes.data ?? []).map((t: Record<string, unknown>) => ({
    id: String(t.id),
    user_id: userId,
    category_id: t.category_id ? String(t.category_id) : null,
    type: (t.type === 'income' ? 'income' : 'expense') as 'income' | 'expense',
    amount: Number(t.amount),
    currency: String(t.currency || 'USD'),
    title: String(t.title),
    notes: String(t.notes || ''),
    occurred_at: String(t.occurred_at),
    client_mutation_id: String(t.client_mutation_id || t.id),
    sync_state: 'synced',
    is_deleted: t.is_deleted ? 1 : 0,
    created_at: String(t.created_at),
    updated_at: String(t.updated_at),
  }));

  const budgets: MobileBudget[] = (budsRes.data ?? []).map((b: Record<string, unknown>) => ({
    id: String(b.id),
    user_id: userId,
    category_id: b.category_id ? String(b.category_id) : null,
    name: String(b.name),
    limit_amount: Number(b.limit_amount),
    period: (b.period === 'weekly' || b.period === 'yearly' ? b.period : 'monthly') as
      | 'weekly'
      | 'monthly'
      | 'yearly',
    month_key: String(b.month_key || 'recurring'),
    alert_threshold_pct: Number(b.alert_threshold_pct ?? 80),
    is_active: b.is_active === false ? 0 : 1,
    created_at: String(b.created_at),
    updated_at: String(b.updated_at),
  }));

  if (categories.length > 0 || transactions.length > 0 || budgets.length > 0) {
    await mobileSqlite.replaceAllUserData(userId, categories, transactions, budgets);
  }

  if (settingsRes.data) {
    const { useMobileStore } = await import('../stores/useMobileStore');
    const store = useMobileStore.getState();
    const theme = settingsRes.data.theme as 'light' | 'dark' | 'system' | undefined;
    const currency = settingsRes.data.currency as string | undefined;
    if (theme) store.setThemeMode(theme);
    if (currency) store.setCurrency(currency);
  }

  return true;
}

