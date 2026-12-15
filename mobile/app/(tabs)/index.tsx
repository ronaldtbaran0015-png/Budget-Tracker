import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { useMobileLedger } from '../../src/hooks/useMobileLedger';
import { transactionSchema } from '../../src/schemas/validation';
import { useMobileStore } from '../../src/stores/useMobileStore';
import { palette } from '../../src/theme/colors';

export default function MobileHomeScreen() {
  const { transactions, categories, budgets, isOnline, syncQueue, saveTransaction } = useMobileLedger();
  const themeMode = useMobileStore((s) => s.themeMode);
  const systemScheme = useColorScheme();
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
  const colors = isDark ? palette.dark : palette.light;

  const [modalOpen, setModalOpen] = useState(false);

  const monthKey = new Date().toISOString().slice(0, 7);
  const allIncome = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const allExpense = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const balance = allIncome - allExpense;

  const monthlyIncome = transactions
    .filter((t) => t.type === 'income' && t.occurred_at.slice(0, 7) === monthKey)
    .reduce((s, t) => s + t.amount, 0);
  const monthlyExpenses = transactions
    .filter((t) => t.type === 'expense' && t.occurred_at.slice(0, 7) === monthKey)
    .reduce((s, t) => s + t.amount, 0);
  const monthlySavings = monthlyIncome - monthlyExpenses;

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(transactionSchema),
    defaultValues: {
      type: 'expense' as const,
      amount: 0,
      title: '',
      categoryId: categories[0]?.id ?? 'default',
      occurredAt: new Date().toISOString(),
      notes: '',
    },
  });

  const selectedType = watch('type');

  const onSubmit = handleSubmit(async (vals) => {
    await saveTransaction.mutateAsync({
      type: vals.type,
      amount: Number(vals.amount),
      title: vals.title,
      categoryId: vals.categoryId === 'default' ? null : vals.categoryId,
      occurredAt: vals.occurredAt,
      notes: vals.notes,
    });
    reset();
    setModalOpen(false);
  });

  return (
    <ScrollView style={[styles.root, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      {(!isOnline || syncQueue.length > 0) && (
        <View style={[styles.banner, { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' }]}>
          <Text style={{ color: '#92400E', fontSize: 12, fontWeight: '600' }}>
            {!isOnline
              ? `Offline mode · ${syncQueue.length} pending sync item(s)`
              : `Syncing ${syncQueue.length} queued item(s)...`}
          </Text>
        </View>
      )}

      <View style={[styles.heroCard, { backgroundColor: colors.navy }]}>
        <Text style={styles.heroLabel}>Net Balance</Text>
        <Text style={styles.heroValue}>${balance.toFixed(2)}</Text>
        <View style={styles.heroRow}>
          <View>
            <Text style={styles.heroSub}>Income</Text>
            <Text style={styles.heroSubVal}>+${monthlyIncome.toFixed(2)}</Text>
          </View>
          <View>
            <Text style={styles.heroSub}>Expenses</Text>
            <Text style={styles.heroSubVal}>-${monthlyExpenses.toFixed(2)}</Text>
          </View>
          <View>
            <Text style={styles.heroSub}>Savings</Text>
            <Text style={styles.heroSubVal}>${monthlySavings.toFixed(2)}</Text>
          </View>
        </View>
        <Pressable style={styles.addButton} onPress={() => setModalOpen(true)}>
          <Text style={styles.addButtonText}>+ Log Transaction</Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Active Budgets ({budgets.length})</Text>
        {budgets.length === 0 ? (
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>No budgets configured yet.</Text>
        ) : (
          budgets.slice(0, 3).map((b) => {
            const spent = transactions
              .filter(
                (t) =>
                  t.type === 'expense' &&
                  t.occurred_at.slice(0, 7) === monthKey &&
                  (!b.category_id || t.category_id === b.category_id)
              )
              .reduce((s, t) => s + t.amount, 0);
            const pct = Math.min(100, (spent / b.limit_amount) * 100);
            return (
              <View key={b.id} style={{ marginTop: 10 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>{b.name}</Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    ${spent.toFixed(0)} / ${b.limit_amount.toFixed(0)}
                  </Text>
                </View>
                <View style={[styles.progressBg, { backgroundColor: colors.surfaceMuted }]}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${pct}%`, backgroundColor: pct >= 100 ? colors.danger : colors.emerald },
                    ]}
                  />
                </View>
              </View>
            );
          })
        )}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Recent Transactions</Text>
        {transactions.slice(0, 6).map((tx) => (
          <View key={tx.id} style={[styles.txRow, { borderBottomColor: colors.border }]}>
            <View>
              <Text style={{ color: colors.text, fontWeight: '600', fontSize: 14 }}>{tx.title}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {tx.occurred_at.slice(0, 10)} {tx.sync_state === 'pending' ? '· Queued' : ''}
              </Text>
            </View>
            <Text style={{ color: tx.type === 'income' ? colors.emerald : colors.text, fontWeight: '700' }}>
              {tx.type === 'income' ? '+' : '-'}${tx.amount.toFixed(2)}
            </Text>
          </View>
        ))}
      </View>

      <Modal visible={modalOpen} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>New Transaction</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['expense', 'income'] as const).map((t) => (
                <Pressable
                  key={t}
                  onPress={() => setValue('type', t)}
                  style={[
                    styles.typeBtn,
                    { backgroundColor: selectedType === t ? colors.emerald : colors.surfaceMuted },
                  ]}
                >
                  <Text style={{ color: selectedType === t ? '#FFFFFF' : colors.text, fontWeight: '600' }}>
                    {t.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Controller
              control={control}
              name="title"
              render={({ field: { onChange, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  placeholder="Title"
                  style={[styles.input, { borderColor: colors.border, color: colors.text }]}
                />
              )}
            />
            {errors.title && <Text style={{ color: colors.danger, fontSize: 12 }}>{errors.title.message}</Text>}

            <Controller
              control={control}
              name="amount"
              render={({ field: { onChange, value } }) => (
                <TextInput
                  value={value ? String(value) : ''}
                  onChangeText={onChange}
                  placeholder="Amount"
                  keyboardType="decimal-pad"
                  style={[styles.input, { borderColor: colors.border, color: colors.text }]}
                />
              )}
            />
            {errors.amount && <Text style={{ color: colors.danger, fontSize: 12 }}>{errors.amount.message}</Text>}

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <Pressable style={styles.cancelBtn} onPress={() => setModalOpen(false)}>
                <Text style={{ color: colors.text }}>Cancel</Text>
              </Pressable>
              <Pressable style={styles.saveBtn} onPress={onSubmit}>
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16, gap: 16 },
  banner: { padding: 10, borderRadius: 12, borderWidth: 1 },
  heroCard: { borderRadius: 22, padding: 20, gap: 10 },
  heroLabel: { color: '#A7F3D0', fontSize: 12, fontWeight: '600' },
  heroValue: { color: '#FFFFFF', fontSize: 32, fontWeight: '700' },
  heroRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  heroSub: { color: '#94A3B8', fontSize: 11 },
  heroSubVal: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', marginTop: 2 },
  addButton: {
    marginTop: 10,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: { color: '#061224', fontWeight: '700', fontSize: 14 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '700' },
  progressBg: { height: 8, borderRadius: 4, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  txRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(2,6,23,0.6)', justifyContent: 'flex-end' },
  modalCard: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 },
  typeBtn: { flex: 1, height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  input: { height: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  cancelBtn: { paddingHorizontal: 16, paddingVertical: 12 },
  saveBtn: { backgroundColor: '#059669', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
});
