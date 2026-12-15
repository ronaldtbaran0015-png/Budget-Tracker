import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const BACKUP_CRON_SECRET = Deno.env.get('BACKUP_CRON_SECRET') ?? '';

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

async function sha256Hex(payload: string): Promise<string> {
  const encoded = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function isDueForBackup(frequency: string, lastRunIso: string | null): boolean {
  if (!lastRunIso) return true;
  const lastRun = new Date(lastRunIso).getTime();
  const elapsedHours = (Date.now() - lastRun) / (1000 * 60 * 60);
  if (frequency === 'daily') return elapsedHours >= 23;
  if (frequency === 'weekly') return elapsedHours >= 24 * 6.5;
  if (frequency === 'monthly') return elapsedHours >= 24 * 28;
  return false;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const providedSecret = req.headers.get('x-cron-secret') ?? '';
  if (!BACKUP_CRON_SECRET || !timingSafeEqual(providedSecret, BACKUP_CRON_SECRET)) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: settingsRows, error: settingsErr } = await admin
    .from('user_settings')
    .select('user_id, auto_backup_frequency, last_auto_backup_at')
    .eq('auto_backup_enabled', true);

  if (settingsErr) {
    return new Response(JSON.stringify({ error: settingsErr.message }), { status: 500 });
  }

  const results: Array<{ userId: string; status: string }> = [];

  for (const row of settingsRows ?? []) {
    if (!isDueForBackup(row.auto_backup_frequency, row.last_auto_backup_at)) {
      continue;
    }

    const userId = row.user_id as string;
    try {
      const [categoriesRes, transactionsRes, budgetsRes, settingsRes] = await Promise.all([
        admin.from('categories').select('*').eq('user_id', userId),
        admin.from('transactions').select('*').eq('user_id', userId).eq('is_deleted', false),
        admin.from('budgets').select('*').eq('user_id', userId),
        admin.from('user_settings').select('*').eq('user_id', userId).single(),
      ]);

      const payloadObj = {
        schemaVersion: '1.0.0',
        exportedAt: new Date().toISOString(),
        backupType: 'cloud_scheduled',
        userId,
        categories: categoriesRes.data ?? [],
        transactions: transactionsRes.data ?? [],
        budgets: budgetsRes.data ?? [],
        settings: settingsRes.data ?? null,
      };

      const serialized = JSON.stringify(payloadObj, null, 2);
      const checksum = await sha256Hex(serialized);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const storagePath = `${userId}/auto-${timestamp}.json`;

      const { error: uploadErr } = await admin.storage
        .from('pennywise-backups')
        .upload(storagePath, serialized, {
          contentType: 'application/json',
          upsert: false,
        });

      if (uploadErr) throw uploadErr;

      await admin.from('backup_logs').insert({
        user_id: userId,
        backup_type: 'cloud_scheduled',
        status: 'completed',
        storage_path: storagePath,
        file_size_bytes: new TextEncoder().encode(serialized).byteLength,
        checksum_sha256: checksum,
        record_counts: {
          categories: payloadObj.categories.length,
          transactions: payloadObj.transactions.length,
          budgets: payloadObj.budgets.length,
        },
      });

      await admin
        .from('user_settings')
        .update({ last_auto_backup_at: new Date().toISOString() })
        .eq('user_id', userId);

      results.push({ userId, status: 'completed' });
    } catch (err) {
      await admin.from('backup_logs').insert({
        user_id: userId,
        backup_type: 'cloud_scheduled',
        status: 'failed',
        error_message: err instanceof Error ? err.message : 'Scheduled backup failed',
      });
      results.push({ userId, status: 'failed' });
    }
  }

  return new Response(JSON.stringify({ processed: results.length, results }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
