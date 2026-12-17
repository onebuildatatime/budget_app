import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { addMonths, getMonthLabel } from '../../budgetModel';
import { usePalette, type as t } from './theme';
import { appLocale } from '../logic/locale';
import { budgetMonthFor } from '../logic/period';
import { tr } from '../i18n';

export function MonthSwitcher({
  monthId,
  onChange,
  onOpenList,
}: {
  monthId: string;
  onChange: (id: string) => void;
  onOpenList?: () => void;
}) {
  const p = usePalette();
  const current = budgetMonthFor();

  const arrow = (dir: 'left' | 'right') => (
    <Pressable
      onPress={() => onChange(addMonths(monthId, dir === 'left' ? -1 : 1))}
      hitSlop={10}
      accessibilityLabel={dir === 'left' ? tr('Previous month') : tr('Next month')}
      style={({ pressed }) => [styles.arrow, { backgroundColor: pressed ? p.fill : 'transparent' }]}
    >
      <Feather name={`chevron-${dir}`} size={20} color={p.textSecondary} />
    </Pressable>
  );

  return (
    <View style={styles.row}>
      {arrow('left')}
      <Pressable
        onPress={onOpenList}
        disabled={!onOpenList}
        style={styles.label}
        accessibilityLabel={onOpenList ? tr('All months') : undefined}
      >
        <Text style={[t.bodyStrong, { color: p.text }]}>{getMonthLabel(monthId, appLocale())}</Text>
        {onOpenList && <Feather name="chevron-down" size={16} color={p.textSecondary} />}
      </Pressable>
      {arrow('right')}
      {/* Away from the month you're in, one tap brings you back. */}
      {monthId !== current && (
        <Pressable
          onPress={() => onChange(current)}
          hitSlop={8}
          accessibilityRole="button"
          style={({ pressed }) => [styles.back, { backgroundColor: pressed ? p.fill : 'transparent', borderColor: p.accent }]}
        >
          <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('This month')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  arrow: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  back: { marginLeft: 4, paddingHorizontal: 10, minHeight: 28, borderRadius: 14, borderWidth: 1, justifyContent: 'center' },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 120,
  },
});
