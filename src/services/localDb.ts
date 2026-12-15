import type {
  BackupLog,
  Budget,
  Category,
  CurrencyCode,
  SyncQueueItem,
  Transaction,
  UserProfile,
  UserSettings,
} from '../types/finance';
import { toMonthKey } from '../utils/format';

const DB_NAME = 'pennywise_local_db';
const DB_VERSION = 1;

export const DEFAULT_LOCAL_USER_ID = 'pennywise-local-user';

const STORES = [
  'profiles',
  'categories',
  'transactions',
  'budgets',
  'settings',
  'backup_logs',
  'sync_queue',
] as const;

type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('profiles')) {
        db.createObjectStore('profiles', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('categories')) {
        db.createObjectStore('categories', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('transactions')) {
        db.createObjectStore('transactions', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('budgets')) {
        db.createObjectStore('budgets', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'userId' });
      }
      if (!db.objectStoreNames.contains('backup_logs')) {
        db.createObjectStore('backup_logs', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('sync_queue')) {
        db.createObjectStore('sync_queue', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: StoreName, key: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function bulkPutInStore<T>(storeName: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return;
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const item of values) {
      store.put(item);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function buildDefaultCategories(userId: string): Category[] {
  const now = new Date().toISOString();
  const defs: Array<{ name: string; type: 'income' | 'expense'; icon: string; color: string }> = [
    { name: 'Salary', type: 'income', icon: 'briefcase', color: '#10B981' },
    { name: 'Freelance', type: 'income', icon: 'laptop', color: '#059669' },
    { name: 'Investments', type: 'income', icon: 'trending-up', color: '#0D9488' },
    { name: 'Housing & Rent', type: 'expense', icon: 'home', color: '#1E3A8A' },
    { name: 'Groceries', type: 'expense', icon: 'shopping-cart', color: '#0F766E' },
    { name: 'Dining Out', type: 'expense', icon: 'utensils', color: '#D97706' },
    { name: 'Transport', type: 'expense', icon: 'car', color: '#2563EB' },
    { name: 'Utilities', type: 'expense', icon: 'zap', color: '#475569' },
    { name: 'Healthcare', type: 'expense', icon: 'heart-pulse', color: '#DC2626' },
    { name: 'Entertainment', type: 'expense', icon: 'film', color: '#7C3AED' },
  ];

  return defs.map((d) => ({
    id: crypto.randomUUID(),
    userId,
    name: d.name,
    type: d.type,
    icon: d.icon,
    color: d.color,
    isDefault: true,
    createdAt: now,
    updatedAt: now,
  }));
}

function buildStarterTransactions(userId: string, categories: Category[], currency: CurrencyCode): Transaction[] {
  const findCat = (name: string) => categories.find((c) => c.name === name)?.id ?? null;
  const now = new Date();
  const daysAgo = (days: number, hour = 10) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    d.setHours(hour, 15, 0, 0);
    return d.toISOString();
  };

  const entries: Array<{
    days: number;
    type: 'income' | 'expense';
    amount: number;
    title: string;
    category: string;
    notes: string;
  }> = [
    { days: 0, type: 'expense', amount: 68.4, title: 'Whole Foods Market', category: 'Groceries', notes: 'Weekly produce and pantry essentials' },
    { days: 1, type: 'expense', amount: 42.5, title: 'City Metro & Fuel', category: 'Transport', notes: 'Commuter pass top-up' },
    { days: 2, type: 'income', amount: 1450.0, title: 'Product Advisory Retainer', category: 'Freelance', notes: 'Monthly UX architecture review' },
    { days: 3, type: 'expense', amount: 54.2, title: 'Bistro Verde Dinner', category: 'Dining Out', notes: 'Dinner with colleagues' },
    { days: 5, type: 'expense', amount: 138.0, title: 'Fiber Internet & Electric', category: 'Utilities', notes: 'Monthly utility bundle' },
    { days: 8, type: 'expense', amount: 1850.0, title: 'Harborview Apartment Rent', category: 'Housing & Rent', notes: 'Monthly lease payment' },
    { days: 10, type: 'income', amount: 4850.0, title: 'Bi-Weekly Payroll Deposit', category: 'Salary', notes: 'Net direct deposit' },
    { days: 12, type: 'expense', amount: 112.9, title: 'Trader Joe’s Groceries', category: 'Groceries', notes: 'Household groceries' },
    { days: 15, type: 'expense', amount: 85.0, title: 'Dental Wellness Check', category: 'Healthcare', notes: 'Routine preventive visit' },
    { days: 19, type: 'expense', amount: 29.99, title: 'Streaming & News Bundle', category: 'Entertainment', notes: 'Monthly subscriptions' },
    { days: 24, type: 'income', amount: 320.0, title: 'Index ETF Dividend', category: 'Investments', notes: 'Quarterly distribution' },
    { days: 35, type: 'income', amount: 4850.0, title: 'Prior Month Payroll', category: 'Salary', notes: 'Net direct deposit' },
    { days: 37, type: 'expense', amount: 1850.0, title: 'Harborview Apartment Rent', category: 'Housing & Rent', notes: 'Monthly lease payment' },
    { days: 41, type: 'expense', amount: 245.6, title: 'Monthly Grocery Run', category: 'Groceries', notes: 'Bulk household restock' },
    { days: 48, type: 'expense', amount: 164.0, title: 'Gas & Electric Bill', category: 'Utilities', notes: 'Utility auto-pay' },
    { days: 64, type: 'income', amount: 4700.0, title: 'Payroll Deposit', category: 'Salary', notes: 'Direct deposit' },
    { days: 68, type: 'expense', amount: 2180.0, title: 'Rent & Living Expenses', category: 'Housing & Rent', notes: 'Monthly fixed housing' },
  ];

  return entries.map((e, index) => {
    const iso = daysAgo(e.days, 9 + (index % 8));
    return {
      id: `${userId}-tx-${index + 1}`,
      userId,
      categoryId: findCat(e.category),
      type: e.type,
      amount: e.amount,
      currency,
      title: e.title,
      notes: e.notes,
      occurredAt: iso,
      clientMutationId: `seed-${userId}-${index + 1}`,
      syncState: 'synced',
      isDeleted: false,
      createdAt: iso,
      updatedAt: iso,
    };
  });
}

function buildStarterBudgets(userId: string, categories: Category[]): Budget[] {
  const now = new Date().toISOString();
  const currentMonth = toMonthKey();
  const findCat = (name: string) => categories.find((c) => c.name === name)?.id ?? null;

  return [
    {
      id: `${userId}-bud-overall`,
      userId,
      categoryId: null,
      name: 'Total Monthly Spending Cap',
      limitAmount: 3200,
      period: 'monthly',
      monthKey: currentMonth,
      alertThresholdPct: 80,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${userId}-bud-groceries`,
      userId,
      categoryId: findCat('Groceries'),
      name: 'Groceries Budget',
      limitAmount: 450,
      period: 'monthly',
      monthKey: currentMonth,
      alertThresholdPct: 80,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: `${userId}-bud-dining`,
      userId,
      categoryId: findCat('Dining Out'),
      name: 'Dining Out Budget',
      limitAmount: 250,
      period: 'monthly',
      monthKey: currentMonth,
      alertThresholdPct: 85,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export async function ensureUserInitialized(
  userId: string,
  seedMeta?: { email?: string; fullName?: string; avatarUrl?: string | null; provider?: UserProfile['provider']; emailVerified?: boolean }
): Promise<UserProfile> {
  const isLocalDemoUser = userId === DEFAULT_LOCAL_USER_ID;
  const profiles = await getAllFromStore<UserProfile>('profiles');
  let profile = profiles.find((p) => p.id === userId);
  const now = new Date().toISOString();

  const cachedCurrency =
    (localStorage.getItem(`pennywise_currency_${userId}`) as CurrencyCode | null) || null;

  if (!profile) {
    profile = {
      id: userId,
      email: seedMeta?.email ?? (isLocalDemoUser ? 'elena.vance@pennywise.app' : ''),
      fullName: seedMeta?.fullName ?? (isLocalDemoUser ? 'Elena Vance' : 'PennyWise Member'),
      avatarUrl: isLocalDemoUser
        ? seedMeta?.avatarUrl ?? '/src/assets/images/pennywise_user_avatar_1797293926336.jpg'
        : seedMeta?.avatarUrl ?? null,
      currency: cachedCurrency ?? 'USD',
      emailVerified: seedMeta?.emailVerified ?? true,
      provider: seedMeta?.provider ?? (isLocalDemoUser ? 'local' : 'email'),
      createdAt: now,
      updatedAt: now,
    };
    await putInStore('profiles', profile);
  } else if (seedMeta) {
    const hasCustomName = Boolean(profile.fullName && profile.fullName !== 'PennyWise Member');
    const updatedProfile: UserProfile = {
      ...profile,
      email: seedMeta.email || profile.email,
      fullName: hasCustomName ? profile.fullName : seedMeta.fullName || profile.fullName,
      avatarUrl: profile.avatarUrl ?? (seedMeta.avatarUrl !== undefined ? seedMeta.avatarUrl : null),
      provider: seedMeta.provider ?? profile.provider,
      emailVerified: seedMeta.emailVerified ?? profile.emailVerified,
      updatedAt: now,
    };
    await putInStore('profiles', updatedProfile);
    profile = updatedProfile;
  }

  const allSettings = await getAllFromStore<UserSettings>('settings');
  if (!allSettings.some((s) => s.userId === userId)) {
    const defaultSettings: UserSettings = {
      userId,
      theme: 'system',
      currency: cachedCurrency ?? profile.currency,
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      budgetAlertsEnabled: true,
      lastAutoBackupAt: null,
      updatedAt: now,
    };
    await putInStore('settings', defaultSettings);
  }

  // Clean up any legacy auto-seeded demo records that were previously inserted for authenticated users
  if (!isLocalDemoUser) {
    const [existingTxs, existingBuds] = await Promise.all([
      getAllFromStore<Transaction>('transactions'),
      getAllFromStore<Budget>('budgets'),
    ]);
    for (const tx of existingTxs) {
      if (tx.userId === userId && tx.clientMutationId?.startsWith(`seed-${userId}-`)) {
        await deleteFromStore('transactions', tx.id);
      }
    }
    for (const bud of existingBuds) {
      if (
        bud.userId === userId &&
        (bud.id === `${userId}-bud-overall` ||
          bud.id === `${userId}-bud-groceries` ||
          bud.id === `${userId}-bud-dining`)
      ) {
        await deleteFromStore('budgets', bud.id);
      }
    }
  }

  // Repair any legacy non-UUID IDs (e.g. `${userId}-cat-1`) in categories, transactions, budgets, and sync queue
  if (!isLocalDemoUser) {
    await repairNonUuidIdsForUser(userId);
  }

  const allCategories = await getAllFromStore<Category>('categories');
  const userCategories = allCategories.filter((c) => c.userId === userId);
  const initializedKey = `pennywise_seeded_${userId}`;

  if (userCategories.length === 0 && !localStorage.getItem(initializedKey)) {
    const cats = buildDefaultCategories(userId);
    await bulkPutInStore('categories', cats);
    if (isLocalDemoUser) {
      const txs = buildStarterTransactions(userId, cats, profile.currency);
      const buds = buildStarterBudgets(userId, cats);
      await bulkPutInStore('transactions', txs);
      await bulkPutInStore('budgets', buds);
    }
    localStorage.setItem(initializedKey, '1');
  }

  return profile;
}

export async function repairNonUuidIdsForUser(userId: string): Promise<void> {
  const [cats, txs, buds, queue] = await Promise.all([
    getAllFromStore<Category>('categories'),
    getAllFromStore<Transaction>('transactions'),
    getAllFromStore<Budget>('budgets'),
    getAllFromStore<SyncQueueItem>('sync_queue'),
  ]);

  const catIdMap = new Map<string, string>();
  const txIdMap = new Map<string, string>();
  const budIdMap = new Map<string, string>();

  for (const c of cats.filter((x) => x.userId === userId)) {
    if (!isValidUuid(c.id)) {
      const newId = crypto.randomUUID();
      catIdMap.set(c.id, newId);
      await putInStore('categories', { ...c, id: newId });
      await deleteFromStore('categories', c.id);
    }
  }

  for (const t of txs.filter((x) => x.userId === userId)) {
    const mappedCatId =
      t.categoryId && catIdMap.has(t.categoryId)
        ? catIdMap.get(t.categoryId)!
        : t.categoryId && !isValidUuid(t.categoryId)
        ? null
        : t.categoryId;

    if (!isValidUuid(t.id)) {
      const newId = crypto.randomUUID();
      txIdMap.set(t.id, newId);
      await putInStore('transactions', { ...t, id: newId, categoryId: mappedCatId });
      await deleteFromStore('transactions', t.id);
    } else if (mappedCatId !== t.categoryId) {
      await putInStore('transactions', { ...t, categoryId: mappedCatId });
    }
  }

  for (const b of buds.filter((x) => x.userId === userId)) {
    const mappedCatId =
      b.categoryId && catIdMap.has(b.categoryId)
        ? catIdMap.get(b.categoryId)!
        : b.categoryId && !isValidUuid(b.categoryId)
        ? null
        : b.categoryId;

    if (!isValidUuid(b.id)) {
      const newId = crypto.randomUUID();
      budIdMap.set(b.id, newId);
      await putInStore('budgets', { ...b, id: newId, categoryId: mappedCatId });
      await deleteFromStore('budgets', b.id);
    } else if (mappedCatId !== b.categoryId) {
      await putInStore('budgets', { ...b, categoryId: mappedCatId });
    }
  }

  for (const q of queue) {
    const payload = { ...(q.payload ?? {}) };
    const payloadUserId = payload.userId as string | undefined;
    if (payloadUserId && payloadUserId !== userId) continue;

    let changed = false;
    let nextEntityId = q.entityId;

    if (q.entity === 'category' && catIdMap.has(q.entityId)) {
      nextEntityId = catIdMap.get(q.entityId)!;
      payload.id = nextEntityId;
      changed = true;
    } else if (q.entity === 'transaction') {
      if (txIdMap.has(q.entityId)) {
        nextEntityId = txIdMap.get(q.entityId)!;
        payload.id = nextEntityId;
        changed = true;
      }
      const pCat = payload.categoryId as string | null | undefined;
      if (pCat && catIdMap.has(pCat)) {
        payload.categoryId = catIdMap.get(pCat)!;
        changed = true;
      } else if (pCat && !isValidUuid(pCat)) {
        payload.categoryId = null;
        changed = true;
      }
    } else if (q.entity === 'budget') {
      if (budIdMap.has(q.entityId)) {
        nextEntityId = budIdMap.get(q.entityId)!;
        payload.id = nextEntityId;
        changed = true;
      }
      const pCat = payload.categoryId as string | null | undefined;
      if (pCat && catIdMap.has(pCat)) {
        payload.categoryId = catIdMap.get(pCat)!;
        changed = true;
      } else if (pCat && !isValidUuid(pCat)) {
        payload.categoryId = null;
        changed = true;
      }
    }

    if (changed) {
      await putInStore('sync_queue', {
        ...q,
        entityId: nextEntityId,
        payload,
      });
    }
  }
}

export const localDb = {
  async getProfile(userId: string): Promise<UserProfile | null> {
    const items = await getAllFromStore<UserProfile>('profiles');
    return items.find((p) => p.id === userId) ?? null;
  },

  async saveProfile(profile: UserProfile): Promise<void> {
    await putInStore('profiles', { ...profile, updatedAt: new Date().toISOString() });
  },

  async getSettings(userId: string): Promise<UserSettings> {
    const items = await getAllFromStore<UserSettings>('settings');
    const existing = items.find((s) => s.userId === userId);
    if (existing) return existing;
    const fallback: UserSettings = {
      userId,
      theme: 'system',
      currency: 'USD',
      autoBackupEnabled: false,
      autoBackupFrequency: 'weekly',
      budgetAlertsEnabled: true,
      lastAutoBackupAt: null,
      updatedAt: new Date().toISOString(),
    };
    await putInStore('settings', fallback);
    return fallback;
  },

  async saveSettings(settings: UserSettings): Promise<void> {
    await putInStore('settings', { ...settings, updatedAt: new Date().toISOString() });
  },

  async getCategories(userId: string): Promise<Category[]> {
    const items = await getAllFromStore<Category>('categories');
    return items
      .filter((c) => c.userId === userId)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async saveCategory(category: Category): Promise<void> {
    await putInStore('categories', category);
  },

  async deleteCategory(categoryId: string): Promise<void> {
    await deleteFromStore('categories', categoryId);
  },

  async getTransactions(userId: string): Promise<Transaction[]> {
    const items = await getAllFromStore<Transaction>('transactions');
    return items
      .filter((t) => t.userId === userId && !t.isDeleted)
      .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
  },

  async getAllTransactionsRaw(userId: string): Promise<Transaction[]> {
    const items = await getAllFromStore<Transaction>('transactions');
    return items.filter((t) => t.userId === userId);
  },

  async saveTransaction(transaction: Transaction): Promise<void> {
    await putInStore('transactions', transaction);
  },

  async bulkSaveTransactions(transactions: Transaction[]): Promise<void> {
    await bulkPutInStore('transactions', transactions);
  },

  async softDeleteTransaction(transactionId: string): Promise<void> {
    const items = await getAllFromStore<Transaction>('transactions');
    const existing = items.find((t) => t.id === transactionId);
    if (!existing) return;
    await putInStore('transactions', {
      ...existing,
      isDeleted: true,
      syncState: 'pending',
      updatedAt: new Date().toISOString(),
    });
  },

  async getBudgets(userId: string): Promise<Budget[]> {
    const items = await getAllFromStore<Budget>('budgets');
    return items
      .filter((b) => b.userId === userId && b.isActive)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async saveBudget(budget: Budget): Promise<void> {
    await putInStore('budgets', budget);
  },

  async deleteBudget(budgetId: string): Promise<void> {
    await deleteFromStore('budgets', budgetId);
  },

  async getBackupLogs(userId: string): Promise<BackupLog[]> {
    const items = await getAllFromStore<BackupLog>('backup_logs');
    return items
      .filter((l) => l.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async saveBackupLog(log: BackupLog): Promise<void> {
    await putInStore('backup_logs', log);
  },

  async getSyncQueue(): Promise<SyncQueueItem[]> {
    const items = await getAllFromStore<SyncQueueItem>('sync_queue');
    return items.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  },

  async enqueueSync(item: SyncQueueItem): Promise<void> {
    // Duplicate prevention: deduplicate by clientMutationId
    const existing = await this.getSyncQueue();
    const dup = existing.find((q) => q.clientMutationId === item.clientMutationId);
    if (dup) {
      await putInStore('sync_queue', { ...dup, payload: item.payload, operation: item.operation });
      return;
    }
    await putInStore('sync_queue', item);
  },

  async removeSyncItem(id: string): Promise<void> {
    await deleteFromStore('sync_queue', id);
  },

  async updateSyncItem(item: SyncQueueItem): Promise<void> {
    await putInStore('sync_queue', item);
  },

  async remapCategoryId(userId: string, oldCategoryId: string, newCategoryId: string): Promise<void> {
    if (oldCategoryId === newCategoryId) return;
    const [cats, txs, buds, queue] = await Promise.all([
      getAllFromStore<Category>('categories'),
      getAllFromStore<Transaction>('transactions'),
      getAllFromStore<Budget>('budgets'),
      getAllFromStore<SyncQueueItem>('sync_queue'),
    ]);

    const oldCat = cats.find((c) => c.id === oldCategoryId && c.userId === userId);
    if (oldCat) {
      await putInStore('categories', { ...oldCat, id: newCategoryId });
      await deleteFromStore('categories', oldCategoryId);
    }

    for (const t of txs) {
      if (t.userId === userId && t.categoryId === oldCategoryId) {
        await putInStore('transactions', { ...t, categoryId: newCategoryId });
      }
    }

    for (const b of buds) {
      if (b.userId === userId && b.categoryId === oldCategoryId) {
        await putInStore('budgets', { ...b, categoryId: newCategoryId });
      }
    }

    for (const q of queue) {
      const payload = { ...(q.payload ?? {}) };
      let changed = false;
      let nextEntityId = q.entityId;

      if (q.entity === 'category' && q.entityId === oldCategoryId) {
        nextEntityId = newCategoryId;
        payload.id = newCategoryId;
        changed = true;
      }
      if ((q.entity === 'transaction' || q.entity === 'budget') && payload.categoryId === oldCategoryId) {
        payload.categoryId = newCategoryId;
        changed = true;
      }

      if (changed) {
        await putInStore('sync_queue', { ...q, entityId: nextEntityId, payload });
      }
    }
  },

  async replaceUserLedgerData(
    userId: string,
    data: { categories: Category[]; transactions: Transaction[]; budgets: Budget[] }
  ): Promise<void> {
    const [existingCats, existingTxs, existingBuds] = await Promise.all([
      getAllFromStore<Category>('categories'),
      getAllFromStore<Transaction>('transactions'),
      getAllFromStore<Budget>('budgets'),
    ]);

    for (const c of existingCats.filter((x) => x.userId === userId)) {
      await deleteFromStore('categories', c.id);
    }
    for (const t of existingTxs.filter((x) => x.userId === userId)) {
      await deleteFromStore('transactions', t.id);
    }
    for (const b of existingBuds.filter((x) => x.userId === userId)) {
      await deleteFromStore('budgets', b.id);
    }

    await bulkPutInStore('categories', data.categories);
    await bulkPutInStore('transactions', data.transactions);
    await bulkPutInStore('budgets', data.budgets);
  },

  async clearAllUserData(userId: string): Promise<void> {
    const [cats, txs, buds, logs, queue] = await Promise.all([
      getAllFromStore<Category>('categories'),
      getAllFromStore<Transaction>('transactions'),
      getAllFromStore<Budget>('budgets'),
      getAllFromStore<BackupLog>('backup_logs'),
      getAllFromStore<SyncQueueItem>('sync_queue'),
    ]);

    for (const c of cats.filter((x) => x.userId === userId)) await deleteFromStore('categories', c.id);
    for (const t of txs.filter((x) => x.userId === userId)) await deleteFromStore('transactions', t.id);
    for (const b of buds.filter((x) => x.userId === userId)) await deleteFromStore('budgets', b.id);
    for (const l of logs.filter((x) => x.userId === userId)) await deleteFromStore('backup_logs', l.id);
    for (const q of queue) await deleteFromStore('sync_queue', q.id);

    await deleteFromStore('settings', userId);
    await deleteFromStore('profiles', userId);
    localStorage.removeItem(`pennywise_seeded_${userId}`);
    localStorage.removeItem(`pennywise_currency_${userId}`);
  },
};
