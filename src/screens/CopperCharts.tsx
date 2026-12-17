import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { ClipPath, Defs, Path, Rect, G, Line } from 'react-native-svg';
import type { MonthRecord } from '../../budgetModel';
import type { YearMonth } from '../logic/yearInsights';
import { isOver, isSavingsCategory } from '../logic/over';
import { budgetMonthFor } from '../logic/period';
import { type as t, space, type Palette } from '../ui/theme';
import { tr, trn } from '../i18n';
import { ChartCard, categoryTotals, monthLong, monthShort, rowsSummary, useChartWidth, type Money, type OnMonth } from './chartKit';
import { rowsTakeaway } from '../logic/takeaway';

/**
 * Copper & Sage's charts: jars. Each budget is a glass jar on a shelf. Copper fills it as money is spent; the sage
 * space above is what's left. A red lid means it went over; a sage lid with a tick means it was used as planned.
 * The year is a shelf of twelve jars, one per month.
 */

const COPPER = '#C98042';
const COPPER_LIGHT = '#E9A06E';
const SAGE = '#9DB59A';
const RED = '#F07A64';

type JarState = 'left' | 'done' | 'over' | 'extra' | 'empty';

/** One glass jar, filled to `fill` (0–1) with copper; the lid says how it went. */
function Jar({ id, width, height, fill, state, p }: { id: string; width: number; height: number; fill: number; state: JarState; p: Palette }) {
  const lidH = Math.max(7, height * 0.08);
  const neckH = Math.max(4, height * 0.05);
  const top = lidH + neckH;
  const r = Math.min(16, width * 0.22);
  const inset = 3.5;
  const body = `M4 ${top + r} Q4 ${top} ${4 + r} ${top} L${width - 4 - r} ${top} Q${width - 4} ${top} ${width - 4} ${top + r} L${width - 4} ${height - r} Q${width - 4} ${height} ${width - 4 - r} ${height} L${4 + r} ${height} Q4 ${height} 4 ${height - r} Z`;
  const inner = height - top - inset * 2;
  const level = Math.max(0, Math.min(1, fill)) * inner;
  const lid = state === 'over' ? RED : state === 'done' || state === 'extra' ? SAGE : COPPER_LIGHT;
  return (
    <Svg width={width} height={height}>
      <Defs>
        <ClipPath id={`jar-${id}`}>
          <Path d={body} />
        </ClipPath>
      </Defs>
      {/* The glass: sage space for what's left, copper for what's spent. */}
      <Path d={body} fill={SAGE} fillOpacity={state === 'empty' ? 0.06 : 0.14} />
      <G clipPath={`url(#jar-${id})`}>
        <Rect x={0} y={height - inset - level} width={width} height={level + inset} fill={state === 'over' ? RED : COPPER} fillOpacity={state === 'over' ? 0.85 : 0.9} />
        {level > 6 && <Rect x={0} y={height - inset - level} width={width} height={2.5} fill={COPPER_LIGHT} fillOpacity={state === 'over' ? 0 : 0.9} />}
      </G>
      <Path d={body} fill="none" stroke={p.textTertiary} strokeOpacity={0.7} strokeWidth={1.5} />
      {/* A highlight down the glass. */}
      <Line x1={10} y1={top + r} x2={10} y2={height - r} stroke="#FFFFFF" strokeOpacity={0.12} strokeWidth={3} strokeLinecap="round" />
      <Rect x={width * 0.22} y={lidH} width={width * 0.56} height={neckH + 1} fill={p.elevated} stroke={p.textTertiary} strokeOpacity={0.7} strokeWidth={1.2} />
      <Rect x={width * 0.14} y={0} width={width * 0.72} height={lidH} rx={3} fill={lid} />
    </Svg>
  );
}

const stateOf = (c: { name: string; bucket?: string; saving?: boolean }, spent: number, planned: number): JarState => {
  if (planned <= 0) return spent > 0 ? 'over' : 'empty';
  const left = planned - spent;
  if (left < -0.005 && isSavingsCategory(c)) return 'extra';
  if (isOver(spent, planned)) return 'over';
  if (Math.abs(left) < 0.005 || (left < 0 && !isOver(spent, planned))) return 'done';
  return 'left';
};

export function CopperMonth({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  return <JarRow month={month} p={p} money={money} />;
}

export function CopperYear({ months, p, money, onMonth }: { months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  return <JarShelf months={months} p={p} money={money} onMonth={onMonth} />;
}

// ---------------------------------------------------------------------------------------------------------------
// Month

/** A jar for each budget, biggest first: how full it is and what's left, written under it. */
function JarRow({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  const w = useChartWidth();
  const rows = categoryTotals(month).filter((r) => r.planned > 0).sort((a, b) => b.planned - a.planned).slice(0, 9);
  if (!rows.length) return null;
  const cols = 3;
  const gap = 14;
  const jw = Math.floor((w - gap * (cols - 1)) / cols);
  const jh = Math.round(jw * 1.15);
  const over = rows.filter((r) => stateOf(r, r.spent, r.planned) === 'over');
  return (
    <ChartCard
      title={tr('Your jars')}
      takeaway={rowsTakeaway(rows, money)}
      caption={tr('Each budget is a jar. Copper is what’s spent; the space above is what’s left. A red lid means over.')}
      summary={rowsSummary(rows, money)}
      p={p}
    >
      <View style={[styles.grid, { columnGap: gap }]}>
        {rows.map((r, i) => {
          const state = stateOf(r, r.spent, r.planned);
          const left = r.planned - r.spent;
          const label =
            state === 'over' ? tr('{amount} over', { amount: money(-left) })
              : state === 'extra' ? tr('{amount} extra saved', { amount: money(-left) })
                : state === 'done' ? tr('Done')
                  : tr('{amount} left', { amount: money(left) });
          return (
            <View key={r.name} style={[styles.cell, { width: jw }]}>
              <Jar id={`m${i}`} width={jw} height={jh} fill={r.spent / r.planned} state={state} p={p} />
              <Text style={[t.caption, styles.name, { color: p.text }]} numberOfLines={1}>{r.name}</Text>
              <Text style={[t.caption, styles.value, { color: state === 'over' ? p.negative : state === 'done' || state === 'extra' ? p.positive : p.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {label}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={[t.body, styles.say, { color: over.length ? p.negative : p.text }]}>
        {over.length === 1
          ? tr('{name} is {amount} over', { name: over[0].name, amount: money(over[0].spent - over[0].planned) })
          : over.length
            ? trn(over.length, '{n} jar has overflowed', '{n} jars have overflowed')
            : tr('No jar has overflowed')}
      </Text>
    </ChartCard>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Year

/** Twelve jars on two shelves, one per month: how full each month's budget got. Tap a jar to open its month. */
function JarShelf({ months, p, money, onMonth }: { months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  const w = useChartWidth();
  const now = budgetMonthFor();
  const cols = 6;
  const gap = 8;
  const jw = Math.floor((w - gap * (cols - 1)) / cols);
  const jh = Math.round(jw * 1.3);
  const known = months.filter((m) => m.exists);
  const shelves = [months.slice(0, 6), months.slice(6, 12)];
  return (
    <ChartCard
      title={tr('The jar shelf')}
      takeaway={rowsTakeaway(known.map((m) => ({ name: monthLong(m.monthId), spent: m.spent, planned: m.planned })), money, 'month')}
      caption={tr('A jar for each month, filled as far as its budget was spent. A red lid means the month went over.')}
      summary={rowsSummary(known.map((m) => ({ name: monthShort(m.monthId), spent: m.spent, planned: m.planned })), money)}
      p={p}
    >
      <View style={{ gap: space.md }}>
        {shelves.map((shelf, s) => (
          <View key={s}>
            <View style={[styles.grid, { columnGap: gap, rowGap: 0, flexWrap: 'nowrap' }]}>
              {shelf.map((m) => {
                const current = m.monthId === now;
                const empty = !m.exists || (m.spent <= 0 && m.monthId > now);
                const state: JarState = empty ? 'empty' : m.planned > 0 && isOver(m.spent, m.planned) ? 'over' : !current && m.planned > 0 ? 'done' : 'left';
                return (
                  <Pressable
                    key={m.monthId}
                    disabled={!onMonth || !m.exists}
                    onPress={() => onMonth?.(m.monthId)}
                    accessibilityRole="button"
                    accessibilityLabel={monthLong(m.monthId)}
                    style={({ pressed }) => [styles.cell, { width: jw, opacity: empty ? 0.4 : pressed ? 0.7 : 1 }]}
                  >
                    <Jar id={`y${m.monthId}`} width={jw} height={jh} fill={empty ? 0 : m.planned > 0 ? m.spent / m.planned : 1} state={state} p={p} />
                    <Text style={[styles.month, { color: current ? p.positive : p.textSecondary, fontWeight: current ? '700' : '500' }]} numberOfLines={1}>
                      {monthShort(m.monthId)}
                    </Text>
                    <Text style={[styles.month, { color: state === 'over' ? p.negative : p.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                      {empty ? ' ' : money(m.spent)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {/* The shelf board. */}
            <View style={[styles.shelf, { backgroundColor: COPPER, top: jh - 1 }]} />
          </View>
        ))}
      </View>
    </ChartCard>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg },
  cell: { alignItems: 'center', gap: 2 },
  name: { marginTop: space.xs, fontWeight: '600', textAlign: 'center' },
  value: { textAlign: 'center' },
  month: { fontSize: 11, textAlign: 'center' },
  shelf: { position: 'absolute', left: -4, right: -4, height: 4, borderRadius: 2, opacity: 0.8 },
  say: { marginTop: space.md },
});
