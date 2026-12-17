import { zodResolver } from '@hookform/resolvers/zod';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Link, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { BrandLogo } from '../../src/components/BrandLogo';
import { supabase } from '../../src/lib/supabase';
import { signInSchema } from '../../src/schemas/validation';
import { palette } from '../../src/theme/colors';

WebBrowser.maybeCompleteAuthSession();

function GoogleLogo() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <Path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <Path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <Path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </Svg>
  );
}

function AppleLogo() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        fill="#0F172A"
        d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z"
      />
    </Svg>
  );
}

function FacebookLogo() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        fill="#1877F2"
        d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.791-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.513c-1.491 0-1.956.93-1.956 1.886v2.268h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z"
      />
    </Svg>
  );
}

export default function SignInScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const colors = palette.light;

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      Alert.alert('Sign In Error', error.message);
      return;
    }
    router.replace('/(tabs)');
  });

  const handleWebOAuth = async (provider: 'google' | 'apple' | 'facebook') => {
    const providerLabel =
      provider === 'google' ? 'Google' : provider === 'apple' ? 'Apple' : 'Facebook';
    const redirectTo = 'pennywise://auth-callback';
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        queryParams:
          provider === 'google'
            ? { access_type: 'offline', prompt: 'select_account' }
            : undefined,
      },
    });
    if (error) {
      Alert.alert(`${providerLabel} OAuth Error`, error.message);
      return;
    }
    if (!data?.url) return;

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === 'success' && result.url) {
      const parsed = new URL(result.url);
      const code = parsed.searchParams.get('code');
      const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
      const accessToken = hashParams.get('access_token');
      const refreshToken = hashParams.get('refresh_token');

      if (accessToken && refreshToken) {
        const { error: sessErr } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (sessErr) {
          Alert.alert(`${providerLabel} Sign-In Error`, sessErr.message);
          return;
        }
        router.replace('/(tabs)');
      } else if (code) {
        const { error: exchErr } = await supabase.auth.exchangeCodeForSession(code);
        if (exchErr) {
          Alert.alert(`${providerLabel} Sign-In Error`, exchErr.message);
          return;
        }
        router.replace('/(tabs)');
      }
    }
  };

  const handleAppleSignIn = async () => {
    if (Platform.OS !== 'ios') {
      await handleWebOAuth('apple');
      return;
    }
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (credential.identityToken) {
        const { error } = await supabase.auth.signInWithIdToken({
          provider: 'apple',
          token: credential.identityToken,
        });
        if (error) throw error;
        router.replace('/(tabs)');
      }
    } catch (err) {
      Alert.alert('Apple Sign In', err instanceof Error ? err.message : 'Cancelled');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.navy }]}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <BrandLogo size={46} />
          <View>
            <Text style={styles.brand}>PennyWise</Text>
            <Text style={styles.subtitle}>Private personal ledger &amp; budget vault</Text>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Welcome back</Text>

        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, value } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              placeholder="Email address"
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />
          )}
        />
        {errors.email && <Text style={styles.error}>{errors.email.message}</Text>}

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, value } }) => (
            <TextInput
              value={value}
              onChangeText={onChange}
              placeholder="Password"
              secureTextEntry
              style={styles.input}
            />
          )}
        />
        {errors.password && <Text style={styles.error}>{errors.password.message}</Text>}

        <Link href="/(auth)/forgot-password" style={styles.forgotLink}>
          Forgot password?
        </Link>

        <Pressable style={styles.primaryBtn} onPress={onSubmit} disabled={loading}>
          {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Sign In</Text>}
        </Pressable>

        <Pressable style={styles.oauthBtn} onPress={() => handleWebOAuth('google')}>
          <GoogleLogo />
          <Text style={styles.oauthText}>Continue with Google</Text>
        </Pressable>

        <View style={styles.oauthRow}>
          <Pressable style={[styles.oauthBtn, styles.oauthHalf]} onPress={handleAppleSignIn}>
            <AppleLogo />
            <Text style={styles.oauthText}>Apple</Text>
          </Pressable>
          <Pressable
            style={[styles.oauthBtn, styles.oauthHalf]}
            onPress={() => handleWebOAuth('facebook')}
          >
            <FacebookLogo />
            <Text style={styles.oauthText}>Facebook</Text>
          </Pressable>
        </View>

        <Link href="/(auth)/sign-up" style={styles.switchLink}>
          New to PennyWise? Create account
        </Link>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24 },
  header: { marginBottom: 24 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  brand: { fontSize: 28, fontWeight: '700', color: '#10B981' },
  subtitle: { fontSize: 13, color: '#CBD5E1', marginTop: 2 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 22, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A', marginBottom: 4 },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#0F172A',
  },
  error: { fontSize: 12, color: '#DC2626' },
  forgotLink: { color: '#059669', fontSize: 13, fontWeight: '600', alignSelf: 'flex-end' },
  primaryBtn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  oauthBtn: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  oauthRow: { flexDirection: 'row', gap: 10 },
  oauthHalf: { flex: 1 },
  oauthText: { color: '#0F172A', fontSize: 14, fontWeight: '600' },
  switchLink: { color: '#059669', fontSize: 13, fontWeight: '600', textAlign: 'center', marginTop: 6 },
});
