import { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { useMobileLedger } from '../../src/hooks/useMobileLedger';
import { exportMobileCsv, exportMobilePdf } from '../../src/services/exportService';
import { useMobileStore } from '../../src/stores/useMobileStore';
import { palette } from '../../src/theme/colors';

export default function MobileTransactionsScreen() {
  const { transactions, categories, deleteTransaction } = useMobileLedger();
  const themeMode = useMobileStore((s) => s.themeMode);
  const systemScheme = useColorScheme();
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
  const colors = isDark ? palette.dark : palette.light;

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [sortBy, setSortBy] = useState<'date' | 'amount'>('date');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions
      .filter((t) => {
        if (typeFilter !== 'all' && t.type !== typeFilter) return false;
        if (q && !t.title.toLowerCase().includes(q) && !t.notes.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) =>
        sortBy === 'date'
          ? new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime()
          : b.amount - a.amount
      );
  }, [transactions, query, typeFilter, sortBy]);

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={styles.controls}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search transactions..."
          placeholderTextColor={colors.textMuted}
          style={[
            styles.search,
            { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text },
          ]}
        />

        <View style={styles.row}>
          {(['all', 'expense', 'income'] as const).map((t) => (
            <Pressable
              key={t}
              onPress={() => setTypeFilter(t)}
              style={[
                styles.chip,
                { backgroundColor: typeFilter === t ? colors.emerald : colors.surfaceMuted },
              ]}
            >
              <Text style={{ color: typeFilter === t ? '#FFFFFF' : colors.text, fontSize: 12, fontWeight: '600' }}>
                {t.toUpperCase()}
              </Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => setSortBy((s) => (s === 'date' ? 'amount' : 'date'))}
            style={[styles.chip, { backgroundColor: colors.navy }]}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '600' }}>
              Sort: {sortBy === 'date' ? 'Date' : 'Amount'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.row}>
          <Pressable
            onPress={() => void exportMobileCsv(filtered, categories)}
            style={[styles.exportBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600' }}>Export CSV</Text>
          </Pressable>
          <Pressable
            onPress={() => void exportMobilePdf(filtered, categories)}
            style={[styles.exportBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600' }}>Export PDF</Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 10 }}
        ListEmptyComponent={
          <Text style={{ textAlign: 'center', color: colors.textMuted, marginTop: 40 }}>
            No matching transactions.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={[styles.itemCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '600', fontSize: 15 }}>{item.title}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {item.occurred_at.slice(0, 10)} · {item.sync_state}
              </Text>
            </View>
            <Text
              style={{
                color: item.type === 'income' ? colors.emerald : colors.text,
                fontWeight: '700',
                marginRight: 12,
              }}
            >
              {item.type === 'income' ? '+' : '-'}${item.amount.toFixed(2)}
            </Text>
            <Pressable
              onPress={() =>
                Alert.alert('Delete Transaction', `Delete "${item.title}"?`, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => void deleteTransaction.mutateAsync(item),
                  },
                ])
              }
            >
              <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>Delete</Text>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  controls: { padding: 16, gap: 10 },
  search: { height: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  exportBtn: { flex: 1, height: 40, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
});
