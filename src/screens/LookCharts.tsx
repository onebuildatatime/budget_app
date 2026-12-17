import React from 'react';
import { isOver, isSavingsCategory } from '../logic/over';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { getMonthLabel, type MonthRecord } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import type { CategoryYear, YearMonth } from '../logic/yearInsights';
import { appLocale } from '../logic/locale';
import { arcPath, fade, polar } from '../ui/arcs';
import { type as t, space, type LookId, type Palette } from '../ui/theme';
import { tr } from '../i18n';
import { MidnightMonth, MidnightYear } from './MidnightCharts';
import { RefinedMonth, RefinedYear } from './RefinedCharts';
import { CopperMonth, CopperYear } from './CopperCharts';
import { ForestMonth, ForestYear } from './ForestCharts';
import { ChartCard, Key, categoryColors, categoryTotals, monthLetter, pct, rowsSummary, useChartWidth, type Money, type OnMonth } from './chartKit';
import { rowsTakeaway } from '../logic/takeaway';

export { categoryColors } from './chartKit';

/**
 * Each look's own charts for Insights: the same numbers, drawn in the look's visual language. Every chart answers
 * one question, says it in its title, and writes the key figures as text (colour is never the only cue).
 */

/** Stripes laid over an over-budget arc, so "over" shows without telling red apart. */
function OverStripes({ d, width, p }: { d: string; width: number; p: Palette }) {
  return <Path d={d} stroke={p.elevated} strokeOpacity={0.55} strokeWidth={width} strokeDasharray="2 3" fill="none" />;
}

// ---------------------------------------------------------------------------------------------------------------
// Month

export const MonthSignature = React.memo(function MonthSignature({ month, months, p, money }: { month: MonthRecord; months: MonthRecord[]; p: Palette; money: Money }) {
  const look = useBudgetStore((s) => s.settings.look) as LookId;
  const colors = React.useMemo(() => categoryColors(months, p.series), [months, p.series]);
  switch (look) {
    case 'refined':
      return <RefinedMonth month={month} p={p} money={money} />;
    case 'copper':
      return <CopperMonth month={month} p={p} money={money} />;
    case 'midnight':
      return <MidnightMonth month={month} colors={colors} p={p} money={money} />;
    case 'evergreen':
      return <CategoryGauges rows={categoryTotals(month)} title={tr('How full is each envelope?')} p={p} money={money} />;
    case 'forest':
      return <ForestMonth month={month} p={p} money={money} />;
    default:
      return <NestedRings month={month} colors={colors} p={p} money={money} />;
  }
});

/** Circle: each category a ring, filling toward its budget. */
function NestedRings({ month, colors, p, money }: { month: MonthRecord; colors: Map<string, string>; p: Palette; money: Money }) {
  const all = categoryTotals(month).filter((c) => c.planned > 0).sort((a, b) => b.planned - a.planned);
  const rows = all.slice(0, 5);
  // Budgets past the five rings, still named, so none goes missing.
  const rest = all.slice(5);
  const state = (r: { name: string; bucket?: string; saving?: boolean; spent: number; planned: number }) =>
    isOver(r.spent, r.planned) && isSavingsCategory(r) ? tr('{amount} extra saved', { amount: money(r.spent - r.planned) }) : isOver(r.spent, r.planned) ? tr('{amount} over', { amount: money(r.spent - r.planned) }) : r.spent >= r.planned * 0.98 ? tr('Done') : pct(r.spent / r.planned);
  if (!rows.length) return null;
  const size = 164;
  const width = 11;
  const gap = 4;
  const c = size / 2;
  return (
    <ChartCard title={tr('How far into each budget?')} takeaway={rowsTakeaway(all, money)} caption={tr('Each ring fills toward its category’s budget.')} summary={rowsSummary(all, money)} p={p}>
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
            <Key key={r.name} fill color={colors.get(r.name) ?? p.seriesOther} label={r.name} value={state(r)} p={p} />
          ))}
        </View>
      </View>
      {rest.length > 0 && (
        <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>
          {tr('Also: {list}', { list: rest.map((r) => `${r.name} ${state(r)}`).join(' · ') })}
        </Text>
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
    <ChartCard title={title} takeaway={rowsTakeaway(shown, money)} summary={rowsSummary(shown, money)} p={p}>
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

export const YearSignature = React.memo(function YearSignature({ year, months, categories, allMonths, p, money, onMonth }: { year: number; months: YearMonth[]; categories: CategoryYear[]; allMonths: MonthRecord[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  const look = useBudgetStore((s) => s.settings.look) as LookId;
  const known = months.filter((m) => m.exists);
  if (!known.length) return null;
  switch (look) {
    case 'refined':
      return <RefinedYear months={months} p={p} money={money} onMonth={onMonth} />;
    case 'copper':
      return <CopperYear months={months} p={p} money={money} onMonth={onMonth} />;
    case 'midnight':
      return <MidnightYear year={year} months={months} allMonths={allMonths} p={p} money={money} onMonth={onMonth} />;
    case 'evergreen':
      return <YearGauges months={months} categories={categories} p={p} money={money} />;
    case 'forest':
      return <ForestYear months={months} p={p} money={money} onMonth={onMonth} />;
    default:
      return <YearRing year={year} months={months} p={p} money={money} onMonth={onMonth} />;
  }
});

/** Circle: the year as a ring of months, each filling toward its budget. */
function YearRing({ year, months, p, money, onMonth }: { year: number; months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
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
      takeaway={rowsTakeaway(months.filter((m) => m.exists).map((m) => ({ name: getMonthLabel(m.monthId, appLocale()), spent: m.spent, planned: m.planned })), money, 'month')}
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
              <G key={m.monthId} onPress={onMonth && m.exists ? () => onMonth(m.monthId) : undefined}>
                <Path d={arcPath(c, c, r, from, to)} stroke={p.fill} strokeWidth={width + 14} strokeOpacity={0.01} fill="none" />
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
          <Text style={[t.number, { color: p.text, fontSize: 22 }]} numberOfLines={1} adjustsFontSizeToFit>{money(spent)}</Text>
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
      <ChartCard title={tr('The year’s budget')} takeaway={planned > 0 ? tr('You spent {spent} of {planned}.', { spent: money(spent), planned: money(planned) }) : tr('You spent {spent}.', { spent: money(spent) })} summary={rowsSummary([{ name: tr('Spent'), spent, planned }], money)} p={p}>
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
  heatRow: { flexDirection: 'row', alignItems: 'center' },
});
