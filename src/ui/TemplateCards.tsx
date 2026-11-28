import React from 'react';
import { View, Text, Pressable, StyleSheet, useColorScheme } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { CategoryBucket } from '../../budgetModel';
import { usePalette, type as t, space } from './theme';

/** Deep green and lime used by the budget templates, in light and dark mode. */
export function useTemplateColors() {
  const dark = useColorScheme() === 'dark';
  return {
    ink: '#12392B',
    lime: '#D4F36A',
    onLime: '#12261B',
    onInk: '#F3F4EE',
    onInkMuted: '#C9D8CE',
    buckets: { needs: dark ? '#6FA585' : '#12392B', wants: '#E2A23D', savings: '#A8D46A' } as Record<CategoryBucket, string>,
    segments: [dark ? '#6FA585' : '#12392B', '#4E8A66', '#A8D46A', '#E2A23D', '#6B8FCB', '#C9CDBF', '#C77DA0'],
  };
}

export type TemplateOption = {
  id: string;
  name: string;
  detail: string;
  icon: keyof typeof Feather.glyphMap;
  segments: { share: number; color: string }[];
};

/** Two columns of template cards; each shows how it splits the money. */
export function TemplateGrid({ options, selected, onSelect }: { options: TemplateOption[]; selected: string | null; onSelect: (id: string) => void }) {
  const p = usePalette();
  const c = useTemplateColors();
  return (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {options.map((o) => {
        const on = o.id === selected;
        return (
          <Pressable
            key={o.id}
            onPress={() => onSelect(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${o.name}. ${o.detail}`}
            style={({ pressed }) => [
              styles.card,
              { backgroundColor: on ? c.ink : p.elevated, borderColor: on ? c.ink : p.hairline, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <View style={styles.cardTop}>
              <View style={[styles.icon, { backgroundColor: on ? 'rgba(212,243,106,0.16)' : p.fill }]}>
                <Feather name={o.icon} size={20} color={on ? c.lime : p.text} />
              </View>
              {on && <Feather name="check-circle" size={20} color={c.lime} />}
            </View>
            <Text style={[t.bodyStrong, { color: on ? c.onInk : p.text }]}>{o.name}</Text>
            <Text style={[t.caption, { color: on ? c.onInkMuted : p.textSecondary, flexGrow: 1 }]}>{o.detail}</Text>
            <SplitBar segments={o.segments.map((s, i) => (on && i === 0 ? { ...s, color: c.onInk } : s))} height={8} />
          </Pressable>
        );
      })}
    </View>
  );
}

export function SplitBar({ segments, height }: { segments: { share: number; color: string }[]; height: number }) {
  return (
    <View style={[styles.bar, { height }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {segments.filter((s) => s.share > 0).map((s, i) => (
        <View key={i} style={{ flex: s.share, borderRadius: 2, backgroundColor: s.color }} />
      ))}
    </View>
  );
}

/** The green summary: a big per-day figure, a note, and a split of where the money goes. */
export function SummaryPanel({
  label,
  amount,
  suffix,
  note,
  parts,
}: {
  label: string;
  amount: string;
  suffix: string;
  note: string;
  parts?: { label: string; value: string; share: number; color: string }[];
}) {
  const c = useTemplateColors();
  return (
    <View style={[styles.panel, { backgroundColor: c.ink }]}>
      <Text style={[t.caption, { color: c.onInkMuted }]}>{label}</Text>
      <View style={styles.amountRow} accessible accessibilityLabel={`${amount} ${suffix}`}>
        <Text style={[styles.amount, { color: c.lime }]} adjustsFontSizeToFit numberOfLines={1}>{amount}</Text>
        <Text style={[t.body, { color: c.onInkMuted }]}>{suffix}</Text>
      </View>
      <Text style={[t.caption, { color: c.onInkMuted }]}>{note}</Text>
      {parts && parts.length > 0 && (
        <>
          <View style={{ marginTop: space.md }}>
            <SplitBar segments={parts} height={10} />
          </View>
          <View style={styles.legend}>
            {parts.map((part) => (
              <View key={part.label} style={{ flex: 1 }}>
                <Text style={[t.caption, { color: c.onInkMuted }]}>{part.label}</Text>
                <Text style={[t.bodyStrong, { color: c.onInk }]}>{part.value}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

/** A small on/off pill, such as "Bill" on a category. */
export function TogglePill({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const p = usePalette();
  const c = useTemplateColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      style={[styles.pill, { backgroundColor: on ? c.ink : 'transparent', borderColor: on ? c.ink : p.hairline }]}
    >
      <Text style={[t.caption, { color: on ? c.lime : p.textSecondary, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: { flexBasis: '47%', flexGrow: 1, padding: space.md, borderRadius: 20, borderWidth: 1, gap: space.xs },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', gap: 2, marginTop: space.sm },
  panel: { borderRadius: 24, padding: space.xl, gap: 4 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  amount: { fontSize: 46, fontWeight: '700', letterSpacing: -1.5, fontVariant: ['tabular-nums'], flexShrink: 1 },
  legend: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  pill: { minWidth: 52, height: 30, paddingHorizontal: space.sm, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
