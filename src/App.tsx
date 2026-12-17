import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AuthModal, type AuthModalMode } from './components/AuthModal';
import { BrandLogo } from './components/BrandLogo';
import { TransactionModal } from './components/TransactionModal';
import { usePennyWiseData } from './hooks/usePennyWiseData';
import {
  getSupabaseClient,
  initSupabaseFromRuntimeConfig,
  isSupabaseConfigured,
} from './lib/supabase';
import { BudgetsScreen } from './screens/BudgetsScreen';
import { HomeScreen } from './screens/HomeScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { StatisticsScreen } from './screens/StatisticsScreen';
import { TransactionsScreen } from './screens/TransactionsScreen';
import { DEFAULT_LOCAL_USER_ID, ensureUserInitialized } from './services/localDb';
import { flushSyncQueue, pullFromSupabase } from './services/syncEngine';
import { useAppStore } from './stores/useAppStore';
import { computeBudgetAlerts } from './utils/calculations';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30,
      retry: 1,
    },
  },
});

function PennyWiseWorkspace() {
  const activeTab = useAppStore((s) => s.activeTab);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const userId = useAppStore((s) => s.userId);
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);
  const setUserSession = useAppStore((s) => s.setUserSession);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const setBrowserOnline = useAppStore((s) => s.setBrowserOnline);
  const transactionModalOpen = useAppStore((s) => s.transactionModalOpen);
  const editingTransaction = useAppStore((s) => s.editingTransaction);
  const closeTransactionModal = useAppStore((s) => s.closeTransactionModal);
  const authModalOpen = useAppStore((s) => s.authModalOpen);
  const setAuthModalOpen = useAppStore((s) => s.setAuthModalOpen);
  const setSupabaseConnected = useAppStore((s) => s.setSupabaseConnected);
  const toasts = useAppStore((s) => s.toasts);
  const pushToast = useAppStore((s) => s.pushToast);
  const removeToast = useAppStore((s) => s.removeToast);

  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');
  const [authChecking, setAuthChecking] = useState(true);
  const [prefersDark, setPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  const {
    isLoading,
    isError,
    profile,
    settings,
    categories,
    transactions,
    budgets,
    backupLogs,
    syncQueue,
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
  } = usePennyWiseData();

  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  const invalidateAllRef = useRef(invalidateAll);
  const pushToastRef = useRef(pushToast);
  invalidateAllRef.current = invalidateAll;
  pushToastRef.current = pushToast;

  // Track OS color scheme & apply light/dark class + colorScheme cleanly on <html>
  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    setPrefersDark(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
  }, [isDark]);

  const handleToggleTheme = () => {
    const next = isDark ? 'light' : 'dark';
    setTheme(next);
    if (isAuthenticated) {
      void updateSettings.mutateAsync({ theme: next }).catch(() => undefined);
    }
  };

  // Listen to browser online/offline transitions and auto-flush queue on reconnect
  useEffect(() => {
    const handleOnline = () => {
      setBrowserOnline(true);
      if (!isAuthenticated || userId === DEFAULT_LOCAL_USER_ID) return;
      void flushSyncQueue(userId, true).then(async (res) => {
        if (res.syncedCount > 0) {
          pushToast('success', `Synced ${res.syncedCount} queued change(s) to cloud.`);
          await pullFromSupabase(userId);
          void invalidateAll();
        } else if (res.failedCount > 0 && res.lastError) {
          pushToast('error', `Cloud sync failed: ${res.lastError}`);
          void invalidateAll();
        }
      });
    };
    const handleOffline = () => setBrowserOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [userId, isAuthenticated, setBrowserOnline, pushToast, invalidateAll]);

  // Auto-flush untouched queued mutations when coming back online
  useEffect(() => {
    const hasFreshPending = syncQueue.some((q) => q.attempts === 0);
    if (isAuthenticated && userId !== DEFAULT_LOCAL_USER_ID && isOnline && hasFreshPending) {
      void flushSyncQueue(userId, true).then((res) => {
        if (res.syncedCount > 0) {
          pushToast('success', `Synced ${res.syncedCount} queued change(s) to cloud.`);
          void invalidateAll();
        } else if (res.failedCount > 0 && res.lastError) {
          pushToast('error', `Cloud sync failed: ${res.lastError}`);
          void invalidateAll();
        }
      });
    }
  }, [isAuthenticated, isOnline, syncQueue, userId, pushToast, invalidateAll]);

  // Bootstrap runtime Supabase config and subscribe to Auth + PASSWORD_RECOVERY events
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    void initSupabaseFromRuntimeConfig()
      .then(async (configured) => {
        setSupabaseConnected(configured);
        const supabase = getSupabaseClient();
        if (!configured || !supabase) {
          const loggedOutLocally = localStorage.getItem('pennywise_logged_out') === '1';
          if (loggedOutLocally) {
            setUserSession(DEFAULT_LOCAL_USER_ID, false);
          } else {
            await ensureUserInitialized(DEFAULT_LOCAL_USER_ID);
            setUserSession(DEFAULT_LOCAL_USER_ID, true);
          }
          return;
        }

        const isRecoveryUrl =
          window.location.hash.includes('type=recovery') ||
          window.location.pathname.includes('reset-password');

        const searchParams = new URLSearchParams(window.location.search);
        const authCode = searchParams.get('code');
        if (authCode) {
          await supabase.auth.exchangeCodeForSession(authCode).catch(() => undefined);
          window.history.replaceState({}, document.title, window.location.pathname);
        }

        const syncUserSession = async (sessionUser: {
          id: string;
          email?: string;
          email_confirmed_at?: string | null;
          user_metadata?: Record<string, unknown>;
          app_metadata?: Record<string, unknown>;
        }) => {
          const meta = sessionUser.user_metadata ?? {};
          const appProvider = sessionUser.app_metadata?.provider;
          const provider =
            appProvider === 'google' || appProvider === 'apple' || appProvider === 'facebook'
              ? appProvider
              : 'email';
          await ensureUserInitialized(sessionUser.id, {
            email: sessionUser.email ?? '',
            fullName:
              (meta.full_name as string) ||
              (meta.name as string) ||
              sessionUser.email?.split('@')[0] ||
              'PennyWise Member',
            avatarUrl: (meta.avatar_url as string) || (meta.picture as string) || null,
            provider,
            emailVerified: Boolean(sessionUser.email_confirmed_at || provider !== 'email'),
          });

          // Flush pending local mutations BEFORE pulling from Supabase so local work is uploaded first
          const flushRes = await flushSyncQueue(sessionUser.id, navigator.onLine);
          if (flushRes.syncedCount > 0) {
            pushToastRef.current('success', `Synced ${flushRes.syncedCount} pending change(s) to cloud.`);
          } else if (flushRes.failedCount > 0 && flushRes.lastError) {
            pushToastRef.current('error', `Cloud sync issue: ${flushRes.lastError}`);
          }

          await pullFromSupabase(sessionUser.id);
          localStorage.removeItem('pennywise_logged_out');
          setUserSession(sessionUser.id, true);
          await invalidateAllRef.current();
        };

        const { data } = await supabase.auth.getSession();
        if (data.session?.user) {
          await syncUserSession(data.session.user);

          if (isRecoveryUrl) {
            setAuthModalMode('update-password');
            setAuthModalOpen(true);
          }
        } else {
          setUserSession(DEFAULT_LOCAL_USER_ID, false);
        }

        const { data: subscription } = supabase.auth.onAuthStateChange(async (event, session) => {
          if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
            return;
          }
          if (event === 'SIGNED_OUT') {
            setAuthModalOpen(false);
            setActiveTab('home');
            setUserSession(DEFAULT_LOCAL_USER_ID, false);
            return;
          }
          if (event === 'PASSWORD_RECOVERY') {
            setAuthModalMode('update-password');
            setAuthModalOpen(true);
          }
          if (session?.user) {
            await syncUserSession(session.user);
          }
        });

        unsubscribe = () => subscription.subscription.unsubscribe();
      })
      .finally(() => {
        setAuthChecking(false);
      });

    return () => {
      unsubscribe?.();
    };
  }, [setUserSession, setActiveTab, setSupabaseConnected, setAuthModalOpen]);

  const currency = settings?.currency ?? profile?.currency ?? 'USD';
  const budgetAlertsEnabled = settings?.budgetAlertsEnabled ?? true;

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#060D1A]">
        <div className="text-center space-y-3">
          <div className="inline-flex animate-pulse">
            <BrandLogo size={44} />
          </div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Securing PennyWise session...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <AuthModal
          open
          variant="page"
          isDark={isDark}
          onToggleTheme={handleToggleTheme}
          initialMode={authModalMode}
          onClose={() => setAuthModalMode('signin')}
          onAuthComplete={invalidateAll}
        />
        {toasts.length > 0 && (
          <div
            aria-live="polite"
            className="fixed bottom-6 right-4 sm:right-6 z-50 flex flex-col gap-2 max-w-sm"
          >
            {toasts.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => removeToast(t.id)}
                title="Click to dismiss"
                className={`px-4 py-3 rounded-xl text-xs font-medium shadow-lg border text-left ${
                  t.tone === 'error'
                    ? 'bg-rose-600 text-white border-rose-700'
                    : t.tone === 'success'
                    ? 'bg-[#0B162C] text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900 text-slate-100 border-slate-700'
                }`}
              >
                {t.text}
              </button>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <AppShell
      isOnline={isOnline}
      pendingSyncCount={syncQueue.length}
      isDark={isDark}
      onToggleTheme={handleToggleTheme}
    >
      {isLoading ? (
        <div className="space-y-4 animate-pulse">
          <div className="h-44 rounded-3xl bg-slate-200 dark:bg-slate-800" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800" />
            <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800" />
          </div>
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-6 text-center space-y-3">
          <p className="text-sm font-medium text-rose-800 dark:text-rose-200">
            Unable to load local ledger database.
          </p>
          <button
            type="button"
            onClick={() => void invalidateAll()}
            className="min-h-[44px] px-4 rounded-xl bg-rose-600 text-white text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {activeTab === 'home' && (
            <HomeScreen
              transactions={transactions}
              categories={categories}
              budgets={budgets}
              currency={currency}
              budgetAlertsEnabled={budgetAlertsEnabled}
            />
          )}

          {activeTab === 'transactions' && (
            <TransactionsScreen
              transactions={transactions}
              categories={categories}
              currency={currency}
              userName={profile?.fullName ?? 'PennyWise User'}
              isDeleting={deleteTransaction.isPending || deleteTransactions.isPending}
              onDelete={async (tx) => {
                await deleteTransaction.mutateAsync(tx);
              }}
              onDeleteMany={async (txs) => {
                await deleteTransactions.mutateAsync(txs);
              }}
            />
          )}

          {activeTab === 'statistics' && (
            <StatisticsScreen
              transactions={transactions}
              categories={categories}
              currency={currency}
              userName={profile?.fullName ?? 'PennyWise User'}
            />
          )}

          {activeTab === 'budgets' && (
            <BudgetsScreen
              budgets={budgets}
              categories={categories}
              transactions={transactions}
              currency={currency}
              budgetAlertsEnabled={budgetAlertsEnabled}
              isSavingBudget={upsertBudget.isPending}
              isSavingCategory={upsertCategory.isPending}
              onSaveBudget={async (values, existingId) => {
                await upsertBudget.mutateAsync({ values, existingId });
                pushToast('success', existingId ? 'Budget updated.' : 'Budget created.');
              }}
              onDeleteBudget={async (budgetId) => {
                await removeBudget.mutateAsync(budgetId);
              }}
              onSaveCategory={async (values, existingId) => {
                await upsertCategory.mutateAsync({ values, existingId });
                pushToast('success', existingId ? 'Category updated.' : 'Category created.');
              }}
              onDeleteCategory={async (categoryId) => {
                await removeCategory.mutateAsync(categoryId);
              }}
              onToggleAlerts={async (enabled) => {
                await updateSettings.mutateAsync({ budgetAlertsEnabled: enabled });
              }}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileScreen
              profile={profile}
              settings={settings}
              transactions={transactions}
              categories={categories}
              backupLogs={backupLogs}
              syncQueue={syncQueue}
              isOnline={isOnline}
              isSyncing={syncNow.isPending}
              onUpdateProfile={(patch) => updateProfile.mutateAsync(patch)}
              onUpdateSettings={(patch) => updateSettings.mutateAsync(patch)}
              onSyncNow={() => syncNow.mutateAsync()}
              onRefreshAll={invalidateAll}
            />
          )}
        </>
      )}

      <TransactionModal
        open={transactionModalOpen}
        editing={editingTransaction}
        categories={categories}
        currency={currency}
        isSaving={upsertTransaction.isPending}
        onClose={closeTransactionModal}
        onSave={async (values, existing) => {
          const saved = await upsertTransaction.mutateAsync({
            values,
            existingId: existing?.id,
            existingMutationId: existing?.clientMutationId,
          });
          pushToast(
            'success',
            isOnline
              ? existing
                ? 'Transaction updated.'
                : 'Transaction saved.'
              : 'Saved offline and added to sync queue.'
          );

          // Check if any budget crossed threshold after saving an expense
          if (saved.type === 'expense' && budgetAlertsEnabled) {
            const nextAlerts = computeBudgetAlerts(
              budgets,
              [saved, ...transactions.filter((t) => t.id !== saved.id)],
              categories,
              true
            );
            if (nextAlerts[0]) {
              const top = nextAlerts[0];
              if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                new Notification(`PennyWise: ${top.budgetName}`, {
                  body: `Reached ${top.percentage.toFixed(0)}% of your budget limit.`,
                });
              }
            }
          }
        }}
      />

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthModalMode('signin');
        }}
        onAuthComplete={invalidateAll}
      />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 flex flex-col gap-2 max-w-sm"
        >
          {toasts.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => removeToast(t.id)}
              title="Click to dismiss"
              className={`px-4 py-3 rounded-xl text-xs font-medium shadow-lg border text-left ${
                t.tone === 'error'
                  ? 'bg-rose-600 text-white border-rose-700'
                  : t.tone === 'success'
                  ? 'bg-[#0B162C] text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900 text-slate-100 border-slate-700'
              }`}
            >
              {t.text}
            </button>
          ))}
        </div>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PennyWiseWorkspace />
    </QueryClientProvider>
  );
}
