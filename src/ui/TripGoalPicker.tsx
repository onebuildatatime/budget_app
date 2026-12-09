import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { currency } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { tr } from '../i18n';
import { Chip } from './primitives';
import { usePalette, type as t, space } from './theme';
import { useGoalMoney } from './useGoalMoney';

/**
 * Which goal pays for a trip: the trip's payments come out of its savings. Picking one passes on what's left in it,
 * so the trip's budget can start from that.
 */
export function TripGoalPicker({ value, onChange, homeCurrency }: { value?: string; onChange: (goalId: string | undefined, left: number) => void; homeCurrency: string }) {
  const p = usePalette();
  const goals = useBudgetStore((s) => s.goals);
  const money = useGoalMoney();
  if (!goals.length) return null;
  return (
    <View>
      <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Paid from a goal')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label={tr('None')} selected={!value} onPress={() => onChange(undefined, 0)} />
        {goals.map((g) => {
          const left = money.left(g);
          return (
            <Chip
              key={g.id}
              label={tr('{name} · {amount} left', { name: g.name, amount: currency(left, homeCurrency) })}
              selected={value === g.id}
              onPress={() => onChange(g.id, left)}
            />
          );
        })}
      </ScrollView>
      <Text style={[t.caption, { color: p.textTertiary, marginTop: space.xs }]}>
        {tr('What you spend on the trip comes out of the money saved in the goal.')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { marginTop: space.lg, marginBottom: space.sm },
  chips: { gap: space.sm },
});
