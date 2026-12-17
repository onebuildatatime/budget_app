import React from 'react';
import { withSkips } from '../logic/skips';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { addMonths, currency, getMonthLabel } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { billsToCome, monthWrap } from '../logic/wrapUps';
import { budgetMonthFor, daysLeftInPeriod, monthPeriod } from '../logic/period';
import { appLocale } from '../logic/locale';
import { tr } from '../i18n';
import { usePalette, type as t, space } from './theme';

/** Bills paid last month with nothing paid yet this month: the money that isn't free yet. Month under way only. */
export function BillsToComeCard({ monthId, onOpenCategory }: { monthId: string; onOpenCategory: (id: string) => void }) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const code = useBudgetStore((s) => s.preferences.currencyCode);
  if (monthId !== budgetMonthFor()) return null;
  const month = months.find((m) => m.id === monthId);
  const bills = month ? billsToCome(month, months.find((m) => m.id === addMonths(monthId, -1))) : [];
  if (!bills.length) return null;
  const total = bills.reduce((s, b) => s + b.amount, 0);
  return (
    <Pressable onPress={() => onOpenCategory(bills[0].categoryId)} accessibilityRole="button" style={({ pressed }) => [styles.card, { backgroundColor: pressed ? p.fill : p.elevated, borderColor: p.hairline }]}>
      <Feather name="clock" size={18} color={p.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[t.bodyStrong, { color: p.text }]}>{tr('{amount} of bills still to come', { amount: currency(total, code) })}</Text>
        <Text style={[t.caption, { color: p.textSecondary }]} numberOfLines={2}>
          {bills.map((b) => `${b.line} ${currency(b.amount, code)}`).join(' · ')}
        </Text>
      </View>
      <Feather name="chevron-right" size={16} color={p.textTertiary} />
    </Pressable>
  );
}

/**
 * In the first week of a month, last month in a few plain lines: spent against plan, what went over, what was
 * left and what was saved. "Got it" puts it away for good.
 */
export function MonthWrapCard({ monthId, onOpenMonth }: { monthId: string; onOpenMonth: (id: string) => void }) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const code = useBudgetStore((s) => s.preferences.currencyCode);
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  const current = budgetMonthFor();
  if (monthId !== current) return null;
  const period = monthPeriod(current);
  const left = daysLeftInPeriod(period);
  const total = Math.round((period.end.getTime() - period.start.getTime()) / 86400000) + 1;
  if (left === null || total - left >= 7) return null;
  const lastId = addMonths(current, -1);
  const last = months.find((m) => m.id === lastId);
  const dismissKey = `wrap:${lastId}`;
  if (!last || !last.categories.length || skip?.includes(dismissKey)) return null;
  const w = monthWrap(last);
  const money = (n: number) => currency(n, code);
  const name = getMonthLabel(lastId, appLocale());
  const gotIt = () => {
    const s = useBudgetStore.getState();
    s.updateSettings({ tidySkip: withSkips(s.settings.tidySkip, [dismissKey], budgetMonthFor()) });
  };
  const diff = w.planned - w.spent;
  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <Feather name="flag" size={18} color={p.accent} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[t.bodyStrong, { color: p.text }]}>{tr('{month} wrap-up', { month: name })}</Text>
        <Text style={[t.body, { color: p.text }]}>
          {tr('You spent {spent} of {planned}.', { spent: money(w.spent), planned: money(w.planned) })}{' '}
          {Math.abs(diff) >= 1 ? (diff > 0 ? tr('{amount} under budget.', { amount: money(diff) }) : tr('{amount} over budget.', { amount: money(-diff) })) : tr('Right on budget.')}
        </Text>
        {w.over.length > 0 && (
          <Text style={[t.caption, { color: p.negative }]}>
            {tr('Over: {list}', { list: w.over.slice(0, 3).map((o) => `${o.name} +${money(o.by)}`).join(' · ') })}
          </Text>
        )}
        {w.under.length > 0 && (
          <Text style={[t.caption, { color: p.positive }]}>
            {tr('Left over: {list}', { list: w.under.slice(0, 3).map((o) => `${o.name} ${money(o.by)}`).join(' · ') })}
          </Text>
        )}
        {w.saved > 0 && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Saved: {amount}', { amount: money(w.saved) })}</Text>}
        {w.over.length === 0 && <Text style={[t.caption, { color: p.positive }]}>{tr('Nothing went over budget.')}</Text>}
        <View style={styles.actions}>
          <Pressable onPress={() => onOpenMonth(lastId)} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Open {month}', { month: name })}</Text>
          </Pressable>
          <Pressable onPress={gotIt} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Got it')}</Text>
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
