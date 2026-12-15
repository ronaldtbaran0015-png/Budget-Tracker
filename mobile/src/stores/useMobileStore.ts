import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

interface MobileState {
  session: Session | null;
  themeMode: 'light' | 'dark' | 'system';
  isOnline: boolean;
  currency: string;
  setSession: (session: Session | null) => void;
  setThemeMode: (mode: 'light' | 'dark' | 'system') => void;
  setIsOnline: (online: boolean) => void;
  setCurrency: (currency: string) => void;
}

export const useMobileStore = create<MobileState>((set) => ({
  session: null,
  themeMode: 'system',
  isOnline: true,
  currency: 'USD',
  setSession: (session) => set({ session }),
  setThemeMode: (themeMode) => set({ themeMode }),
  setIsOnline: (isOnline) => set({ isOnline }),
  setCurrency: (currency) => set({ currency }),
}));
