import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore } from '../store/useBudgetStore';
import {
  compareMonthIds,
  createEmptyMonth,
  getMonthLabel,
  type MonthRecord,
} from '../../budgetModel';
import { copyMonth } from '../logic/rollover';
import { applyGoalContribution } from '../logic/goals';
import { triggerHaptic } from '../utils/haptics';
import { usePalette, type as t, space } from '../ui/theme';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/primitives';
import { MonthSwitcher } from '../ui/MonthSwitcher';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';

export function NewBudgetSheet({
  visible,
  initialMonthId,
  onClose,
  onCreated,
  onImport,
}: {
  visible: boolean;
  initialMonthId: string;
  onClose: () => void;
  onCreated: (monthId: string, openEditor: boolean) => void;
  /** Opens the file picker: the month comes from its sheet. */
  onImport: () => void;
}) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const goals = useBudgetStore((s) => s.goals);
  const updateState = useBudgetStore((s) => s.updateState);

  const [monthId, setMonthId] = useState(initialMonthId);

  const withBudgets = useMemo(
    () => [...months].filter((m) => m.categories.length > 0).sort((a, b) => compareMonthIds(a.id, b.id)),
    [months],
  );
  // Copy the closest earlier month, or the earliest one if creating a month before all others.
  const source: MonthRecord | undefined =
    [...withBudgets].reverse().find((m) => compareMonthIds(m.id, monthId) < 0) ?? withBudgets[0];

  useEffect(() => {
    if (!visible) return;
    setMonthId(initialMonthId);
  }, [visible, initialMonthId]);

  const exists = months.some((m) => m.id === monthId);

  /** Each choice acts on one tap: importing opens the file picker; copying or starting empty creates the month. */
  const create = (start: 'copy' | 'empty') => {
    const record: MonthRecord = start === 'copy' && source ? copyMonth(source, monthId, true, goals) : createEmptyMonth(monthId, '0', currencyCode);
    const nextGoals = record.transactions.reduce((acc, tx) => applyGoalContribution(acc, record.categories, undefined, tx), goals);
    updateState({ months: [...months, record].sort((a, b) => compareMonthIds(a.id, b.id)), goals: nextGoals });
    triggerHaptic('success');
    onCreated(monthId, start !== 'copy');
  };

  const lines = source ? source.categories.reduce((n, c) => n + c.subcategories.length, 0) : 0;
  const options: { key: string; icon: keyof typeof Feather.glyphMap; title: string; detail: string; onPress: () => void }[] = [
    { key: 'import', icon: 'download', title: tr('Import a sheet'), detail: tr('The month’s plan and payments from a budget sheet, yearly file or bank export.'), onPress: onImport },
    ...(source
      ? [{
          key: 'copy',
          icon: 'copy' as const,
          title: tr('Copy {month}', { month: getMonthLabel(source.id, appLocale()) }),
          detail: [trn(source.categories.length, '{n} category', '{n} categories'), trn(lines, '{n} line', '{n} lines'), tr('the same budgets')].join(', ') + '. ' + tr('Payments aren’t copied.'),
          onPress: () => create('copy'),
        }]
      : []),
    { key: 'empty', icon: 'plus', title: tr('Start empty'), detail: tr('Add your categories yourself.'), onPress: () => create('empty') },
  ];

  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.content}>
        <View style={styles.titleRow}>
          <Text style={[t.title, { color: p.text }]}>{tr('Set up a month')}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={tr('Close')}>
            <Feather name="x" size={22} color={p.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.month}>
          <MonthSwitcher monthId={monthId} onChange={setMonthId} />
        </View>

        {exists ? (
          <>
            <Text style={[t.body, { color: p.textSecondary, textAlign: 'center', marginVertical: space.lg }]}>
              {tr('{month} is already set up.', { month: getMonthLabel(monthId, appLocale()) })}
            </Text>
            <Button label={tr('Open this month')} onPress={() => onCreated(monthId, false)} />
          </>
        ) : (
          options.map((o) => (
            <Pressable
              key={o.key}
              onPress={o.onPress}
              accessibilityRole="button"
              style={({ pressed }) => [styles.option, { borderColor: p.hairline, backgroundColor: pressed ? p.fill : 'transparent' }]}
            >
              <Feather name={o.icon} size={20} color={p.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[t.bodyStrong, { color: p.text }]}>{o.title}</Text>
                <Text style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{o.detail}</Text>
              </View>
              <Feather name="chevron-right" size={18} color={p.textTertiary} />
            </Pressable>
          ))
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.xl, paddingBottom: space.md },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.sm,
  },
  month: { alignItems: 'center', paddingVertical: space.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: space.sm,
  },
});
