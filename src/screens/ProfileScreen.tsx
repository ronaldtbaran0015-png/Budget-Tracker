import {
  CheckCircle2,
  CloudUpload,
  Download,
  FileSpreadsheet,
  HardDriveUpload,
  LogOut,
  Moon,
  RefreshCw,
  ShieldAlert,
  Sun,
  Trash2,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  buildApiHeaders,
  createManualCloudBackup,
  deleteCloudBackup,
  exportLocalJsonBackup,
  fetchCloudBackupPayload,
  restoreFromBackupPayload,
  syncScheduledBackupPreference,
  triggerScheduledBackupNow,
  validateBackupJson,
} from '../services/backupService';
import { DEFAULT_LOCAL_USER_ID, localDb } from '../services/localDb';
import {
  exportFinancialPdfReport,
  exportTransactionsCsv,
  formatMonthLabel,
  getAvailableMonths,
} from '../services/reportExport';
import type { FlushSyncResult } from '../services/syncEngine';
import { useAppStore } from '../stores/useAppStore';
import type {
  BackupFrequency,
  BackupLog,
  BackupPayload,
  Category,
  CurrencyCode,
  SyncQueueItem,
  ThemePreference,
  Transaction,
  UserProfile,
  UserSettings,
} from '../types/finance';
import { formatBytes, formatDateTime, toMonthKey } from '../utils/format';

const CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'PHP'];

export function ProfileScreen({
  profile,
  settings,
  transactions,
  categories,
  backupLogs,
  syncQueue,
  isOnline,
  onUpdateProfile,
  onUpdateSettings,
  onSyncNow,
  onRefreshAll,
  isSyncing,
}: {
  profile: UserProfile | null;
  settings: UserSettings | null;
  transactions: Transaction[];
  categories: Category[];
  backupLogs: BackupLog[];
  syncQueue: SyncQueueItem[];
  isOnline: boolean;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<unknown>;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<unknown>;
  onSyncNow: () => Promise<FlushSyncResult>;
  onRefreshAll: () => Promise<void>;
  isSyncing: boolean;
}) {
  const userId = useAppStore((s) => s.userId);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const simulateOffline = useAppStore((s) => s.simulateOffline);
  const setSimulateOffline = useAppStore((s) => s.setSimulateOffline);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const setUserSession = useAppStore((s) => s.setUserSession);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const pushToast = useAppStore((s) => s.pushToast);

  const [fullNameInput, setFullNameInput] = useState(profile?.fullName ?? '');
  const [backupBusy, setBackupBusy] = useState(false);
  const [exportPeriod, setExportPeriod] = useState<'all' | string>('all');
  const [restoreStaging, setRestoreStaging] = useState<{
    sourceLabel: string;
    payload: BackupPayload;
  } | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [confirmDeleteAccountOpen, setConfirmDeleteAccountOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [avatarError, setAvatarError] = useState(false);

  const activeCurrency = settings?.currency ?? profile?.currency ?? 'USD';

  const availableMonths = useMemo(() => getAvailableMonths(transactions), [transactions]);

  const exportTransactions = useMemo(() => {
    const sorted = [...transactions].sort(
      (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
    );
    if (exportPeriod === 'all') return sorted;
    return sorted.filter((t) => toMonthKey(new Date(t.occurredAt)) === exportPeriod);
  }, [transactions, exportPeriod]);

  const exportPeriodLabel =
    exportPeriod === 'all' ? 'Full Ledger (All Dates)' : formatMonthLabel(exportPeriod);
  const exportPeriodSlug = exportPeriod === 'all' ? 'full-ledger' : exportPeriod;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFullNameInput(profile?.fullName ?? '');
    setAvatarError(false);
  }, [profile?.fullName, profile?.avatarUrl]);

  const handleSaveProfileName = async () => {
    const trimmed = fullNameInput.trim();
    if (!trimmed) return;
    await onUpdateProfile({ fullName: trimmed });
    pushToast('success', 'Profile updated.');
  };

  const handleThemeChange = async (next: ThemePreference) => {
    setTheme(next);
    await onUpdateSettings({ theme: next });
  };

  const handleCurrencyChange = async (next: CurrencyCode) => {
    await onUpdateSettings({ currency: next });
    await onUpdateProfile({ currency: next });
    pushToast('success', `Display currency set to ${next}.`);
  };

  const handleManualCloudBackup = async () => {
    setBackupBusy(true);
    try {
      const log = await createManualCloudBackup(userId);
      await onRefreshAll();
      pushToast('success', `Cloud backup saved (${formatBytes(log.fileSizeBytes)}).`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Cloud backup failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleLocalExport = async () => {
    setBackupBusy(true);
    try {
      await exportLocalJsonBackup(userId);
      await onRefreshAll();
      pushToast('success', 'Local JSON backup downloaded.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Local export failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleExportCsvReport = () => {
    exportTransactionsCsv({
      transactions: exportTransactions,
      categories,
      periodSlug: exportPeriodSlug,
    });
    pushToast('success', `CSV exported (${exportPeriodLabel}).`);
  };

  const handleExportPdfReport = () => {
    exportFinancialPdfReport({
      transactions: exportTransactions,
      categories,
      currency: activeCurrency,
      periodLabel: exportPeriodLabel,
      periodSlug: exportPeriodSlug,
      userName: profile?.fullName || 'PennyWise Member',
    });
    pushToast('success', `PDF statement exported (${exportPeriodLabel}).`);
  };

  const handleToggleAutoBackup = async (enabled: boolean) => {
    const freq = settings?.autoBackupFrequency ?? 'weekly';
    await onUpdateSettings({ autoBackupEnabled: enabled });
    await syncScheduledBackupPreference(userId, enabled, freq).catch(() => undefined);
    pushToast('info', enabled ? `Automatic ${freq} backups enabled.` : 'Automatic backups paused.');
  };

  const handleFrequencyChange = async (frequency: BackupFrequency) => {
    await onUpdateSettings({ autoBackupFrequency: frequency });
    if (settings?.autoBackupEnabled) {
      await syncScheduledBackupPreference(userId, true, frequency).catch(() => undefined);
    }
    pushToast('info', `Backup cadence set to ${frequency}.`);
  };

  const handleRunScheduledNow = async () => {
    setBackupBusy(true);
    try {
      await triggerScheduledBackupNow(userId);
      await onRefreshAll();
      pushToast('success', 'Scheduled automatic backup job completed.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Scheduled backup job failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleLocalFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const validated = validateBackupJson(text);
      setRestoreMode('merge');
      setRestoreStaging({ sourceLabel: file.name, payload: validated });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Invalid backup file.');
    }
  };

  const handleStageCloudRestore = async (log: BackupLog) => {
    setBackupBusy(true);
    try {
      const payload = await fetchCloudBackupPayload(userId, log);
      setRestoreMode('merge');
      setRestoreStaging({
        sourceLabel: log.storagePath ?? `Cloud snapshot ${formatDateTime(log.createdAt)}`,
        payload,
      });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to load cloud snapshot.');
    } finally {
      setBackupBusy(false);
    }
  };

  const executeRestore = async () => {
    if (!restoreStaging) return;
    setBackupBusy(true);
    try {
      const result = await restoreFromBackupPayload({
        userId,
        payload: restoreStaging.payload,
        mode: restoreMode,
      });
      await onRefreshAll();
      pushToast(
        'success',
        `Restored ${result.transactionsRestored} transactions, ${result.categoriesRestored} categories, and ${result.budgetsRestored} budgets (${restoreMode}).`
      );
      setRestoreStaging(null);
      setConfirmOverwriteOpen(false);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleLogout = async () => {
    const supabase = getSupabaseClient();
    if (supabase && isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    localStorage.setItem('pennywise_logged_out', '1');
    setAuthModalOpen(false);
    setActiveTab('home');
    setUserSession(DEFAULT_LOCAL_USER_ID, false);
    pushToast('info', 'Signed out securely.');
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      pushToast('error', 'Type DELETE to confirm permanent account deletion.');
      return;
    }
    setBackupBusy(true);
    try {
      const apiHeaders = await buildApiHeaders(userId);
      await fetch('/api/account/data', {
        method: 'DELETE',
        headers: apiHeaders,
      }).catch(() => undefined);

      const supabase = getSupabaseClient();
      if (supabase && isSupabaseConfigured) {
        const { error: fnError } = await supabase.functions.invoke('delete-account');
        if (fnError) {
          throw new Error(fnError.message || 'Remote account deletion Edge Function failed');
        }
        await supabase.auth.signOut();
      }
      await localDb.clearAllUserData(userId);
      localStorage.setItem('pennywise_logged_out', '1');
      setConfirmDeleteAccountOpen(false);
      setDeleteConfirmText('');
      setActiveTab('home');
      setUserSession(DEFAULT_LOCAL_USER_ID, false);
      pushToast('info', 'Account and cloud backup data permanently deleted.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
          Profile, Sync &amp; Vault
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Manage your account security, offline sync queue, theme, and cloud/local backups
        </p>
      </div>

      {/* Account & Appearance Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              {profile?.avatarUrl && !avatarError ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.fullName || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-14 h-14 rounded-2xl bg-[#0B162C] text-emerald-300 font-bold text-lg flex items-center justify-center">
                  {(profile?.fullName?.[0] ?? 'P').toUpperCase()}
                </div>
              )}
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {profile?.fullName || 'PennyWise Member'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {profile?.email} ·{' '}
                  {profile?.emailVerified ? 'Verified account' : 'Pending email verification'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
              >
                <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Switch / Auth
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 border border-rose-600 text-xs font-semibold text-white shadow-sm inline-flex items-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Log Out
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Display Name
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  placeholder="Your name"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleSaveProfileName}
                  className="min-h-[44px] px-4 rounded-xl bg-[#0B162C] dark:bg-emerald-600 text-white text-xs font-semibold"
                >
                  Save
                </button>
              </div>
            </div>

            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Primary Currency
              </label>
              <select
                value={settings?.currency ?? profile?.currency ?? 'USD'}
                onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                {CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Appearance & Offline Sync */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Appearance &amp; Offline Sync
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Light / dark theme and offline mutation queue controls
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">Theme</p>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
              {(
                [
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'System', icon: CheckCircle2 },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleThemeChange(item.id)}
                    className={`min-h-[40px] rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                      theme === item.id
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {isOnline ? (
                  <Wifi className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {isOnline ? 'Online · Auto-Sync Active' : 'Offline Mode · Queuing Locally'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {syncQueue.length} pending item{syncQueue.length === 1 ? '' : 's'} in queue
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await onSyncNow();
                    if (res.failedCount > 0) {
                      pushToast('error', res.lastError || `Sync failed for ${res.failedCount} item(s).`);
                    } else if (res.syncedCount > 0) {
                      pushToast('success', `Synced ${res.syncedCount} item(s) to Supabase.`);
                    } else if (res.remainingCount === 0) {
                      pushToast('success', 'All records are up to date in Supabase.');
                    } else {
                      pushToast('info', `${res.remainingCount} item(s) waiting in queue.`);
                    }
                  } catch (err) {
                    pushToast('error', err instanceof Error ? err.message : 'Unable to sync right now.');
                  }
                }}
                disabled={!isOnline || isSyncing}
                className="min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                Sync Now
              </button>
            </div>

            {syncQueue.some((item) => item.lastError) && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                <p className="font-semibold">Cloud Sync Error Detected</p>
                {Array.from(new Set(syncQueue.map((item) => item.lastError).filter(Boolean))).map((errText) => (
                  <p key={errText} className="leading-relaxed break-words">
                    {errText}
                  </p>
                ))}
              </div>
            )}

            <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 cursor-pointer">
              <span className="text-xs text-slate-700 dark:text-slate-300">
                Simulate Offline Mode (test local queue &amp; duplicate prevention)
              </span>
              <input
                type="checkbox"
                checked={simulateOffline}
                onChange={(e) => setSimulateOffline(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Backup & Recovery Vault */}
      <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Backup &amp; Recovery Center
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Create cloud snapshots, export validated JSON files, schedule automatic backups, or restore
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleManualCloudBackup}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0B162C] dark:bg-emerald-600 hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
            >
              <CloudUpload className="w-4 h-4" />
              Cloud Backup Now
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleLocalExport}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export Local JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-emerald-600/40 text-emerald-700 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/40 text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap"
            >
              <HardDriveUpload className="w-4 h-4" />
              Restore from JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleLocalFileSelected}
              className="hidden"
            />
          </div>
        </div>

        {/* Monthly & Full Ledger Reports (CSV / PDF) */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              Monthly &amp; Full Ledger Reports (CSV / PDF)
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Export {exportTransactions.length} transaction{exportTransactions.length === 1 ? '' : 's'} for{' '}
              <span className="font-medium text-slate-700 dark:text-slate-200">{exportPeriodLabel}</span> as a spreadsheet or formatted statement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={exportPeriod}
              onChange={(e) => setExportPeriod(e.target.value)}
              aria-label="Report export period"
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">Full Ledger (All Transactions)</option>
              {availableMonths.map((monthKey) => (
                <option key={monthKey} value={monthKey}>
                  {formatMonthLabel(monthKey)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleExportCsvReport}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportPdfReport}
              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Export PDF
            </button>
          </div>
        </div>

        {/* Scheduled Automatic Backup Controls */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <input
                id="auto-backup-toggle"
                type="checkbox"
                checked={Boolean(settings?.autoBackupEnabled)}
                onChange={(e) => handleToggleAutoBackup(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <label
                htmlFor="auto-backup-toggle"
                className="text-sm font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
              >
                Scheduled Automatic Cloud Backups
              </label>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 pl-6">
              {settings?.lastAutoBackupAt
                ? `Last automated snapshot: ${formatDateTime(settings.lastAutoBackupAt)}`
                : 'Runs server-side on your chosen schedule without exposing service-role keys.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={settings?.autoBackupFrequency ?? 'weekly'}
              onChange={(e) => handleFrequencyChange(e.target.value as BackupFrequency)}
              aria-label="Automatic backup frequency"
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleRunScheduledNow}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Run Job Now
            </button>
          </div>
        </div>

        {/* Staged Restore Preview (Merge vs Replace) */}
        {restoreStaging && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/30 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ready to Restore: {restoreStaging.sourceLabel}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums mt-1">
                  Validated schema v{restoreStaging.payload.schemaVersion} ·{' '}
                  {restoreStaging.payload.transactions.length} transactions ·{' '}
                  {restoreStaging.payload.categories.length} categories ·{' '}
                  {restoreStaging.payload.budgets.length} budgets
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestoreStaging(null)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRestoreMode('merge')}
                className={`p-3.5 rounded-xl border text-left transition-colors ${
                  restoreMode === 'merge'
                    ? 'border-emerald-600 bg-white dark:bg-slate-900'
                    : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/40'
                }`}
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Merge with Existing Data
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Adds missing records from backup while preserving current entries.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setRestoreMode('replace')}
                className={`p-3.5 rounded-xl border text-left transition-colors ${
                  restoreMode === 'replace'
                    ? 'border-rose-500 bg-white dark:bg-slate-900'
                    : 'border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/40'
                }`}
              >
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Replace Existing Data
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Overwrites your current ledger, categories, and budgets with this snapshot.
                </p>
              </button>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => {
                  if (restoreMode === 'replace') {
                    setConfirmOverwriteOpen(true);
                  } else {
                    void executeRestore();
                  }
                }}
                className={`min-h-[44px] px-5 py-2 rounded-xl text-xs font-semibold text-white ${
                  restoreMode === 'replace'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {restoreMode === 'replace' ? 'Continue to Overwrite Confirmation' : 'Apply Merge Restore'}
              </button>
            </div>
          </div>
        )}

        {/* Backup History Table */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Backup History ({backupLogs.length})
          </h3>

          {backupLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No backup snapshots recorded yet. Create a manual cloud backup or export JSON above.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden">
              {backupLogs.map((log) => (
                <div
                  key={log.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs bg-white dark:bg-[#0D1A30]"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {log.backupType === 'cloud_manual'
                        ? 'Manual Cloud Snapshot'
                        : log.backupType === 'cloud_scheduled'
                        ? 'Scheduled Cloud Snapshot'
                        : 'Local JSON Snapshot'}{' '}
                      · <span className="capitalize">{log.status}</span>
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
                      {formatDateTime(log.createdAt)} · {formatBytes(log.fileSizeBytes)} ·{' '}
                      {log.recordCounts.transactions} txns ·{' '}
                      {log.checksumSha256 ? `SHA256:${log.checksumSha256.slice(0, 10)}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {(log.backupType === 'cloud_manual' || log.backupType === 'cloud_scheduled') &&
                      log.status === 'completed' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleStageCloudRestore(log)}
                            className="min-h-[36px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-medium text-slate-700 dark:text-slate-200"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            aria-label="Delete cloud snapshot"
                            onClick={async () => {
                              await deleteCloudBackup(userId, log);
                              await onRefreshAll();
                              pushToast('info', 'Cloud backup deleted.');
                            }}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Danger Zone: Account Deletion */}
      <div className="rounded-2xl bg-white dark:bg-[#0D1A30] border border-rose-200 dark:border-rose-900/60 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Delete Account &amp; Data
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Permanently erases your profile, transactions, budgets, local database, and cloud backup snapshots.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setConfirmDeleteAccountOpen(true)}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          Delete Account
        </button>
      </div>

      {/* Confirmation before overwriting existing data on Replace Restore */}
      <ConfirmDialog
        open={confirmOverwriteOpen}
        title="Overwrite Existing Financial Data?"
        description="Replace mode will permanently erase your current local transactions, custom categories, and budgets before restoring from this snapshot. Export a JSON backup first if you want a safety copy."
        confirmLabel="Overwrite & Restore"
        destructive
        isPending={backupBusy}
        onCancel={() => setConfirmOverwriteOpen(false)}
        onConfirm={executeRestore}
      />

      {/* Account Deletion Typed Safeguard Modal */}
      {confirmDeleteAccountOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Confirm Permanent Account Deletion
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This action cannot be undone. Type <strong>DELETE</strong> below to permanently delete your account and all financial records.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
            />
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteAccountOpen(false);
                  setDeleteConfirmText('');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={backupBusy}
                onClick={handleDeleteAccount}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                {backupBusy ? 'Deleting...' : 'Permanently Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
