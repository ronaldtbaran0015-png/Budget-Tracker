import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { useMobileLedger } from '../../src/hooks/useMobileLedger';
import { useMobileStore } from '../../src/stores/useMobileStore';
import { palette } from '../../src/theme/colors';

export default function MobileBudgetsScreen() {
  const { budgets, transactions, categories, saveBudget, saveCategory } = useMobileLedger();
  const themeMode = useMobileStore((s) => s.themeMode);
  const systemScheme = useColorScheme();
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
  const colors = isDark ? palette.dark : palette.light;

  const [budgetName, setBudgetName] = useState('');
  const [limitAmount, setLimitAmount] = useState('');
  const [categoryName, setCategoryName] = useState('');

  const monthKey = new Date().toISOString().slice(0, 7);

  const handleCreateBudget = async () => {
    const limit = Number(limitAmount);
    if (!budgetName.trim() || !Number.isFinite(limit) || limit <= 0) return;
    await saveBudget.mutateAsync({
      id: Crypto.randomUUID(),
      category_id: null,
      name: budgetName.trim(),
      limit_amount: limit,
      period: 'monthly',
      month_key: monthKey,
      alert_threshold_pct: 80,
    });
    setBudgetName('');
    setLimitAmount('');
  };

  const handleCreateCategory = async () => {
    if (!categoryName.trim()) return;
    await saveCategory.mutateAsync({
      id: Crypto.randomUUID(),
      name: categoryName.trim(),
      type: 'expense',
      icon: 'tag',
      color: '#10B981',
    });
    setCategoryName('');
  };

  return (
    <ScrollView style={[styles.root, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Add Monthly Budget</Text>
        <TextInput
          value={budgetName}
          onChangeText={setBudgetName}
          placeholder="Budget name"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { borderColor: colors.border, color: colors.text }]}
        />
        <TextInput
          value={limitAmount}
          onChangeText={setLimitAmount}
          placeholder="Limit amount"
          keyboardType="decimal-pad"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { borderColor: colors.border, color: colors.text }]}
        />
        <Pressable style={[styles.btn, { backgroundColor: colors.emerald }]} onPress={handleCreateBudget}>
          <Text style={styles.btnText}>Create Budget</Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Active Budgets</Text>
        {budgets.map((b) => {
          const spent = transactions
            .filter(
              (t) =>
                t.type === 'expense' &&
                t.occurred_at.slice(0, 7) === monthKey &&
                (!b.category_id || t.category_id === b.category_id)
            )
            .reduce((s, t) => s + t.amount, 0);
          return (
            <View key={b.id} style={styles.row}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{b.name}</Text>
              <Text style={{ color: spent > b.limit_amount ? colors.danger : colors.emerald, fontWeight: '700' }}>
                ${spent.toFixed(0)} / ${b.limit_amount.toFixed(0)}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Custom Categories ({categories.length})</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={categoryName}
            onChangeText={setCategoryName}
            placeholder="New category name"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { flex: 1, borderColor: colors.border, color: colors.text }]}
          />
          <Pressable style={[styles.btn, { backgroundColor: colors.navy, paddingHorizontal: 16 }]} onPress={handleCreateCategory}>
            <Text style={styles.btnText}>Add</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16, gap: 16 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 10 },
  title: { fontSize: 16, fontWeight: '700' },
  input: { height: 46, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  btn: { height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '700' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
});
