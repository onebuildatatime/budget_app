import React from 'react';
import { withSkips } from '../logic/skips';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { compareMonthIds, getMonthLabel } from '../../budgetModel';
import { copyMonth } from '../logic/rollover';
import { applyGoalContribution } from '../logic/goals';
import { useToast } from './Toast';
import { triggerHaptic } from '../utils/haptics';
import { useBudgetStore } from '../store/useBudgetStore';
import { budgetMonthFor, daysLeftInPeriod, monthPeriod } from '../logic/period';
import { importNextDue, importNextKey } from '../logic/importNext';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';
import { usePalette, type as t, space } from './theme';

/**
 * Near the end of the month under way, while next month has no plan: a shortcut to import its sheet. Shown only on
 * the month under way; "Not now" hides it for that month.
 */
export function ImportNextCard({ monthId, onImport }: { monthId: string; onImport: () => void }) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  const current = budgetMonthFor();
  if (monthId !== current) return null;
  const daysLeft = daysLeftInPeriod(monthPeriod(current));
  const next = importNextDue(months, current, daysLeft, new Set(skip ?? []));
  if (!next || daysLeft === null) return null;
  const label = getMonthLabel(next, appLocale());
  const thisMonth = months.find((m) => m.id === current);
  // Next month as a copy of this one: same categories, lines and budgets, no payments. With Undo.
  const copy = () => {
    if (!thisMonth) return;
    const s = useBudgetStore.getState();
    const before = { months: s.months, goals: s.goals };
    const record = copyMonth(thisMonth, next, true, s.goals);
    const goals = record.transactions.reduce((acc, tx) => applyGoalContribution(acc, record.categories, undefined, tx), s.goals);
    s.updateState({ months: [...s.months.filter((m) => m.id !== next), record].sort((a, b) => compareMonthIds(a.id, b.id)), goals });
    triggerHaptic('success');
    useToast.getState().show(tr('{month} is ready: a copy of {from}', { month: label, from: getMonthLabel(current, appLocale()) }), 'success', {
      label: tr('Undo'),
      run: () => useBudgetStore.getState().updateState(before),
    });
  };
  const notNow = () => {
    const s = useBudgetStore.getState();
    s.updateSettings({ tidySkip: withSkips(s.settings.tidySkip, [importNextKey(next)], budgetMonthFor()) });
  };
  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <Feather name="download" size={18} color={p.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Set up {month}', { month: label })}</Text>
        <Text style={[t.caption, { color: p.textSecondary }]}>
          {trn(daysLeft, '{n} day left in this month. Import next month’s sheet, or copy this month to start.', '{n} days left in this month. Import next month’s sheet, or copy this month to start.')}
        </Text>
        <View style={styles.actions}>
          <Pressable onPress={onImport} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Import a sheet')}</Text>
          </Pressable>
          {thisMonth && thisMonth.categories.length > 0 && (
            <Pressable onPress={copy} hitSlop={8} accessibilityRole="button" style={styles.action}>
              <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Copy {month}', { month: getMonthLabel(current, appLocale()) })}</Text>
            </Pressable>
          )}
          <Pressable onPress={notNow} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Not now')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg, marginTop: space.lg, marginHorizontal: space.lg, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, marginTop: space.xs },
  action: { minHeight: 44, justifyContent: 'center' },
});
