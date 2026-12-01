import React from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore } from '../store/useBudgetStore';
import {
  compareMonthIds,
  currency,
  getMonthLabel,
  getTotalPlanned,
  getTotalSpent,
} from '../../budgetModel';
import { usePalette, type as t, space, toneColor } from '../ui/theme';
import { Screen, Header, Divider, ProgressBar, Button } from '../ui/primitives';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';
import { budgetMonthFor } from '../logic/period';
import { SwipeToDelete } from '../ui/SwipeToDelete';
import { deleteWithUndo } from '../ui/deleteWithUndo';
import { useToast } from '../ui/Toast';
import { triggerHaptic } from '../utils/haptics';

export function BudgetsScreen({
  viewingMonthId,
  onBack,
  onOpen,
  onCreate,
}: {
  viewingMonthId: string;
  onBack: () => void;
  onOpen: (monthId: string) => void;
  onCreate: () => void;
}) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const budgetName = useBudgetStore((s) => s.budgets.find((b) => b.id === s.activeBudgetId)?.name);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const currentMonthId = budgetMonthFor();
  const sorted = [...months].sort((a, b) => compareMonthIds(b.id, a.id));
  // Months set up ahead that have nothing logged yet: easy to remove together.
  const ahead = months.filter((m) => compareMonthIds(m.id, currentMonthId) > 0 && m.transactions.length === 0);
  const removeAhead = () => {
    const state = useBudgetStore.getState();
    const before = state.months;
    const gone = new Set(ahead.map((m) => m.id));
    state.updateState({ months: state.months.filter((m) => !gone.has(m.id)) });
    triggerHaptic('success');
    useToast.getState().show(trn(gone.size, '{n} planned month removed', '{n} planned months removed'), 'info', {
      label: tr('Undo'),
      run: () => useBudgetStore.getState().updateState({ months: before }),
    });
  };

  return (
    <Screen>
      <Header
        title={budgetName ? `${budgetName} · ${tr('Months')}` : tr('Months')}
        onBack={onBack}
        right={
          <Pressable onPress={onCreate} hitSlop={10} accessibilityLabel={tr('New month')}>
            <Feather name="plus" size={22} color={p.accent} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
        <Text style={[t.caption, styles.intro, { color: p.textSecondary }]}>
          {tr('Each month has its own plan. Tap one to open it, or swipe it left to delete it.')}
        </Text>
        {ahead.length > 0 && (
          <View style={[styles.ahead, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
            <Text style={[t.body, { color: p.text, flex: 1 }]}>{trn(ahead.length, '{n} month planned ahead, nothing logged yet', '{n} months planned ahead, nothing logged yet')}</Text>
            <Pressable onPress={removeAhead} hitSlop={8} accessibilityRole="button">
              <Text style={[t.bodyStrong, { color: p.negative }]}>{tr('Remove')}</Text>
            </Pressable>
          </View>
        )}
        {sorted.map((m, i) => {
          const planned = getTotalPlanned(m);
          const spent = getTotalSpent(m);
          const ratio = planned > 0 ? spent / planned : 0;
          const viewing = m.id === viewingMonthId;
          return (
            <View key={m.id}>
              <SwipeToDelete
                background={p.bg}
                onDelete={() => deleteWithUndo(getMonthLabel(m.id, appLocale()), (state) => ({ months: state.months.filter((x) => x.id !== m.id) }))}
              >
              <Pressable
                onPress={() => onOpen(m.id)}
                style={({ pressed }) => [styles.row, { backgroundColor: pressed ? p.fill : p.bg }]}
              >
                <View style={styles.rowLine}>
                  <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{getMonthLabel(m.id, appLocale())}</Text>
                  {m.id === currentMonthId && <Badge label={tr('This month')} color={p.accent} />}
                  {ahead.some((x) => x.id === m.id) && <Badge label={tr('Planned')} color={p.textSecondary} />}
                  {viewing && <Feather name="check" size={18} color={p.accent} />}
                </View>
                <ProgressBar ratio={ratio} color={toneColor(p, ratio)} />
                <Text style={[t.caption, { color: p.textSecondary }]}>
                  {[
                    tr('{spent} spent of {planned}', { spent: currency(spent, currencyCode), planned: currency(planned, currencyCode) }),
                    trn(m.categories.length, '{n} category', '{n} categories'),
                    trn(m.transactions.length, '{n} transaction', '{n} transactions'),
                  ].join(' · ')}
                </Text>
              </Pressable>
              </SwipeToDelete>
              {i < sorted.length - 1 && <Divider inset={space.xl} />}
            </View>
          );
        })}
        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <Button label={tr('Set up another month')} variant="secondary" onPress={onCreate} />
        </View>
      </ScrollView>
    </Screen>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={[t.caption, { color, fontSize: 11, fontWeight: '600' }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { paddingHorizontal: space.xl, paddingBottom: space.sm },
  ahead: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginHorizontal: space.lg, marginBottom: space.md, padding: space.lg, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  row: { paddingHorizontal: space.xl, paddingVertical: space.lg, gap: space.sm },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
});
