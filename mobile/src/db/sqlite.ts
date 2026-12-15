import * as SQLite from 'expo-sqlite';

export interface MobileTransaction {
  id: string;
  user_id: string;
  category_id: string | null;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  title: string;
  notes: string;
  occurred_at: string;
  client_mutation_id: string;
  sync_state: 'synced' | 'pending' | 'error';
  is_deleted: number;
  created_at: string;
  updated_at: string;
}

export interface MobileCategory {
  id: string;
  user_id: string;
  name: string;
  type: 'income' | 'expense';
  icon: string;
  color: string;
  is_default: number;
  created_at: string;
  updated_at: string;
}

export interface MobileBudget {
  id: string;
  user_id: string;
  category_id: string | null;
  name: string;
  limit_amount: number;
  period: 'weekly' | 'monthly' | 'yearly';
  month_key: string;
  alert_threshold_pct: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface MobileSyncItem {
  id: string;
  client_mutation_id: string;
  entity: 'transaction' | 'category' | 'budget';
  operation: 'upsert' | 'delete';
  entity_id: string;
  payload_json: string;
  attempts: number;
  last_error: string | null;
  created_at: string;
}

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getMobileDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  const db = await SQLite.openDatabaseAsync('pennywise.db');
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      icon TEXT NOT NULL DEFAULT 'tag',
      color TEXT NOT NULL DEFAULT '#10B981',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      category_id TEXT,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      amount REAL NOT NULL CHECK (amount > 0),
      currency TEXT NOT NULL DEFAULT 'USD',
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      occurred_at TEXT NOT NULL,
      client_mutation_id TEXT NOT NULL,
      sync_state TEXT NOT NULL DEFAULT 'pending',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, client_mutation_id)
    );

    CREATE INDEX IF NOT EXISTS idx_local_tx_user_date
      ON transactions (user_id, occurred_at DESC);

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY NOT NULL,
      user_id TEXT NOT NULL,
      category_id TEXT,
      name TEXT NOT NULL,
      limit_amount REAL NOT NULL CHECK (limit_amount > 0),
      period TEXT NOT NULL DEFAULT 'monthly',
      month_key TEXT NOT NULL DEFAULT 'recurring',
      alert_threshold_pct INTEGER NOT NULL DEFAULT 80,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_queue (
      id TEXT PRIMARY KEY NOT NULL,
      client_mutation_id TEXT NOT NULL UNIQUE,
      entity TEXT NOT NULL,
      operation TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL
    );
  `);
  dbInstance = db;
  return db;
}

export const mobileSqlite = {
  async listTransactions(userId: string): Promise<MobileTransaction[]> {
    const db = await getMobileDb();
    return db.getAllAsync<MobileTransaction>(
      'SELECT * FROM transactions WHERE user_id = ? AND is_deleted = 0 ORDER BY occurred_at DESC',
      [userId]
    );
  },

  async upsertTransaction(tx: MobileTransaction): Promise<void> {
    const db = await getMobileDb();
    await db.runAsync(
      `INSERT INTO transactions (
        id, user_id, category_id, type, amount, currency, title, notes,
        occurred_at, client_mutation_id, sync_state, is_deleted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        category_id = excluded.category_id,
        type = excluded.type,
        amount = excluded.amount,
        currency = excluded.currency,
        title = excluded.title,
        notes = excluded.notes,
        occurred_at = excluded.occurred_at,
        sync_state = excluded.sync_state,
        is_deleted = excluded.is_deleted,
        updated_at = excluded.updated_at`,
      [
        tx.id,
        tx.user_id,
        tx.category_id,
        tx.type,
        tx.amount,
        tx.currency,
        tx.title,
        tx.notes,
        tx.occurred_at,
        tx.client_mutation_id,
        tx.sync_state,
        tx.is_deleted,
        tx.created_at,
        tx.updated_at,
      ]
    );
  },

  async softDeleteTransaction(userId: string, id: string): Promise<void> {
    const db = await getMobileDb();
    await db.runAsync(
      'UPDATE transactions SET is_deleted = 1, sync_state = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      ['pending', new Date().toISOString(), id, userId]
    );
  },

  async listCategories(userId: string): Promise<MobileCategory[]> {
    const db = await getMobileDb();
    return db.getAllAsync<MobileCategory>(
      'SELECT * FROM categories WHERE user_id = ? ORDER BY name ASC',
      [userId]
    );
  },

  async upsertCategory(cat: MobileCategory): Promise<void> {
    const db = await getMobileDb();
    await db.runAsync(
      `INSERT INTO categories (id, user_id, name, type, icon, color, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         type = excluded.type,
         icon = excluded.icon,
         color = excluded.color,
         updated_at = excluded.updated_at`,
      [
        cat.id,
        cat.user_id,
        cat.name,
        cat.type,
        cat.icon,
        cat.color,
        cat.is_default,
        cat.created_at,
        cat.updated_at,
      ]
    );
  },

  async listBudgets(userId: string): Promise<MobileBudget[]> {
    const db = await getMobileDb();
    return db.getAllAsync<MobileBudget>(
      'SELECT * FROM budgets WHERE user_id = ? AND is_active = 1 ORDER BY name ASC',
      [userId]
    );
  },

  async upsertBudget(b: MobileBudget): Promise<void> {
    const db = await getMobileDb();
    await db.runAsync(
      `INSERT INTO budgets (
        id, user_id, category_id, name, limit_amount, period, month_key,
        alert_threshold_pct, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        category_id = excluded.category_id,
        name = excluded.name,
        limit_amount = excluded.limit_amount,
        period = excluded.period,
        month_key = excluded.month_key,
        alert_threshold_pct = excluded.alert_threshold_pct,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at`,
      [
        b.id,
        b.user_id,
        b.category_id,
        b.name,
        b.limit_amount,
        b.period,
        b.month_key,
        b.alert_threshold_pct,
        b.is_active,
        b.created_at,
        b.updated_at,
      ]
    );
  },

  async enqueueSync(item: MobileSyncItem): Promise<void> {
    const db = await getMobileDb();
    await db.runAsync(
      `INSERT INTO sync_queue (
        id, client_mutation_id, entity, operation, entity_id, payload_json, attempts, last_error, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(client_mutation_id) DO UPDATE SET
        payload_json = excluded.payload_json,
        operation = excluded.operation`,
      [
        item.id,
        item.client_mutation_id,
        item.entity,
        item.operation,
        item.entity_id,
        item.payload_json,
        item.attempts,
        item.last_error,
        item.created_at,
      ]
    );
  },

  async listSyncQueue(): Promise<MobileSyncItem[]> {
    const db = await getMobileDb();
    return db.getAllAsync<MobileSyncItem>('SELECT * FROM sync_queue ORDER BY created_at ASC');
  },

  async removeSyncItem(id: string): Promise<void> {
    const db = await getMobileDb();
    await db.runAsync('DELETE FROM sync_queue WHERE id = ?', [id]);
  },

  async markTransactionSynced(id: string): Promise<void> {
    const db = await getMobileDb();
    await db.runAsync('UPDATE transactions SET sync_state = ? WHERE id = ?', ['synced', id]);
  },

  async replaceAllUserData(
    userId: string,
    categories: MobileCategory[],
    transactions: MobileTransaction[],
    budgets: MobileBudget[]
  ): Promise<void> {
    const db = await getMobileDb();
    await db.withTransactionAsync(async () => {
      await db.runAsync('DELETE FROM transactions WHERE user_id = ?', [userId]);
      await db.runAsync('DELETE FROM budgets WHERE user_id = ?', [userId]);
      await db.runAsync('DELETE FROM categories WHERE user_id = ?', [userId]);

      for (const c of categories) {
        await this.upsertCategory({ ...c, user_id: userId });
      }
      for (const t of transactions) {
        await this.upsertTransaction({ ...t, user_id: userId, sync_state: 'synced' });
      }
      for (const b of budgets) {
        await this.upsertBudget({ ...b, user_id: userId });
      }
    });
  },
};
