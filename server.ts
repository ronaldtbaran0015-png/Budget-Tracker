import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import 'dotenv/config';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const BACKUP_ROOT = path.resolve(DATA_DIR, 'cloud-backups');
const SCHEDULE_STATE_FILE = path.resolve(DATA_DIR, 'schedule-state.json');

fs.mkdirSync(BACKUP_ROOT, { recursive: true });

interface CloudBackupMeta {
  id: string;
  userId: string;
  backupType: 'cloud_manual' | 'cloud_scheduled';
  status: 'completed';
  storagePath: string;
  fileSizeBytes: number;
  checksumSha256: string;
  recordCounts: {
    categories: number;
    transactions: number;
    budgets: number;
  };
  createdAt: string;
}

interface ScheduleUserConfig {
  userId: string;
  enabled: boolean;
  frequency: 'daily' | 'weekly' | 'monthly';
  lastRunAt: string | null;
  latestSnapshot: Record<string, unknown> | null;
}

function getSupabasePublicEnv(): { url: string; anonKey: string; configured: boolean } {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  const configured = Boolean(
    url &&
      anonKey &&
      !url.includes('YOUR_PROJECT_REF') &&
      !anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  );
  return { url, anonKey, configured };
}

function sanitizeUserId(raw: string): string | null {
  const cleaned = raw.trim();
  if (!/^[a-zA-Z0-9_-]{3,64}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function getUserBackupDir(userId: string): string {
  const dir = path.resolve(BACKUP_ROOT, userId);
  if (!dir.startsWith(BACKUP_ROOT + path.sep)) {
    throw new Error('Invalid user directory path');
  }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function resolveUserFile(userId: string, fileName: string): string {
  if (!/^[a-zA-Z0-9._-]+\.json$/.test(fileName)) {
    throw new Error('Invalid backup filename');
  }
  const userDir = getUserBackupDir(userId);
  const target = path.resolve(userDir, fileName);
  if (!target.startsWith(userDir + path.sep)) {
    throw new Error('Path traversal rejected');
  }
  return target;
}

function computeSha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function readScheduleState(): Record<string, ScheduleUserConfig> {
  try {
    if (!fs.existsSync(SCHEDULE_STATE_FILE)) return {};
    const raw = fs.readFileSync(SCHEDULE_STATE_FILE, 'utf8');
    return JSON.parse(raw) as Record<string, ScheduleUserConfig>;
  } catch {
    return {};
  }
}

function writeScheduleState(state: Record<string, ScheduleUserConfig>): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(SCHEDULE_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
}

function saveCloudBackup(
  userId: string,
  backupType: 'cloud_manual' | 'cloud_scheduled',
  payload: Record<string, unknown>
): CloudBackupMeta {
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const safeStamp = createdAt.replace(/[:.]/g, '-');
  const fileName = `${backupType}-${safeStamp}-${id.slice(0, 8)}.json`;
  const targetFile = resolveUserFile(userId, fileName);

  const enrichedPayload = {
    ...payload,
    schemaVersion: '1.0.0',
    backupType,
    exportedAt: createdAt,
  };
  const serialized = JSON.stringify(enrichedPayload, null, 2);
  const checksumSha256 = computeSha256(serialized);
  const fileSizeBytes = Buffer.byteLength(serialized, 'utf8');

  const categories = Array.isArray(payload.categories) ? payload.categories.length : 0;
  const transactions = Array.isArray(payload.transactions) ? payload.transactions.length : 0;
  const budgets = Array.isArray(payload.budgets) ? payload.budgets.length : 0;

  const meta: CloudBackupMeta = {
    id,
    userId,
    backupType,
    status: 'completed',
    storagePath: `${userId}/${fileName}`,
    fileSizeBytes,
    checksumSha256,
    recordCounts: { categories, transactions, budgets },
    createdAt,
  };

  fs.writeFileSync(targetFile, JSON.stringify({ meta, payload: enrichedPayload }, null, 2), 'utf8');
  return meta;
}

function listUserBackups(userId: string): CloudBackupMeta[] {
  const userDir = getUserBackupDir(userId);
  const files = fs.readdirSync(userDir).filter((f) => f.endsWith('.json'));
  const items: CloudBackupMeta[] = [];

  for (const file of files) {
    try {
      const fullPath = resolveUserFile(userId, file);
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as { meta?: CloudBackupMeta };
      if (parsed.meta) {
        items.push(parsed.meta);
      }
    } catch {
      // Skip malformed backup file
    }
  }

  return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

async function resolveAuthenticatedUserId(req: Request): Promise<string | null> {
  const supa = getSupabasePublicEnv();
  const authHeader = req.header('authorization');

  if (supa.configured && authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    try {
      const verifyRes = await fetch(`${supa.url}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: supa.anonKey,
        },
      });
      if (!verifyRes.ok) return null;
      const userData = (await verifyRes.json()) as { id?: string };
      return userData.id ? sanitizeUserId(userData.id) : null;
    } catch {
      return null;
    }
  }

  if (supa.configured) {
    // Reject unauthenticated header spoofing when Supabase is active
    return null;
  }

  const headerUser = req.header('x-pennywise-user');
  if (!headerUser) return null;
  return sanitizeUserId(headerUser);
}

function isDue(frequency: 'daily' | 'weekly' | 'monthly', lastRunAt: string | null): boolean {
  if (!lastRunAt) return true;
  const elapsedMs = Date.now() - new Date(lastRunAt).getTime();
  const hours = elapsedMs / (1000 * 60 * 60);
  if (frequency === 'daily') return hours >= 24;
  if (frequency === 'weekly') return hours >= 24 * 7;
  return hours >= 24 * 30;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/config', (_req: Request, res: Response) => {
    const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
    const supabaseAnonKey = (
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
    ).trim();
    const appUrl = (process.env.APP_URL || '').trim();

    const configured = Boolean(
      supabaseUrl &&
        supabaseAnonKey &&
        !supabaseUrl.includes('YOUR_PROJECT_REF') &&
        !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY')
    );

    res.json({
      supabaseUrl: configured ? supabaseUrl : '',
      supabaseAnonKey: configured ? supabaseAnonKey : '',
      appUrl,
      isSupabaseConfigured: configured,
    });
  });

  app.get('/auth/callback', (_req: Request, res: Response) => {
    const expectedOrigin = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const safeOrigin = JSON.stringify(expectedOrigin).replace(/</g, '\\u003c');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>PennyWise Sign-In</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#0B162C;color:#F8FAFC;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <div>
      <p style="font-size:16px;font-weight:600;margin:0 0 8px;">Completing sign-in...</p>
      <p style="font-size:13px;color:#94A3B8;margin:0;">You can close this window if it does not close automatically.</p>
    </div>
    <script>
      (function () {
        var targetOrigin = ${safeOrigin} || window.location.origin;
        var payload = {
          type: 'PENNYWISE_OAUTH_CALLBACK',
          hash: window.location.hash || '',
          search: window.location.search || ''
        };
        var deliveredToOpener = false;

        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var bc = new BroadcastChannel('pennywise_oauth');
            bc.postMessage(payload);
            bc.close();
          }
        } catch (e) {}

        try {
          localStorage.setItem(
            'pennywise_oauth_result',
            JSON.stringify({ type: payload.type, hash: payload.hash, search: payload.search, ts: Date.now() })
          );
        } catch (e) {}

        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(payload, targetOrigin);
            deliveredToOpener = true;
          } catch (e) {
            try {
              window.opener.postMessage(payload, window.location.origin);
              deliveredToOpener = true;
            } catch (e2) {}
          }
        }

        if (deliveredToOpener || window.name === 'pennywise_oauth_popup') {
          window.close();
        } else {
          window.location.replace('/' + (window.location.search || '') + (window.location.hash || ''));
        }
      })();
    </script>
  </body>
</html>`);
  });

  // List cloud backups for current user
  app.get('/api/backups/cloud', async (req: Request, res: Response) => {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    try {
      const backups = listUserBackups(userId);
      const schedule = readScheduleState()[userId] ?? null;
      res.json({
        backups,
        schedule: schedule
          ? {
              enabled: schedule.enabled,
              frequency: schedule.frequency,
              lastRunAt: schedule.lastRunAt,
            }
          : null,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list backups' });
    }
  });

  // Create manual cloud backup
  app.post('/api/backups/cloud', async (req: Request, res: Response) => {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const body = req.body as { payload?: Record<string, unknown> };
    if (!body?.payload || typeof body.payload !== 'object') {
      res.status(400).json({ error: 'Invalid backup payload' });
      return;
    }

    try {
      const meta = saveCloudBackup(userId, 'cloud_manual', body.payload);
      const state = readScheduleState();
      if (state[userId]) {
        state[userId].latestSnapshot = body.payload;
        writeScheduleState(state);
      }
      res.status(201).json({ backup: meta });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Backup save failed' });
    }
  });

  // Download a specific cloud backup payload for restore
  app.get('/api/backups/cloud/:backupId', async (req: Request, res: Response) => {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const backupId = String(req.params.backupId ?? '');
    if (!/^[a-zA-Z0-9-]{8,64}$/.test(backupId)) {
      res.status(400).json({ error: 'Invalid backup identifier' });
      return;
    }

    try {
      const backups = listUserBackups(userId);
      const target = backups.find((b) => b.id === backupId);
      if (!target) {
        res.status(404).json({ error: 'Cloud backup not found' });
        return;
      }
      const fileName = target.storagePath.split('/')[1] ?? '';
      const fullPath = resolveUserFile(userId, fileName);
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as {
        meta: CloudBackupMeta;
        payload: Record<string, unknown>;
      };
      res.json(parsed);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to read backup' });
    }
  });

  // Delete a specific cloud backup
  app.delete('/api/backups/cloud/:backupId', async (req: Request, res: Response) => {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const backupId = String(req.params.backupId ?? '');
    try {
      const backups = listUserBackups(userId);
      const target = backups.find((b) => b.id === backupId);
      if (!target) {
        res.status(404).json({ error: 'Cloud backup not found' });
        return;
      }
      const fileName = target.storagePath.split('/')[1] ?? '';
      const fullPath = resolveUserFile(userId, fileName);
      fs.unlinkSync(fullPath);
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  // Update scheduled automatic backup preferences + snapshot
  app.post('/api/backups/schedule', async (req: Request, res: Response) => {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const body = req.body as {
      enabled?: boolean;
      frequency?: 'daily' | 'weekly' | 'monthly';
      snapshot?: Record<string, unknown>;
    };

    const frequency = body.frequency === 'daily' || body.frequency === 'monthly' ? body.frequency : 'weekly';
    const state = readScheduleState();
    const existing = state[userId];

    state[userId] = {
      userId,
      enabled: Boolean(body.enabled),
      frequency,
      lastRunAt: existing?.lastRunAt ?? null,
      latestSnapshot: body.snapshot ?? existing?.latestSnapshot ?? null,
    };

    writeScheduleState(state);
    res.json({
      enabled: state[userId].enabled,
      frequency: state[userId].frequency,
      lastRunAt: state[userId].lastRunAt,
    });
  });

  // Run scheduled backup job on demand (or triggered by server interval)
  app.post('/api/backups/run-scheduled', async (req: Request, res: Response) => {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const body = req.body as { snapshot?: Record<string, unknown> };
    const state = readScheduleState();
    const entry = state[userId];
    const snapshot = body.snapshot ?? entry?.latestSnapshot;

    if (!snapshot) {
      res.status(400).json({ error: 'No snapshot available for scheduled backup' });
      return;
    }

    try {
      const meta = saveCloudBackup(userId, 'cloud_scheduled', snapshot);
      state[userId] = {
        userId,
        enabled: entry?.enabled ?? true,
        frequency: entry?.frequency ?? 'weekly',
        lastRunAt: meta.createdAt,
        latestSnapshot: snapshot,
      };
      writeScheduleState(state);
      res.status(201).json({ backup: meta });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Scheduled backup failed' });
    }
  });

  // Delete all cloud backups & schedule data for account deletion
  app.delete('/api/account/data', async (req: Request, res: Response) => {
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    try {
      const userDir = getUserBackupDir(userId);
      if (fs.existsSync(userDir)) {
        fs.rmSync(userDir, { recursive: true, force: true });
      }
      const state = readScheduleState();
      delete state[userId];
      writeScheduleState(state);
      res.json({ cleared: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to wipe cloud data' });
    }
  });

  // Background server-side scheduled automatic backup worker (runs every 15 minutes)
  setInterval(() => {
    const state = readScheduleState();
    let changed = false;
    for (const userId of Object.keys(state)) {
      const cfg = state[userId];
      if (!cfg.enabled || !cfg.latestSnapshot) continue;
      if (!isDue(cfg.frequency, cfg.lastRunAt)) continue;
      try {
        const meta = saveCloudBackup(userId, 'cloud_scheduled', cfg.latestSnapshot);
        cfg.lastRunAt = meta.createdAt;
        changed = true;
      } catch {
        // Keep existing state on transient error
      }
    }
    if (changed) {
      writeScheduleState(state);
    }
  }, 15 * 60 * 1000);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PennyWise server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
