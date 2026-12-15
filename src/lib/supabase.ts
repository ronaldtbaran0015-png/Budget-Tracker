import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let runtimeUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim();
let runtimeAnonKey = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim();
let runtimeAppUrl = '';

function isValidConfig(url: string, key: string): boolean {
  return Boolean(
    url &&
      key &&
      !url.includes('YOUR_PROJECT_REF') &&
      !key.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

export let isSupabaseConfigured = isValidConfig(runtimeUrl, runtimeAnonKey);

let clientInstance: SupabaseClient | null = null;
let initPromise: Promise<boolean> | null = null;

export async function initSupabaseFromRuntimeConfig(): Promise<boolean> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const res = await fetch('/api/config');
      if (res.ok) {
        const data = (await res.json()) as {
          supabaseUrl?: string;
          supabaseAnonKey?: string;
          appUrl?: string;
          isSupabaseConfigured?: boolean;
        };
        if (data.appUrl) {
          runtimeAppUrl = data.appUrl.replace(/\/+$/, '');
        }
        if (data.isSupabaseConfigured && data.supabaseUrl && data.supabaseAnonKey) {
          if (runtimeUrl !== data.supabaseUrl || runtimeAnonKey !== data.supabaseAnonKey) {
            runtimeUrl = data.supabaseUrl;
            runtimeAnonKey = data.supabaseAnonKey;
            clientInstance = null;
          }
          isSupabaseConfigured = true;
        }
      }
    } catch {
      // Fallback to Vite compile-time env vars if /api/config is unreachable
    }
    return isSupabaseConfigured;
  })();

  return initPromise;
}

export function getAuthRedirectUrl(): string {
  if (runtimeAppUrl) {
    return runtimeAppUrl;
  }
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return '';
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isValidConfig(runtimeUrl, runtimeAnonKey)) {
    return null;
  }
  if (!clientInstance) {
    clientInstance = createClient(runtimeUrl, runtimeAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return clientInstance;
}
