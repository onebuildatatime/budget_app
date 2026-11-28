import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import type { CategoryBucket } from '../../budgetModel';
import { usePalette, type as t, space } from './theme';

/** Colours for template cards, taken from the current look. */
export function useTemplateColors() {
  const p = usePalette();
  // Looks with their own hero colour (like Forest & Lime) use it for the summary; others highlight with the accent.
  const distinctHero = p.hero !== p.elevated;
  return {
    selected: p.accent,
    onSelected: p.onAccent,
    panel: p.hero,
    panelBorder: p.heroBorder,
    onPanel: p.onHero,
    onPanelMuted: p.onHeroMuted,
    highlight: distinctHero ? p.heroAmount : p.accent,
    buckets: { needs: p.accent, wants: p.warning, savings: p.positive } as Record<CategoryBucket, string>,
    segments: [p.accent, p.positive, p.warning, p.textSecondary, p.textTertiary, p.hairline, p.fill],
  };
}

export type TemplateOption = {
  id: string;
  name: string;
  detail: string;
  icon: keyof typeof Feather.glyphMap;
  /** A short line under the bar, like "Saves 20%". */
  fact?: string;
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
              { backgroundColor: on ? c.selected : p.elevated, borderColor: on ? c.selected : p.hairline, opacity: pressed ? 0.85 : 1 },
            ]}
          >
            <View style={styles.cardTop}>
              <View style={[styles.icon, { backgroundColor: on ? 'rgba(255,255,255,0.16)' : p.fill }]}>
                <Feather name={o.icon} size={20} color={on ? c.onSelected : p.text} />
              </View>
              {on && <Feather name="check-circle" size={20} color={c.onSelected} />}
            </View>
            <Text style={[t.bodyStrong, { color: on ? c.onSelected : p.text }]}>{o.name}</Text>
            <Text style={[t.caption, { color: on ? c.onSelected : p.textSecondary, opacity: on ? 0.85 : 1, flexGrow: 1 }]}>{o.detail}</Text>
            <SplitBar segments={o.segments.map((s, i) => (on && i === 0 ? { ...s, color: c.onSelected } : s))} height={8} />
            {o.fact && <Text style={[t.caption, { color: on ? c.onSelected : p.textSecondary, fontWeight: '600', marginTop: space.xs }]}>{o.fact}</Text>}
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
    <View style={[styles.panel, { backgroundColor: c.panel, borderColor: c.panelBorder }]}>
      <Text style={[t.caption, { color: c.onPanelMuted }]}>{label}</Text>
      <View style={styles.amountRow} accessible accessibilityLabel={`${amount} ${suffix}`}>
        <Text style={[t.number, styles.amount, { color: c.highlight }]} adjustsFontSizeToFit numberOfLines={1}>{amount}</Text>
        <Text style={[t.body, { color: c.onPanelMuted }]}>{suffix}</Text>
      </View>
      <Text style={[t.caption, { color: c.onPanelMuted }]}>{note}</Text>
      {parts && parts.length > 0 && (
        <>
          <View style={{ marginTop: space.md }}>
            <SplitBar segments={parts} height={10} />
          </View>
          <View style={styles.legend}>
            {parts.map((part) => (
              <View key={part.label} style={{ flex: 1 }}>
                <Text style={[t.caption, { color: c.onPanelMuted }]}>{part.label}</Text>
                <Text style={[t.bodyStrong, { color: c.onPanel }]}>{part.value}</Text>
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
      style={[styles.pill, { backgroundColor: on ? c.selected : 'transparent', borderColor: on ? c.selected : p.hairline }]}
    >
      <Text style={[t.caption, { color: on ? c.onSelected : p.textSecondary, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: { flexBasis: '47%', flexGrow: 1, padding: space.md, borderRadius: 20, borderWidth: 1, gap: space.xs },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bar: { flexDirection: 'row', gap: 2, marginTop: space.sm },
  panel: { borderRadius: 24, borderWidth: 1, padding: space.xl, gap: 4 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  amount: { fontSize: 46, fontWeight: '700', letterSpacing: -1.5, fontVariant: ['tabular-nums'], flexShrink: 1 },
  legend: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  pill: { minWidth: 52, height: 30, paddingHorizontal: space.sm, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
