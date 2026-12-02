import React from 'react';
import { isOver } from '../logic/over';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { getMonthLabel, type MonthRecord } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import type { CategoryYear, YearMonth } from '../logic/yearInsights';
import { appLocale } from '../logic/locale';
import { arcPath, fade, polar } from '../ui/arcs';
import { treemap } from '../logic/treemap';
import { type as t, space, type LookId, type Palette } from '../ui/theme';
import { tr } from '../i18n';

/**
 * Each look's own charts for Insights: the same numbers, drawn in the look's visual language. Every chart answers
 * one question, says it in its title, and writes the key figures as text (colour is never the only cue).
 */

type Money = (n: number) => string;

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

function useChartWidth() {
  const { width } = useWindowDimensions();
  return Math.min(width, 520) - space.lg * 4;
}

/**
 * A chart's card. VoiceOver reads it as one element: the title, the caption and `summary`, the chart's numbers in
 * words, so nothing in it depends on seeing the shapes or the colours.
 */
function ChartCard({ title, caption, summary, p, children }: { title: string; caption?: string; summary?: string; p: Palette; children: React.ReactNode }) {
  return (
    <View
      style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={[title, caption, summary].filter(Boolean).join('. ')}
    >
      <Text style={[t.bodyStrong, { color: p.text }]}>{title}</Text>
      {caption ? <Text style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{caption}</Text> : null}
      <View style={{ marginTop: space.md }}>{children}</View>
    </View>
  );
}

/** A legend item. `fill`: stretch so the value sits at the right edge (in a list), rather than flowing in a row. */
function Key({ color, label, value, p, fill = false }: { color: string; label: string; value?: string; p: Palette; fill?: boolean }) {
  return (
    <View style={[styles.key, fill && { alignSelf: 'stretch' }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[t.caption, { color: p.text }, fill ? { flex: 1 } : { flexShrink: 1 }]} numberOfLines={1}>{label}</Text>
      {value ? <Text style={[t.caption, { color: p.textSecondary }]}>{value}</Text> : null}
    </View>
  );
}

/** Category or month rows in words: "Travel, €400 of €370, €30 over". */
function rowsSummary(rows: { name: string; spent: number; planned: number }[], money: Money) {
  return rows
    .map((r) => {
      const base = r.planned > 0 ? tr('{name}, {spent} of {planned}', { name: r.name, spent: money(r.spent), planned: money(r.planned) }) : `${r.name}, ${money(r.spent)}`;
      return isOver(r.spent, r.planned) ? `${base}, ${tr('{amount} over', { amount: money(r.spent - r.planned) })}` : base;
    })
    .join('; ');
}

/** Stripes laid over an over-budget arc, so "over" shows without telling red apart. */
function OverStripes({ d, width, p }: { d: string; width: number; p: Palette }) {
  return <Path d={d} stroke={p.elevated} strokeOpacity={0.55} strokeWidth={width} strokeDasharray="2 3" fill="none" />;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;
const monthLetter = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'narrow' });

/** Spending per category in a month (expenses only), with its plan. */
function categoryTotals(month: MonthRecord) {
  return month.categories
    .map((c) => ({
      name: c.name,
      planned: c.planned,
      spent: month.transactions.filter((x) => x.kind !== 'income' && x.categoryId === c.id).reduce((s, x) => s + x.amount, 0),
    }))
    .filter((c) => c.planned > 0 || c.spent > 0);
}

// ---------------------------------------------------------------------------------------------------------------
// Month

export const MonthSignature = React.memo(function MonthSignature({ month, months, p, money }: { month: MonthRecord; months: MonthRecord[]; p: Palette; money: Money }) {
  const look = useBudgetStore((s) => s.settings.look) as LookId;
  const colors = React.useMemo(() => categoryColors(months, p.series), [months, p.series]);
  switch (look) {
    case 'refined':
      return <DotRows rows={budgeted(month)} p={p} money={money} />;
    case 'copper':
      return <Jars rows={budgeted(month)} colors={colors} p={p} money={money} />;
    case 'midnight':
      return <Moons rows={budgeted(month)} p={p} money={money} />;
    case 'evergreen':
      return <CategoryGauges rows={categoryTotals(month)} title={tr('How full is each envelope?')} p={p} money={money} />;
    case 'forest':
      return <BudgetTiles rows={budgeted(month)} colors={colors} p={p} money={money} />;
    default:
      return <NestedRings month={month} colors={colors} p={p} money={money} />;
  }
});

/** Circle: each category a ring, filling toward its budget. */
function NestedRings({ month, colors, p, money }: { month: MonthRecord; colors: Map<string, string>; p: Palette; money: Money }) {
  const all = budgeted(month);
  const rows = all.slice(0, 5);
  const rest = all.slice(5);
  if (!rows.length) return null;
  const size = 164;
  const width = 11;
  const gap = 4;
  const c = size / 2;
  return (
    <ChartCard title={tr('How far into each budget?')} caption={tr('Each ring fills toward its category’s budget.')} summary={rowsSummary(all, money)} p={p}>
      <View style={styles.row}>
        <Svg width={size} height={size}>
          {rows.map((r, i) => {
            const radius = c - width / 2 - i * (width + gap);
            const color = colors.get(r.name) ?? p.seriesOther;
            const share = r.planned > 0 ? Math.min(1, r.spent / r.planned) : 0;
            return (
              <G key={r.name}>
                <Circle cx={c} cy={c} r={radius} stroke={fade(color, 0.16)} strokeWidth={width} fill="none" />
                {share > 0.003 && <Path d={arcPath(c, c, radius, 0, share * 360)} stroke={isOver(r.spent, r.planned) ? p.negative : color} strokeWidth={width} strokeLinecap="round" fill="none" />}
                {isOver(r.spent, r.planned) && <OverStripes d={arcPath(c, c, radius, 0, 359.9)} width={width} p={p} />}
              </G>
            );
          })}
        </Svg>
        <View style={{ flex: 1, gap: 6 }}>
          {rows.map((r) => (
            <Key key={r.name} fill color={colors.get(r.name) ?? p.seriesOther} label={r.name} value={standingText(r, money)} p={p} />
          ))}
        </View>
      </View>
      {rest.length > 0 && (
        <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>
          {tr('Also: {list}', { list: rest.map((r) => `${r.name} ${standingText(r, money)}`).join(' · ') })}
        </Text>
      )}
    </ChartCard>
  );
}

type Row = { name: string; planned: number; spent: number };

/** Categories with a budget this month, biggest budget first: the rows every "how full" chart draws. */
const budgeted = (month: MonthRecord): Row[] => categoryTotals(month).filter((c) => c.planned > 0).sort((a, b) => b.planned - a.planned);

/** Where a category stands: share of its budget, over (by enough to matter), or done (paid as planned). */
function standing(r: Row) {
  const ratio = r.planned > 0 ? r.spent / r.planned : 0;
  const over = isOver(r.spent, r.planned);
  const done = !over && Math.abs(r.spent - r.planned) <= Math.max(5, r.planned * 0.02) && r.spent >= r.planned * 0.98;
  return { ratio, over, done };
}
/** "€30 over", "Done" or "47%"; `compact` writes over as "+€30" where space is tight. */
const standingText = (r: Row, money: Money, compact = false) => {
  const s = standing(r);
  return s.over ? (compact ? `+${money(r.spent - r.planned)}` : tr('{amount} over', { amount: money(r.spent - r.planned) })) : s.done ? tr('Done') : pct(s.ratio);
};

/** Refined: each budget as a row of ten dots, one per tenth spent; dots past the tenth show what went over. */
function DotRows({ rows, p, money, compact = false, title = tr('How far into each budget?'), caption = tr('Each dot is a tenth of the budget.') }: { rows: Row[]; p: Palette; money: Money; compact?: boolean; title?: string; caption?: string }) {
  if (!rows.length) return null;
  const w = useChartWidth();
  const dotsW = Math.min(150, w * 0.45);
  const step = dotsW / 10;
  const d = Math.min(10, step - 4);
  return (
    <ChartCard title={title} caption={caption} summary={rowsSummary(rows, money)} p={p}>
      <View style={{ gap: 10 }}>
        {rows.map((r) => {
          const s = standing(r);
          const filled = Math.min(10, Math.round(s.ratio * 10));
          const extra = s.over ? Math.min(3, Math.max(1, Math.round((s.ratio - 1) * 10))) : 0;
          return (
            <View key={r.name} style={styles.dotRow}>
              <Text style={[t.caption, { color: p.text, flex: 1 }]} numberOfLines={1}>{r.name}</Text>
              <Svg width={dotsW + extra * step} height={d}>
                {Array.from({ length: 10 + extra }, (_, i) => (
                  <Circle
                    key={i}
                    cx={i * step + d / 2}
                    cy={d / 2}
                    r={d / 2}
                    fill={i >= 10 ? p.negative : i < filled ? (s.done ? p.positive : p.accent) : 'transparent'}
                    stroke={i < filled || i >= 10 ? 'none' : p.textTertiary}
                    strokeWidth={1}
                  />
                ))}
              </Svg>
              <Text style={[t.caption, styles.dotValue, { color: s.over ? p.negative : s.done ? p.positive : p.textSecondary }]} numberOfLines={1}>{standingText(r, money, compact)}</Text>
            </View>
          );
        })}
      </View>
    </ChartCard>
  );
}

/** Copper: each budget a glass jar, filling up in the category's colour; an over-full jar spills over in red. */
function Jars({ rows, colors, p, money, perRow = 4, title = tr('How full is each jar?'), caption = tr('Each jar holds one budget.') }: { rows: Row[]; colors: Map<string, string>; p: Palette; money: Money; perRow?: number; title?: string; caption?: string }) {
  if (!rows.length) return null;
  const w = useChartWidth();
  const gapX = perRow > 4 ? space.sm : space.md;
  const cell = Math.floor((w - (perRow - 1) * gapX) / perRow) - 1;
  const jarW = Math.min(46, cell - 8);
  const jarH = perRow > 4 ? 70 : 86;
  const top = 8; // room for the spill
  return (
    <ChartCard title={title} caption={caption} summary={rowsSummary(rows, money)} p={p}>
      <View style={[styles.grid, { rowGap: space.lg, columnGap: gapX }]}>
        {rows.map((r, i) => {
          const s = standing(r);
          const color = colors.get(r.name) ?? (colors.size ? p.seriesOther : p.accent);
          const level = Math.min(1, s.ratio) * (jarH - 4);
          const id = `jar${perRow}-${i}`;
          return (
            <View key={r.name} style={{ width: cell, alignItems: 'center' }}>
              <Text style={[t.caption, { color: s.over ? p.negative : p.text, fontWeight: '700', marginBottom: 4 }]} numberOfLines={1}>{standingText(r, money, perRow > 4)}</Text>
              <Svg width={jarW + 4} height={jarH + top + 2}>
                <Defs>
                  <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={color} stopOpacity={1} />
                    <Stop offset="1" stopColor={color} stopOpacity={0.55} />
                  </LinearGradient>
                </Defs>
                {s.over && <Rect x={2} y={0} width={jarW} height={top + 10} rx={8} fill={p.negative} />}
                {s.over && <OverStripes d={`M 2 ${(top + 10) / 2} L ${jarW + 2} ${(top + 10) / 2}`} width={top + 10} p={p} />}
                <Rect x={2} y={top} width={jarW} height={jarH} rx={12} fill={fade(color, 0.12)} stroke={fade(color, 0.5)} strokeWidth={1.5} />
                {level > 1 && <Rect x={4} y={top + jarH - 2 - level} width={jarW - 4} height={level} rx={10} fill={`url(#${id})`} />}
                {/* A glint down the glass. */}
                <Rect x={8} y={top + 8} width={3} height={jarH * 0.45} rx={1.5} fill={p.text} fillOpacity={0.12} />
              </Svg>
              <Text style={[styles.tiny, { color: p.textSecondary, marginTop: 4, textAlign: 'center' }]} numberOfLines={2}>{r.name}</Text>
            </View>
          );
        })}
      </View>
    </ChartCard>
  );
}

/**
 * Midnight: each budget a moon that waxes as it's spent. A full moon is a budget used up; a red "blood moon" went
 * over. Drawn over a faint field of stars.
 */
function Moons({ rows, p, money, perRow = 4, title = tr('How full is each moon?'), caption = tr('Each budget is a moon: full when it’s used up, red when it went over.') }: { rows: Row[]; p: Palette; money: Money; perRow?: number; title?: string; caption?: string }) {
  if (!rows.length) return null;
  const w = useChartWidth();
  const gapX = perRow > 4 ? space.xs : space.md;
  const cell = Math.floor((w - (perRow - 1) * gapX) / perRow) - 1;
  const size = Math.min(perRow > 4 ? 40 : 54, cell - 10);
  const lines = Math.ceil(rows.length / perRow);
  const cellH = size + 58;
  return (
    <ChartCard title={title} caption={caption} summary={rowsSummary(rows, money)} p={p}>
      <View>
        <Stars width={w} height={lines * cellH} p={p} />
        <View style={[styles.grid, { rowGap: space.sm, columnGap: gapX }]}>
          {rows.map((r) => {
            const s = standing(r);
            return (
              <View key={r.name} style={{ width: cell, alignItems: 'center' }}>
                <Moon size={size} ratio={s.ratio} over={s.over} p={p} />
                <Text style={[t.caption, { color: s.over ? p.negative : s.done ? p.positive : p.text, fontWeight: '700', marginTop: 6 }]} numberOfLines={1}>{standingText(r, money, perRow > 4)}</Text>
                <Text style={[styles.tiny, { color: p.textSecondary, textAlign: 'center' }]} numberOfLines={2}>{r.name}</Text>
              </View>
            );
          })}
        </View>
      </View>
    </ChartCard>
  );
}

/** A moon lit from the right by `ratio` (0 new, 0.5 half, 1 full), glowing when full; red past its budget. */
function Moon({ size, ratio, over, p }: { size: number; ratio: number; over: boolean; p: Palette }) {
  const pad = 6;
  const r = size / 2;
  const c = r + pad;
  const f = Math.max(0, Math.min(1, ratio));
  const light = over ? p.negative : '#F4EBD0';
  // The lit side: the right half of the disc, then back up along the terminator (an ellipse), which bulges left
  // once more than half is lit.
  const rx = Math.abs(1 - 2 * f) * r;
  const lit = `M ${c} ${c - r} A ${r} ${r} 0 0 1 ${c} ${c + r} A ${rx} ${r} 0 0 ${f > 0.5 ? 1 : 0} ${c} ${c - r} Z`;
  const full = f >= 0.98 || over;
  return (
    <Svg width={size + pad * 2} height={size + pad * 2}>
      {full && <Circle cx={c} cy={c} r={r + 5} fill={light} fillOpacity={0.14} />}
      {full && <Circle cx={c} cy={c} r={r + 2.5} fill={light} fillOpacity={0.2} />}
      <Circle cx={c} cy={c} r={r} fill={fade(p.text, 0.07)} stroke={fade(p.text, 0.18)} strokeWidth={1} />
      {f > 0.01 && (full ? <Circle cx={c} cy={c} r={r} fill={light} /> : <Path d={lit} fill={light} />)}
      {/* Craters, faint, so the moon reads as one. */}
      {f > 0.6 && <Circle cx={c + r * 0.3} cy={c - r * 0.25} r={r * 0.16} fill={p.bg} fillOpacity={0.1} />}
      {f > 0.85 && <Circle cx={c - r * 0.25} cy={c + r * 0.3} r={r * 0.11} fill={p.bg} fillOpacity={0.1} />}
    </Svg>
  );
}

/** A faint field of stars behind a chart, the same every time. */
function Stars({ width, height, p }: { width: number; height: number; p: Palette }) {
  let seed = 7;
  const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const stars = Array.from({ length: Math.round((width * height) / 1400) }, () => ({ x: rand() * width, y: rand() * height, r: 0.5 + rand() * 1.1, o: 0.15 + rand() * 0.45 }));
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {stars.map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={p.text} fillOpacity={s.o} />)}
    </Svg>
  );
}

/** Forest: budgets as tiles sized by what they hold, each filling from the ground up like a garden bed. */
function BudgetTiles({ rows, colors, p, money, title = tr('How full is each budget?'), caption = tr('Bigger tiles hold bigger budgets.') }: { rows: Row[]; colors: Map<string, string>; p: Palette; money: Money; title?: string; caption?: string }) {
  const w = useChartWidth();
  const h = 220;
  const tiles = treemap(rows, (r) => r.planned, w, h);
  if (!tiles.length) return null;
  const gap = 3;
  return (
    <ChartCard title={title} caption={caption} summary={rowsSummary(rows, money)} p={p}>
      <View style={{ width: w, height: h }}>
        <Svg width={w} height={h}>
          {tiles.map(({ item: r, x, y, width, height }) => {
            const s = standing(r);
            const color = s.over ? p.negative : colors.get(r.name) ?? p.seriesOther;
            const tw = Math.max(0, width - gap);
            const th = Math.max(0, height - gap);
            const level = Math.min(1, s.ratio) * th;
            return (
              <G key={r.name}>
                <Rect x={x} y={y} width={tw} height={th} rx={8} fill={fade(color, 0.14)} />
                {level > 0.5 && <Rect x={x} y={y + th - level} width={tw} height={level} rx={level >= th - 1 ? 8 : 2} fill={fade(color, 0.6)} />}
                {s.over && <Rect x={x + 1} y={y + 1} width={tw - 2} height={th - 2} rx={7} fill="none" stroke={p.negative} strokeWidth={2} />}
              </G>
            );
          })}
        </Svg>
        {tiles.map(({ item: r, x, y, width, height }) =>
          width > 54 && height > 34 ? (
            <View key={r.name} style={[styles.tileLabel, { left: x + 6, top: y + 5, width: width - gap - 12 }]} pointerEvents="none">
              <Text style={[t.caption, { color: p.text, fontWeight: '600' }]} numberOfLines={height > 56 ? 2 : 1}>{r.name}</Text>
              <Text style={[styles.tiny, { color: p.text }]} numberOfLines={1}>{standingText(r, money)}</Text>
            </View>
          ) : null,
        )}
      </View>
      {tiles.some((x) => !(x.width > 54 && x.height > 34)) && (
        <View style={styles.legendWrap}>
          {tiles.filter((x) => !(x.width > 54 && x.height > 34)).map(({ item: r }) => (
            <Key key={r.name} color={standing(r).over ? p.negative : colors.get(r.name) ?? p.seriesOther} label={r.name} value={standingText(r, money)} p={p} />
          ))}
        </View>
      )}
    </ChartCard>
  );
}
/** Evergreen: a half gauge for each category. */
function CategoryGauges({ rows, title, p, money }: { rows: { name: string; planned: number; spent: number }[]; title: string; p: Palette; money: Money }) {
  const shown = rows.filter((r) => r.planned > 0).sort((a, b) => b.planned - a.planned).slice(0, 8);
  if (!shown.length) return null;
  const w = useChartWidth();
  const cell = Math.floor((w - space.md) / 2) - 1;
  const size = Math.min(cell, 140);
  const stroke = 12;
  return (
    <ChartCard title={title} summary={rowsSummary(shown, money)} p={p}>
      <View style={styles.grid}>
        {shown.map((r) => {
          const ratio = r.spent / r.planned;
          const over = isOver(r.spent, r.planned);
          // Paid as planned, or within a euro or two of it.
          const done = !over && Math.abs(r.spent - r.planned) <= Math.max(5, r.planned * 0.02) && r.spent >= r.planned * 0.98;
          const color = over ? p.negative : done ? p.positive : ratio >= 0.85 ? p.warning : p.positive;
          const c = size / 2;
          const rad = c - stroke / 2;
          return (
            <View key={r.name} style={{ width: cell, alignItems: 'center' }}>
              <Svg width={size} height={size / 2 + stroke / 2 + 2}>
                <Path d={arcPath(c, c, rad, -90, 90)} stroke={p.fill} strokeWidth={stroke} strokeLinecap="round" fill="none" />
                {ratio > 0.003 && <Path d={arcPath(c, c, rad, -90, -90 + Math.min(1, ratio) * 180)} stroke={color} strokeWidth={stroke} strokeLinecap="round" fill="none" />}
                {over && <OverStripes d={arcPath(c, c, rad, -90, 90)} width={stroke} p={p} />}
                {(() => {
                  const [nx, ny] = polar(c, c, rad - stroke, -90 + Math.min(1, ratio) * 180);
                  return <Line x1={c} y1={c} x2={nx} y2={ny} stroke={p.text} strokeWidth={2} strokeLinecap="round" />;
                })()}
                <Circle cx={c} cy={c} r={4} fill={p.text} />
              </Svg>
              <Text style={[t.bodyStrong, { color: over ? p.negative : p.text, marginTop: 2 }]}>{over ? tr('{amount} over', { amount: money(r.spent - r.planned) }) : done ? tr('Done') : pct(ratio)}</Text>
              <Text style={[t.caption, { color: p.textSecondary }]} numberOfLines={1}>{r.name}</Text>
            </View>
          );
        })}
      </View>
    </ChartCard>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Year

export const YearSignature = React.memo(function YearSignature({ year, months, categories, allMonths, p, money }: { year: number; months: YearMonth[]; categories: CategoryYear[]; allMonths: MonthRecord[]; p: Palette; money: Money }) {
  const look = useBudgetStore((s) => s.settings.look) as LookId;
  const colors = React.useMemo(() => categoryColors(allMonths, p.series), [allMonths, p.series]);
  const known = months.filter((m) => m.exists);
  if (!known.length) return null;
  switch (look) {
    case 'refined':
      return <DotRows rows={monthRows(months)} compact title={tr('Each month against its budget')} caption={tr('Each dot is a tenth of that month’s budget.')} p={p} money={money} />;
    case 'copper':
      return <Jars rows={monthRows(months)} colors={new Map()} perRow={6} title={tr('Your year in jars')} caption={tr('One jar per month, filled toward its budget.')} p={p} money={money} />;
    case 'midnight':
      return <Moons rows={monthRows(months)} perRow={6} title={tr('Your year in moons')} caption={tr('One moon per month: full when its budget was used, red when it went over.')} p={p} money={money} />;
    case 'evergreen':
      return <YearGauges months={months} categories={categories} p={p} money={money} />;
    case 'forest':
      return <BudgetTiles rows={categories.filter((c) => c.plannedToDate > 0).sort((a, b) => b.plannedToDate - a.plannedToDate).map((c) => ({ name: c.name, planned: c.plannedToDate, spent: c.spentPlanned }))} colors={colors} title={tr('Your year’s budgets')} caption={tr('Bigger tiles hold bigger budgets; each fills with the year’s spending.')} p={p} money={money} />;
    default:
      return <YearRing year={year} months={months} p={p} money={money} />;
  }
});

/** The year's months with a budget, as rows for the "how full" charts. */
const monthRows = (months: YearMonth[]): Row[] =>
  months.filter((m) => m.exists && m.planned > 0).map((m) => ({ name: new Date(Number(m.monthId.slice(0, 4)), Number(m.monthId.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'short' }), planned: m.planned, spent: m.spent }));

/** Circle: the year as a ring of months, each filling toward its budget. */
function YearRing({ year, months, p, money }: { year: number; months: YearMonth[]; p: Palette; money: Money }) {
  const size = 230;
  const c = size / 2;
  const r = 86;
  const width = 18;
  const spent = months.reduce((s, m) => s + m.spent, 0);
  const onBudget = months.filter((m) => m.exists && m.planned > 0 && !isOver(m.spent, m.planned)).length;
  const planned = months.filter((m) => m.exists && m.planned > 0).length;
  return (
    <ChartCard
      title={tr('Your year, month by month')}
      caption={tr('Each segment fills toward that month’s budget; striped red means over.')}
      summary={rowsSummary(months.filter((m) => m.exists).map((m) => ({ name: getMonthLabel(m.monthId, appLocale()), spent: m.spent, planned: m.planned })), money)}
      p={p}
    >
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          {months.map((m, i) => {
            const from = i * 30 + 2.5;
            const to = from + 25;
            const share = m.planned > 0 ? Math.min(1, m.spent / m.planned) : m.spent > 0 ? 1 : 0;
            const over = isOver(m.spent, m.planned);
            return (
              <G key={m.monthId}>
                <Path d={arcPath(c, c, r, from, to)} stroke={p.fill} strokeWidth={width} fill="none" />
                {share > 0.01 && <Path d={arcPath(c, c, r, from, from + 25 * share)} stroke={over ? p.negative : m.planned > 0 ? p.accent : p.seriesOther} strokeWidth={width} fill="none" />}
                {over && <OverStripes d={arcPath(c, c, r, from, to)} width={width} p={p} />}
              </G>
            );
          })}
        </Svg>
        {/* Month letters around the ring, and the year's total in the middle. */}
        {months.map((m, i) => {
          const [lx, ly] = polar(c, c, r + width / 2 + 12, i * 30 + 15);
          return <Text key={m.monthId} style={[styles.tiny, styles.ringLabel, { left: lx - 8, top: ly - 7, color: p.textTertiary }]}>{monthLetter(m.monthId)}</Text>;
        })}
        <View style={[styles.ringCenter, { width: size, height: size }]} pointerEvents="none">
          <Text style={[t.caption, { color: p.textSecondary }]}>{year}</Text>
          <Text style={[t.number, { color: p.text, fontSize: 22 }]} numberOfLines={1} adjustsFontSizeToFit>{money(Math.round(spent))}</Text>
          {planned > 0 && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{n} of {total} on budget', { n: onBudget, total: planned })}</Text>}
        </View>
        </View>
      </View>
    </ChartCard>
  );
}

/** Evergreen: one big gauge for the year, and the biggest categories under it. */
function YearGauges({ months, categories, p, money }: { months: YearMonth[]; categories: CategoryYear[]; p: Palette; money: Money }) {
  const planned = months.reduce((s, m) => s + (m.exists ? m.planned : 0), 0);
  const spent = months.reduce((s, m) => s + (m.exists ? m.spent : 0), 0);
  const ratio = planned > 0 ? spent / planned : 0;
  const size = 220;
  const stroke = 18;
  const c = size / 2;
  const rad = c - stroke / 2;
  const color = isOver(spent, planned) ? p.negative : ratio >= 0.85 ? p.warning : p.positive;
  const [nx, ny] = polar(c, c, rad - stroke - 4, -90 + Math.min(1, ratio) * 180);
  return (
    <>
      <ChartCard title={tr('The year’s budget')} summary={rowsSummary([{ name: tr('Spent'), spent, planned }], money)} p={p}>
        <View style={{ alignItems: 'center' }}>
          <Svg width={size} height={size / 2 + stroke}>
            {[0, 0.25, 0.5, 0.75, 1].map((f) => {
              const [a, b] = polar(c, c, rad + stroke / 2 + 2, -90 + f * 180);
              const [a2, b2] = polar(c, c, rad + stroke / 2 + 8, -90 + f * 180);
              return <Line key={f} x1={a} y1={b} x2={a2} y2={b2} stroke={p.textTertiary} strokeWidth={1.5} />;
            })}
            <Path d={arcPath(c, c, rad, -90, 90)} stroke={p.fill} strokeWidth={stroke} strokeLinecap="round" fill="none" />
            {ratio > 0.003 && <Path d={arcPath(c, c, rad, -90, -90 + Math.min(1, ratio) * 180)} stroke={color} strokeWidth={stroke} strokeLinecap="round" fill="none" />}
            {isOver(spent, planned) && <OverStripes d={arcPath(c, c, rad, -90, 90)} width={stroke} p={p} />}
            <Line x1={c} y1={c} x2={nx} y2={ny} stroke={p.text} strokeWidth={3} strokeLinecap="round" />
            <Circle cx={c} cy={c} r={6} fill={p.text} />
          </Svg>
          <Text style={[t.number, { color: isOver(spent, planned) ? p.negative : p.text, fontSize: 24, marginTop: space.xs }]}>{pct(ratio)}</Text>
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{spent} of {planned}', { spent: money(spent), planned: money(planned) })}</Text>
          {isOver(spent, planned) && <Text style={[t.caption, { color: p.negative, fontWeight: '600' }]}>{tr('{amount} over', { amount: money(spent - planned) })}</Text>}
        </View>
      </ChartCard>
      <CategoryGauges rows={categories.map((c2) => ({ name: c2.name, planned: c2.plannedToDate, spent: c2.spentPlanned }))} title={tr('Each category so far this year')} p={p} money={money} />
    </>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.lg, marginTop: space.md, padding: space.lg, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  key: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.sm },
  legendWrap: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 4, marginTop: space.sm },
  axis: { flexDirection: 'row', marginTop: 4 },
  tiny: { fontSize: 10, lineHeight: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md, columnGap: space.md },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  ringLabel: { position: 'absolute', width: 16, textAlign: 'center' },
  ringCenter: { position: 'absolute', top: 0, left: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 50 },
  dotRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dotValue: { width: 72, textAlign: 'right' },
  tileLabel: { position: 'absolute' },
  heatRow: { flexDirection: 'row', alignItems: 'center' },
});
