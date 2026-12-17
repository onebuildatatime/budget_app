import React, { useMemo } from 'react';
import { withSkips } from '../logic/skips';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { currency, getMonthLabel } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { applyReadyTip, monthReadyTips, readyMonthFor, type ReadyTip } from '../logic/monthReady';
import { budgetMonthFor, daysLeftInPeriod, monthPeriod } from '../logic/period';
import { appLocale } from '../logic/locale';
import { triggerHaptic } from '../utils/haptics';
import { tr, trn } from '../i18n';
import { usePalette, type as t, space } from './theme';
import { useToast } from './Toast';

const monthName = (id: string) => getMonthLabel(id, appLocale()).replace(/\s+\d{4}$/, '');
const dayLabel = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' });
const skipKey = (monthId: string, tip?: ReadyTip) => (tip ? `ready:${monthId}:${tip.id}` : `ready:${monthId}`);

/**
 * "Get January ready": before a month starts (or in its first week), what recent months say should change in its
 * plan, one line each, with Change or Keep. Nothing changes until you tap.
 */
export function MonthReadyCard({ monthId }: { monthId: string }) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  const choices = useBudgetStore((s) => s.settings.tripLines);
  const code = useBudgetStore((s) => s.preferences.currencyCode);
  const current = budgetMonthFor();
  const target = readyMonthFor(monthId, current, daysLeftInPeriod(monthPeriod(current)), new Date().getDate(), months);
  const month = target ? months.find((m) => m.id === target) : undefined;
  const tips = useMemo(() => {
    if (!month || !month.categories.length) return [];
    const skipped = new Set(skip ?? []);
    if (skipped.has(skipKey(month.id))) return [];
    return monthReadyTips(month, months, goals, choices ?? {}).filter((x) => !skipped.has(skipKey(month.id, x)));
  }, [month, months, goals, choices, skip]);
  if (!month || !tips.length) return null;

  const fmt = (n: number) => currency(n, month.currencyCode || code);
  const label = monthName(month.id);
  const hide = (keys: string[]) => {
    const s = useBudgetStore.getState();
    s.updateSettings({ tidySkip: withSkips(s.settings.tidySkip, keys, budgetMonthFor()) });
  };
  const change = (tip: ReadyTip) => {
    const s = useBudgetStore.getState();
    const before = s.months;
    const was = before.find((m) => m.id === month.id);
    if (!was) return;
    s.updateState({ months: before.map((m) => (m.id === month.id ? applyReadyTip(was, tip) : m)) });
    triggerHaptic('success');
    useToast.getState().show(tr('{month} updated', { month: label }), 'success', {
      label: tr('Undo'),
      run: () => useBudgetStore.getState().updateState({ months: before }),
    });
  };

  const text = (x: ReadyTip): { title: string; detail: string; action: string } => {
    switch (x.kind) {
      case 'trip-line':
        return {
          title: tr('{line} was a {month} trip', { line: x.line, month: monthName(x.tripMonth) }),
          detail: x.budget > 0 ? tr('{month} has {amount} for it again.', { month: label, amount: fmt(x.budget) }) : tr('{month} has it again.', { month: label }),
          action: tr('Leave it out'),
        };
      case 'often-over':
        return {
          title: tr('{name} went over in {n} of the last {m} months', { name: x.name, n: x.over, m: x.of }),
          detail: tr('It usually takes {usual}; its budget is {planned}.', { usual: fmt(x.usual), planned: fmt(x.planned) }),
          action: tr('Make it {amount}', { amount: fmt(x.usual) }),
        };
      case 'goal-done':
        return {
          title: tr('{goal} is reached', { goal: x.goal }),
          detail: tr('{month} still puts {amount} aside for it.', { month: label, amount: fmt(x.budget) }),
          action: tr('Stop'),
        };
      case 'goal-pace':
        return {
          title: tr('{goal} needs {amount} a month', { goal: x.goal, amount: fmt(x.needed) }),
          detail: tr('To be reached by {date}. {month} puts {budget} aside for it.', { date: dayLabel(x.by), month: label, budget: fmt(x.budget) }),
          action: tr('Make it {amount}', { amount: fmt(x.needed) }),
        };
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <View style={styles.head}>
        <Feather name="check-square" size={18} color={p.accent} />
        <View style={{ flex: 1 }}>
          <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Get {month} ready', { month: label })}</Text>
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {trn(tips.length, 'From your last months, {n} thing to check. Nothing changes until you tap.', 'From your last months, {n} things to check. Nothing changes until you tap.')}
          </Text>
        </View>
      </View>
      {tips.map((x) => {
        const s = text(x);
        return (
          <View key={x.id} style={[styles.tip, { borderTopColor: p.hairline }]}>
            <Text style={[t.body, { color: p.text }]}>{s.title}</Text>
            <Text style={[t.caption, { color: p.textSecondary }]}>{s.detail}</Text>
            <View style={styles.actions}>
              <Pressable onPress={() => change(x)} hitSlop={8} accessibilityRole="button" style={styles.action}>
                <Text style={[t.bodyStrong, { color: p.accent }]}>{s.action}</Text>
              </Pressable>
              <Pressable onPress={() => hide([skipKey(month.id, x)])} hitSlop={8} accessibilityRole="button" style={styles.action}>
                <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Keep')}</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
      <Pressable onPress={() => hide([skipKey(month.id)])} hitSlop={8} accessibilityRole="button" style={styles.action}>
        <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Not now')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.lg, marginTop: space.lg, padding: space.lg, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  tip: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg },
  action: { minHeight: 44, justifyContent: 'center' },
});
