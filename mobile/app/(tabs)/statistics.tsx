import { ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { useMobileLedger } from '../../src/hooks/useMobileLedger';
import { useMobileStore } from '../../src/stores/useMobileStore';
import { palette } from '../../src/theme/colors';

export default function MobileStatisticsScreen() {
  const { transactions, categories } = useMobileLedger();
  const themeMode = useMobileStore((s) => s.themeMode);
  const systemScheme = useColorScheme();
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
  const colors = isDark ? palette.dark : palette.light;

  const income = transactions.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expenses = transactions.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const savingsRate = income > 0 ? ((income - expenses) / income) * 100 : 0;

  const catTotals = categories
    .filter((c) => c.type === 'expense')
    .map((c) => ({
      ...c,
      total: transactions
        .filter((t) => t.type === 'expense' && t.category_id === c.id)
        .reduce((s, t) => s + t.amount, 0),
    }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total);

  const maxBar = Math.max(100, income, expenses);

  return (
    <ScrollView style={[styles.root, { backgroundColor: colors.background }]} contentContainerStyle={styles.content}>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Cash Flow Comparison</Text>
        <Svg height={150} width="100%" viewBox="0 0 280 150">
          <Rect x={50} y={140 - (income / maxBar) * 110} width={60} height={(income / maxBar) * 110} rx={8} fill={colors.emerald} />
          <Rect x={160} y={140 - (expenses / maxBar) * 110} width={60} height={(expenses / maxBar) * 110} rx={8} fill={colors.navy} />
        </Svg>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <Text style={{ color: colors.emerald, fontWeight: '700' }}>Income ${income.toFixed(0)}</Text>
          <Text style={{ color: colors.text, fontWeight: '700' }}>Expenses ${expenses.toFixed(0)}</Text>
        </View>
        <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 6 }}>
          Savings Rate: {savingsRate.toFixed(1)}%
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.text }]}>Category Spending</Text>
        {catTotals.length === 0 ? (
          <Text style={{ color: colors.textMuted }}>No categorized expenses yet.</Text>
        ) : (
          catTotals.map((c) => (
            <View key={c.id} style={styles.catRow}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{c.name}</Text>
              <Text style={{ color: colors.text, fontWeight: '700' }}>${c.total.toFixed(2)}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 16, gap: 16 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 10 },
  title: { fontSize: 16, fontWeight: '700' },
  catRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 },
});
