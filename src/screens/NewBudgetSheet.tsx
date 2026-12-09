import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore } from '../store/useBudgetStore';
import {
  compareMonthIds,
  createEmptyMonth,
  currency,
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
import { cleanAmountInput, toAmount } from './CategorySheet';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';

/** A month starts from a sheet (the usual way), from the month before, or from nothing. */
type Start = 'import' | 'copy' | 'empty';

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
  const [start, setStart] = useState<Start>('copy');
  const [income, setIncome] = useState('');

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
    setStart('import');
    setIncome(source ? source.monthlyLimit : '');
  }, [visible, initialMonthId]);

  const exists = months.some((m) => m.id === monthId);
  const recurringCount = source?.transactions.filter((x) => x.recurring).length ?? 0;
  const incomeValue = toAmount(income);

  const create = () => {
    let record: MonthRecord;
    if (start === 'copy' && source) {
      record = copyMonth(source, monthId, true, goals);
    } else {
      record = createEmptyMonth(monthId, String(incomeValue), currencyCode);
    }
    const nextGoals = record.transactions.reduce(
      (acc, tx) => applyGoalContribution(acc, record.categories, undefined, tx),
      goals,
    );
    updateState({ months: [...months, record].sort((a, b) => compareMonthIds(a.id, b.id)), goals: nextGoals });
    triggerHaptic('success');
    onCreated(monthId, start !== 'copy');
  };

  const options: { value: Start; title: string; detail: string; hidden?: boolean }[] = [
    {
      value: 'import',
      title: tr('Import a sheet'),
      detail: tr('The month’s plan and payments from a budget sheet, yearly file or bank export.'),
    },
    {
      value: 'copy',
      title: source ? tr('Copy {month}', { month: getMonthLabel(source.id, appLocale()) }) : tr('Copy a month'),
      detail: source
        ? [
            trn(source.categories.length, '{n} category', '{n} categories'),
            tr('{amount} income', { amount: currency(parseFloat(source.monthlyLimit), currencyCode) }),
            ...(recurringCount ? [trn(recurringCount, '{n} repeating item', '{n} repeating items')] : []),
          ].join(', ') +
          '. ' +
          tr("Other transactions aren't copied.")
        : '',
      hidden: !source,
    },
    { value: 'empty', title: tr('Start empty'), detail: tr('Just your income. Add categories yourself.') },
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
          <Text style={[t.body, { color: p.textSecondary, textAlign: 'center', marginVertical: space.lg }]}>
            {tr('{month} is already set up.', { month: getMonthLabel(monthId, appLocale()) })}
          </Text>
        ) : (
          <>
            {options
              .filter((o) => !o.hidden)
              .map((o) => {
                const selected = o.value === start;
                return (
                  <Pressable
                    key={o.value}
                    onPress={() => setStart(o.value)}
                    style={[
                      styles.option,
                      { borderColor: selected ? p.accent : p.hairline, backgroundColor: selected ? p.fill : 'transparent' },
                    ]}
                  >
                    <Feather
                      name={selected ? 'check-circle' : 'circle'}
                      size={20}
                      color={selected ? p.accent : p.textTertiary}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[t.bodyStrong, { color: p.text }]}>{o.title}</Text>
                      <Text style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{o.detail}</Text>
                    </View>
                  </Pressable>
                );
              })}

            {start === 'empty' && (
              <View style={styles.incomeRow}>
                <Text style={[t.body, { color: p.text, flex: 1 }]}>{tr('Monthly income')}</Text>
                <TextInput
                  value={income}
                  onChangeText={(v) => setIncome(cleanAmountInput(v))}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={p.textTertiary}
                  style={[t.amount, styles.input, { color: p.text, backgroundColor: p.fill }]}
                />
              </View>
            )}
          </>
        )}

        <View style={{ marginTop: space.lg }}>
          {exists ? (
            <Button label={tr('Open this month')} onPress={() => onCreated(monthId, false)} />
          ) : start === 'import' ? (
            <Button label={tr('Choose file')} onPress={onImport} />
          ) : (
            <Button
              label={tr('Create {month}', { month: getMonthLabel(monthId, appLocale()) })}
              onPress={create}
            />
          )}
        </View>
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
  incomeRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.md },
  input: {
    width: 128,
    textAlign: 'right',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: 8,
  },
});
