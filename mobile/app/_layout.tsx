import NetInfo from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Linking, useColorScheme } from 'react-native';
import { isMobileSupabaseConfigured, supabase } from '../src/lib/supabase';
import { flushMobileSyncQueue, pullMobileFromSupabase } from '../src/services/syncService';
import { useMobileStore } from '../src/stores/useMobileStore';

const queryClient = new QueryClient();

function AuthAndSyncGuard() {
  const session = useMobileStore((s) => s.session);
  const setSession = useMobileStore((s) => s.setSession);
  const setIsOnline = useMobileStore((s) => s.setIsOnline);
  const themeMode = useMobileStore((s) => s.themeMode);
  const systemScheme = useColorScheme();
  const segments = useSegments();
  const router = useRouter();

  const effectiveDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');

  useEffect(() => {
    if (!isMobileSupabaseConfigured) return;

    const syncSessionData = async (uid: string) => {
      await flushMobileSyncQueue(uid);
      await pullMobileFromSupabase(uid);
      await queryClient.invalidateQueries();
    };

    const handleDeepLink = async (rawUrl: string | null) => {
      if (!rawUrl) return;
      try {
        const parsed = new URL(rawUrl);
        const code = parsed.searchParams.get('code');
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        const linkType = hashParams.get('type') || parsed.searchParams.get('type');

        if (accessToken && refreshToken) {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
        } else if (code) {
          await supabase.auth.exchangeCodeForSession(code);
        }

        if (rawUrl.includes('reset-password') || linkType === 'recovery') {
          router.replace('/(auth)/reset-password');
        }
      } catch {
        // Ignore malformed deep links
      }
    };

    void Linking.getInitialURL().then(handleDeepLink);
    const linkSub = Linking.addEventListener('url', (event) => {
      void handleDeepLink(event.url);
    });

    void supabase.auth.getSession().then(({ data }) => {
      const nextSession = data.session ?? null;
      setSession(nextSession);
      if (nextSession?.user?.id) {
        void syncSessionData(nextSession.user.id);
      }
    });

    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') {
        router.replace('/(auth)/reset-password');
        return;
      }
      if (nextSession?.user?.id) {
        void syncSessionData(nextSession.user.id);
      }
    });

    return () => {
      linkSub.remove();
      data.subscription.unsubscribe();
    };
  }, [setSession, router]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected);
      setIsOnline(online);
      if (online && session?.user?.id) {
        void flushMobileSyncQueue(session.user.id).then(async () => {
          await pullMobileFromSupabase(session.user.id);
          await queryClient.invalidateQueries();
        });
      }
    });
    return unsubscribe;
  }, [setIsOnline, session?.user?.id]);

  useEffect(() => {
    if (!isMobileSupabaseConfigured) return;
    const inAuthGroup = segments[0] === '(auth)';
    const onResetScreen = inAuthGroup && segments[1] === 'reset-password';
    if (!session && !inAuthGroup) {
      router.replace('/(auth)/sign-in');
    } else if (session && inAuthGroup && !onResetScreen) {
      router.replace('/(tabs)');
    }
  }, [session, segments, router]);

  return (
    <>
      <StatusBar style={effectiveDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthAndSyncGuard />
    </QueryClientProvider>
  );
}
