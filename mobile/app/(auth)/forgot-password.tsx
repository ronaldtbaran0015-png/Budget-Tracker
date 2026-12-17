import { Link } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../../src/lib/supabase';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);

  const handleReset = async () => {
    if (!email.trim()) return;
    setSending(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: 'pennywise://reset-password',
    });
    setSending(false);
    if (error) {
      Alert.alert('Reset Failed', error.message);
      return;
    }
    Alert.alert('Check Your Email', 'Password reset instructions have been sent.');
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>Reset Password</Text>
        <Text style={styles.desc}>Enter your email to receive a recovery link. Please check your inbox</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
          style={styles.input}
        />
        <Pressable style={styles.btn} onPress={handleReset} disabled={sending}>
          <Text style={styles.btnText}>{sending ? 'Sending...' : 'Send Reset Link'}</Text>
        </Pressable>
        <Link href="/(auth)/sign-in" style={styles.link}>
          Back to Sign In
        </Link>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#0B162C' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 22, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  desc: { fontSize: 13, color: '#64748B' },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  btn: {
    height: 48,
    borderRadius: 12,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  link: { color: '#059669', fontWeight: '600', textAlign: 'center', marginTop: 8 },
});
