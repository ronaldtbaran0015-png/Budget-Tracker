import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, useColorScheme, View } from 'react-native';
import { useMobileLedger } from '../../src/hooks/useMobileLedger';
import { supabase } from '../../src/lib/supabase';
import {
  applyMobileRestore,
  createMobileCloudBackup,
  downloadAndValidateCloudBackup,
  exportMobileJsonBackup,
  pickAndValidateLocalBackup,
} from '../../src/services/backupService';
import { useMobileStore } from '../../src/stores/useMobileStore';
import { palette } from '../../src/theme/colors';

const MOBILE_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'PHP'] as const;

export default function MobileProfileScreen() {
  const {
    userId,
    isOnline,
    syncQueue,
    backupLogs,
    userSettings,
    invalidateAll,
    updateUserSettings,
    syncNow,
  } = useMobileLedger();
  const themeMode = useMobileStore((s) => s.themeMode);
  const setThemeMode = useMobileStore((s) => s.setThemeMode);
  const currency = useMobileStore((s) => s.currency);
  const setCurrency = useMobileStore((s) => s.setCurrency);
  const systemScheme = useColorScheme();
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
  const colors = isDark ? palette.dark : palette.light;

  const confirmAndRestore = (
    categories: any[],
    transactions: any[],
    budgets: any[]
  ) => {
    Alert.alert('Restore Mode', 'Merge into existing records or replace everything?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Merge',
        onPress: () =>
          void applyMobileRestore({ userId, mode: 'merge', categories, transactions, budgets }).then(
            invalidateAll
          ),
      },
      {
        text: 'Replace All',
        style: 'destructive',
        onPress: () =>
          Alert.alert(
            'Confirm Overwrite',
            'Replacing will overwrite all existing local transactions and budgets.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Overwrite',
                style: 'destructive',
                onPress: () =>
                  void applyMobileRestore({
                    userId,
                    mode: 'replace',
                    categories,
                    transactions,
                    budgets,
                  }).then(invalidateAll),
              },
            ]
          ),
      },
    ]);
  };

  return (
    <ScrollView style={[styles.root, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Theme</Text>
        <View style={styles.row}>
          {(['light', 'dark', 'system'] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => {
                setThemeMode(m);
                void updateUserSettings.mutateAsync({ theme: m }).catch(() => undefined);
              }}
              style={[
                styles.chip,
                { backgroundColor: themeMode === m ? colors.emerald : colors.surfaceMuted },
              ]}
            >
              <Text style={{ color: themeMode === m ? '#FFFFFF' : colors.text, fontWeight: '600' }}>
                {m.toUpperCase()}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={[styles.subTitle, { color: colors.textMuted }]}>Display Currency</Text>
        <View style={styles.rowWrap}>
          {MOBILE_CURRENCIES.map((code) => (
            <Pressable
              key={code}
              onPress={() => {
                setCurrency(code);
                void updateUserSettings.mutateAsync({ currency: code }).catch(() => undefined);
              }}
              style={[
                styles.smallChip,
                { backgroundColor: currency === code ? colors.navy : colors.surfaceMuted },
              ]}
            >
              <Text style={{ color: currency === code ? '#FFFFFF' : colors.text, fontWeight: '700', fontSize: 12 }}>
                {code}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>
          {isOnline ? 'Online · Auto-Sync Active' : 'Offline Mode · Queuing Locally'} ({syncQueue.length})
        </Text>
        <Pressable
          style={[styles.btn, { backgroundColor: colors.navy }]}
          onPress={() =>
            void syncNow
              .mutateAsync()
              .then((res) => Alert.alert('Sync Complete', `Synced ${res.synced} pending change(s).`))
              .catch((err) => Alert.alert('Sync Error', String(err)))
          }
        >
          <Text style={styles.btnText}>Sync Pending Queue &amp; Pull Cloud</Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Backup &amp; Recovery</Text>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>
              Scheduled Automatic Cloud Backups
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 11 }}>
              Cadence: {(userSettings?.auto_backup_frequency ?? 'weekly').toUpperCase()}
            </Text>
          </View>
          <Switch
            value={Boolean(userSettings?.auto_backup_enabled)}
            onValueChange={(enabled) =>
              void updateUserSettings.mutateAsync({ auto_backup_enabled: enabled }).catch(() => undefined)
            }
            trackColor={{ false: colors.surfaceMuted, true: colors.emerald }}
          />
        </View>

        <View style={styles.row}>
          {(['daily', 'weekly', 'monthly'] as const).map((freq) => {
            const active = (userSettings?.auto_backup_frequency ?? 'weekly') === freq;
            return (
              <Pressable
                key={freq}
                onPress={() =>
                  void updateUserSettings.mutateAsync({ auto_backup_frequency: freq }).catch(() => undefined)
                }
                style={[
                  styles.chip,
                  { backgroundColor: active ? colors.navy : colors.surfaceMuted },
                ]}
              >
                <Text style={{ color: active ? '#FFFFFF' : colors.text, fontWeight: '600', fontSize: 12 }}>
                  {freq.toUpperCase()}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={[styles.btn, { backgroundColor: colors.emerald }]}
          onPress={() =>
            void createMobileCloudBackup(userId)
              .then(() => {
                void invalidateAll();
                Alert.alert('Success', 'Cloud backup uploaded to Supabase Storage.');
              })
              .catch((err) => Alert.alert('Backup Error', String(err)))
          }
        >
          <Text style={styles.btnText}>Manual Cloud Backup</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, { backgroundColor: colors.navy }]}
          onPress={() => void exportMobileJsonBackup(userId)}
        >
          <Text style={styles.btnText}>Export Local JSON Backup</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, { backgroundColor: colors.surfaceMuted }]}
          onPress={() =>
            void pickAndValidateLocalBackup().then((parsed) => {
              if (!parsed) return;
              confirmAndRestore(parsed.categories, parsed.transactions, parsed.budgets);
            })
          }
        >
          <Text style={{ color: colors.text, fontWeight: '700' }}>Restore from Local JSON</Text>
        </Pressable>

        {backupLogs.slice(0, 5).map((log: any) => (
          <View key={log.id} style={styles.logRow}>
            <Text style={{ color: colors.text, fontSize: 12 }}>
              {log.backup_type} · {log.created_at?.slice(0, 10)}
            </Text>
            {log.storage_path && (
              <Pressable
                onPress={() =>
                  void downloadAndValidateCloudBackup(log.storage_path).then((parsed) =>
                    confirmAndRestore(parsed.categories, parsed.transactions, parsed.budgets)
                  )
                }
              >
                <Text style={{ color: colors.emerald, fontWeight: '700', fontSize: 12 }}>Restore</Text>
              </Pressable>
            )}
          </View>
        ))}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Pressable style={[styles.btn, { backgroundColor: colors.navy }]} onPress={() => void supabase.auth.signOut()}>
          <Text style={styles.btnText}>Log Out</Text>
        </Pressable>

        <Pressable
          style={[styles.btn, { backgroundColor: colors.danger }]}
          onPress={() =>
            Alert.alert('Delete Account', 'Permanently delete your account and all data?', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete Account',
                style: 'destructive',
                onPress: () =>
                  void supabase.functions.invoke('delete-account').then(async ({ error }) => {
                    if (error) {
                      Alert.alert('Deletion Failed', error.message);
                      return;
                    }
                    await supabase.auth.signOut();
                  }),
              },
            ])
          }
        >
          <Text style={styles.btnText}>Delete Account</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16, gap: 16 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 10 },
  title: { fontSize: 16, fontWeight: '700' },
  subTitle: { fontSize: 12, fontWeight: '600', marginTop: 4 },
  row: { flexDirection: 'row', gap: 8 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  chip: { flex: 1, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  smallChip: { paddingHorizontal: 14, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btn: { height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '700' },
  logRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
});
