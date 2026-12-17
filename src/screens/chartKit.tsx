import React from 'react';
import { View, Text, StyleSheet, Pressable, useWindowDimensions } from 'react-native';
import type { MonthRecord } from '../../budgetModel';
import { isOver, isSavingsCategory } from '../logic/over';
import { appLocale } from '../logic/locale';
import { type as t, space, type Palette } from '../ui/theme';
import { tr } from '../i18n';

/** The pieces every look's charts are built from: the card, the legend key, colours per category and the words. */

export type Money = (n: number) => string;
/** Opens a month from a year chart. */
export type OnMonth = (monthId: string) => void;

/**
 * Invisible tap areas laid over a year chart, one column per month, so tapping a month's mark opens that month.
 * `slots` give each column's month (null: nothing to open) left to right, sharing the width evenly.
 */
export function MonthTaps({ slots, height, onMonth }: { slots: (string | null)[]; height: number; onMonth?: OnMonth }) {
  if (!onMonth) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { height, flexDirection: 'row' }]}>
      {slots.map((id, i) =>
        id ? (
          <Pressable key={id} style={{ flex: 1 }} onPress={() => onMonth(id)} accessibilityRole="button" accessibilityLabel={monthLong(id)} />
        ) : (
          <View key={`none-${i}`} style={{ flex: 1 }} pointerEvents="none" />
        ),
      )}
    </View>
  );
}

/** A colour per category for good: the look's chart colours go to the categories with the most spending over all
 * your history, so a category keeps its colour from month to month and year to year. */
export function categoryColors(months: MonthRecord[], series: string[]): Map<string, string> {
  const total = new Map<string, number>();
  for (const m of months) {
    const names = new Map(m.categories.map((c) => [c.id, c.name]));
    for (const tx of m.transactions) {
      const name = tx.kind === 'income' ? undefined : names.get(tx.categoryId);
      if (name) total.set(name, (total.get(name) ?? 0) + tx.amount);
    }
  }
  const ranked = [...total.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  return new Map(ranked.slice(0, series.length).map((name, i) => [name, series[i]]));
}

export function useChartWidth() {
  const { width } = useWindowDimensions();
  return Math.min(width, 520) - space.lg * 4;
}

/**
 * A chart's card. Under the title, `takeaway` says what the chart shows in a plain sentence, so the chart is
 * optional; `caption` (how to read the shapes) comes after, smaller. VoiceOver reads it as one element: the title,
 * the takeaway, the caption and `summary`, the chart's numbers in words.
 */
export function ChartCard({ title, takeaway, caption, summary, p, children }: { title: string; takeaway?: string; caption?: string; summary?: string; p: Palette; children: React.ReactNode }) {
  return (
    <View
      style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={[title, takeaway, caption, summary].filter(Boolean).join('. ')}
    >
      <Text style={[t.bodyStrong, { color: p.text }]}>{title}</Text>
      {takeaway ? <Text style={[t.body, { color: p.text, marginTop: 4 }]}>{takeaway}</Text> : null}
      {caption ? <Text style={[t.caption, { color: takeaway ? p.textTertiary : p.textSecondary, marginTop: 4 }]}>{caption}</Text> : null}
      <View style={{ marginTop: space.md }}>{children}</View>
    </View>
  );
}

/** A legend item. `fill`: stretch so the value sits at the right edge (in a list), rather than flowing in a row. */
export function Key({ color, label, value, p, fill = false }: { color: string; label: string; value?: string; p: Palette; fill?: boolean }) {
  return (
    <View style={[styles.key, fill && { alignSelf: 'stretch' }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[t.caption, { color: p.text }, fill ? { flex: 1 } : { flexShrink: 1 }]} numberOfLines={1}>{label}</Text>
      {value ? <Text style={[t.caption, { color: p.textSecondary }]}>{value}</Text> : null}
    </View>
  );
}

/** Category or month rows in words: "Travel, €400 of €370, €30 over". */
export function rowsSummary(rows: { name: string; spent: number; planned: number }[], money: Money) {
  return rows
    .map((r) => {
      const base = r.planned > 0 ? tr('{name}, {spent} of {planned}', { name: r.name, spent: money(r.spent), planned: money(r.planned) }) : `${r.name}, ${money(r.spent)}`;
      if (!isOver(r.spent, r.planned)) return base;
      return isSavingsCategory(r) ? `${base}, ${tr('{amount} extra saved', { amount: money(r.spent - r.planned) })}` : `${base}, ${tr('{amount} over', { amount: money(r.spent - r.planned) })}`;
    })
    .join('; ');
}

export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const monthLetter = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'narrow' });
export const monthLong = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'long' });
export const monthShort = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'short' });

/** Spending per category in a month (expenses only), with its plan. */
export function categoryTotals(month: MonthRecord) {
  return month.categories
    .map((c) => ({
      name: c.name,
      bucket: c.bucket,
      saving: c.saving,
      planned: c.planned,
      spent: month.transactions.filter((x) => x.kind !== 'income' && x.categoryId === c.id).reduce((s, x) => s + x.amount, 0),
    }))
    .filter((c) => c.planned > 0 || c.spent > 0);
}


const styles = StyleSheet.create({
  card: { marginHorizontal: space.lg, marginTop: space.md, padding: space.lg, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  dot: { width: 9, height: 9, borderRadius: 5 },
});
