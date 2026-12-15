import { create } from 'zustand';
import type { AppTab, ThemePreference, Transaction } from '../types/finance';
import { DEFAULT_LOCAL_USER_ID } from '../services/localDb';

interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface AppState {
  activeTab: AppTab;
  userId: string;
  isAuthenticated: boolean;
  theme: ThemePreference;
  browserOnline: boolean;
  simulateOffline: boolean;
  transactionModalOpen: boolean;
  editingTransaction: Transaction | null;
  authModalOpen: boolean;
  supabaseConnected: boolean;
  dismissedAlertIds: string[];
  toasts: ToastMessage[];

  setActiveTab: (tab: AppTab) => void;
  setUserSession: (userId: string, authenticated: boolean) => void;
  setTheme: (theme: ThemePreference) => void;
  setBrowserOnline: (online: boolean) => void;
  setSimulateOffline: (offline: boolean) => void;
  openAddTransaction: () => void;
  openEditTransaction: (tx: Transaction) => void;
  closeTransactionModal: () => void;
  setAuthModalOpen: (open: boolean) => void;
  setSupabaseConnected: (connected: boolean) => void;
  dismissAlert: (alertId: string) => void;
  pushToast: (tone: ToastMessage['tone'], text: string) => void;
  removeToast: (id: string) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeTab: 'home',
  userId: DEFAULT_LOCAL_USER_ID,
  isAuthenticated: false,
  theme: (localStorage.getItem('pennywise_theme') as ThemePreference) || 'system',
  browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  simulateOffline: false,
  transactionModalOpen: false,
  editingTransaction: null,
  authModalOpen: false,
  supabaseConnected: false,
  dismissedAlertIds: [],
  toasts: [],

  setActiveTab: (activeTab) => set({ activeTab }),
  setUserSession: (userId, isAuthenticated) => set({ userId, isAuthenticated }),
  setTheme: (theme) => {
    localStorage.setItem('pennywise_theme', theme);
    set({ theme });
  },
  setBrowserOnline: (browserOnline) => set({ browserOnline }),
  setSimulateOffline: (simulateOffline) => set({ simulateOffline }),
  openAddTransaction: () => set({ transactionModalOpen: true, editingTransaction: null }),
  openEditTransaction: (tx) => set({ transactionModalOpen: true, editingTransaction: tx }),
  closeTransactionModal: () => set({ transactionModalOpen: false, editingTransaction: null }),
  setAuthModalOpen: (authModalOpen) => set({ authModalOpen }),
  setSupabaseConnected: (supabaseConnected) => set({ supabaseConnected }),
  dismissAlert: (alertId) =>
    set((s) => ({
      dismissedAlertIds: s.dismissedAlertIds.includes(alertId)
        ? s.dismissedAlertIds
        : [...s.dismissedAlertIds, alertId],
    })),
  pushToast: (tone, text) => {
    const id = crypto.randomUUID();
    set((s) => {
      if (s.toasts.some((t) => t.tone === tone && t.text === text)) {
        return s;
      }
      return { toasts: [...s.toasts.slice(-2), { id, tone, text }] };
    });
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },
  removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
