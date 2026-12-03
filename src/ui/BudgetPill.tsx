import React from 'react';
import { Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore } from '../store/useBudgetStore';
import { useChrome, usePalette, type as t } from './theme';
import { tr } from '../i18n';

export function BudgetPill({ onPress }: { onPress: () => void }) {
  const p = usePalette();
  const outlined = useChrome() === 'today';
  const name = useBudgetStore((s) => s.budgets.find((b) => b.id === s.activeBudgetId)?.name ?? tr('Budget'));
  // With one budget there's nothing to switch to: its name (often a file name) would only take up the header.
  // Adding another is in Menu › Budget.
  const several = useBudgetStore((s) => s.budgets.length > 1);
  if (!several) return null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={tr('Budget: {name}. Switch budget', { name })}
      style={({ pressed }) => [
        styles.pill,
        outlined
          ? [styles.outlined, { backgroundColor: pressed ? p.fill : p.elevated, borderColor: p.hairline }]
          : { backgroundColor: pressed ? p.hairline : p.fill },
      ]}
    >
      <Text style={[t.caption, { color: p.text, fontWeight: '600', maxWidth: 130 }, outlined && { fontSize: 14 }]} numberOfLines={1}>
        {name}
      </Text>
      <Feather name="chevron-down" size={14} color={p.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  outlined: { height: 40, paddingHorizontal: 14, gap: 6, borderWidth: 1 },
});
