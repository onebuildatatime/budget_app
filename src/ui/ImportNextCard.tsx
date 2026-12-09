import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { getMonthLabel } from '../../budgetModel';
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
  const notNow = () => {
    const s = useBudgetStore.getState();
    s.updateSettings({ tidySkip: [...(s.settings.tidySkip ?? []), importNextKey(next)].slice(-500) });
  };
  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <Feather name="download" size={18} color={p.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Import {month}', { month: label })}</Text>
        <Text style={[t.caption, { color: p.textSecondary }]}>
          {trn(daysLeft, '{n} day left in this month. Add next month’s sheet when it’s ready.', '{n} days left in this month. Add next month’s sheet when it’s ready.')}
        </Text>
        <View style={styles.actions}>
          <Pressable onPress={onImport} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Choose file')}</Text>
          </Pressable>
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
  actions: { flexDirection: 'row', gap: space.lg, marginTop: space.xs },
  action: { minHeight: 44, justifyContent: 'center' },
});
