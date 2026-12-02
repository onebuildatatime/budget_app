import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { MonthRecord } from '../../budgetModel';
import { isOver } from '../logic/over';
import type { YearMonth } from '../logic/yearInsights';
import { appLocale } from '../logic/locale';
import { space, type Palette } from '../ui/theme';
import { tr } from '../i18n';
import { ChartCard, categoryTotals, rowsSummary, useChartWidth, type Money } from './chartKit';

/**
 * Refined's Insights: the month weighed on a brass balance and stacked in gold coins, one pile per category; the
 * year as twelve small scales and a coin pile per month.
 */

export function RefinedMonth({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  const rows = categoryTotals(month).filter((c) => c.planned > 0 || c.spent > 0).sort((a, b) => b.planned - a.planned).slice(0, 8);
  const spent = month.transactions.filter((x) => x.kind !== 'income').reduce((s2, x) => s2 + x.amount, 0);
  const planned = month.categories.reduce((s2, c) => s2 + c.planned, 0);
  return (
    <>
      <BalanceChart spent={spent} budget={planned} p={p} money={money} />
      <CoinStacks id="month" rows={rows} title={tr('Your money in piles of coins')} caption={tr('Each category is a pile as high as what you spent. The dashed mark is its budget; coins above it are red.')} p={p} money={money} />
    </>
  );
}

export function RefinedYear({ months, p, money }: { months: YearMonth[]; p: Palette; money: Money }) {
  const monthRows = months
    .filter((m) => m.exists && (m.spent > 0 || m.planned > 0))
    .map((m) => ({ id: m.monthId, name: new Date(Number(m.monthId.slice(0, 4)), Number(m.monthId.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'short' }), planned: m.planned, spent: m.spent }));
  if (!monthRows.length) return null;
  return (
    <>
      <YearScales rows={monthRows} p={p} money={money} />
      <CoinStacks id="year" values={false} rows={monthRows} title={tr('Each month in coins')} caption={tr('One pile per month, as high as what you spent. The dashed mark is that month’s budget; coins above it are red.')} p={p} money={money} />
    </>
  );
}

/** The big scale: the month's budget against everything spent, with the verdict written under it. */
function BalanceChart({ spent, budget, p, money }: { spent: number; budget: number; p: Palette; money: Money }) {
  const w = useChartWidth();
  if (budget <= 0 && spent <= 0) return null;
  const over = budget > 0 && isOver(spent, budget);
  const size = Math.min(w, 300);
  return (
    <ChartCard
      title={tr('Weighing what you spent')}
      caption={tr('Your budget sits on one pan and what you’ve spent on the other. It tips toward the heavier side.')}
      summary={rowsSummary([{ name: tr('Spent'), spent, planned: budget }], money)}
      p={p}
    >
      <View style={{ alignItems: 'center' }}>
        <Balance id="big" spent={spent} budget={budget} p={p} size={size} />
        <View style={[styles.pans, { width: size }]}>
          <View style={styles.panLabel}>
            <Text style={[styles.panAmount, { color: p.text }]}>{money(budget)}</Text>
            <Text style={[styles.panWord, { color: p.textSecondary }]}>{tr('budget')}</Text>
          </View>
          <View style={styles.panLabel}>
            <Text style={[styles.panAmount, { color: over ? p.negative : p.text }]}>{money(spent)}</Text>
            <Text style={[styles.panWord, { color: p.textSecondary }]}>{tr('spent')}</Text>
          </View>
        </View>
      </View>
      <Text style={[styles.verdict, { color: over ? p.negative : p.text }]}>
        {over ? tr('Tipped over · {amount} past the budget', { amount: money(spent - budget) }) : tr('Still in balance · {amount} to spare', { amount: money(Math.max(0, budget - spent)) })}
      </Text>
    </ChartCard>
  );
}

/** The year as twelve small scales, each tipped the way its month went. */
function YearScales({ rows, p, money }: { rows: { id: string; name: string; planned: number; spent: number }[]; p: Palette; money: Money }) {
  const w = useChartWidth();
  if (!rows.length) return null;
  const perRow = 4;
  const cell = Math.floor((w - (perRow - 1) * space.sm) / perRow) - 1;
  const overCount = rows.filter((r) => r.planned > 0 && isOver(r.spent, r.planned)).length;
  return (
    <ChartCard
      title={tr('Twelve months on the scales')}
      caption={tr('{n} of {total} months tipped over budget', { n: overCount, total: rows.length })}
      summary={rowsSummary(rows, money)}
      p={p}
    >
      <View style={[styles.grid, { columnGap: space.sm }]}>
        {rows.map((r) => {
          const over = r.planned > 0 && isOver(r.spent, r.planned);
          return (
            <View key={r.id} style={{ width: cell, alignItems: 'center' }}>
              <Balance id={r.id} spent={r.spent} budget={r.planned} p={p} size={Math.min(cell, 78)} />
              <Text style={[styles.cellName, { color: p.textSecondary }]}>{r.name}</Text>
              <Text style={[styles.cellValue, { color: over ? p.negative : p.text }]} numberOfLines={1} adjustsFontSizeToFit>
                {over ? `+${money(r.spent - r.planned)}` : r.planned > 0 ? tr('{amount} left', { amount: money(r.planned - r.spent) }) : money(r.spent)}
              </Text>
            </View>
          );
        })}
      </View>
    </ChartCard>
  );
}

/** A friendly coin value, so the tallest pile has about twenty coins. */
const coinValue = (max: number) => [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].find((v) => max / v <= 22) ?? 5000;

/** One pile of gold coins per row, as high as what was spent, with a dashed mark at the budget; coins above it are red. */
function CoinStacks({ id, rows, title, caption, p, money, values = true }: { id: string; rows: { name: string; planned: number; spent: number }[]; title: string; caption: string; p: Palette; money: Money; values?: boolean }) {
  const w = useChartWidth();
  if (!rows.length) return null;
  const per = coinValue(Math.max(1, ...rows.map((r) => Math.max(r.spent, r.planned))));
  const slot = w / rows.length;
  const rx = Math.min(16, slot / 2 - 3);
  const ry = rx * 0.32;
  const thick = Math.max(3.2, rx * 0.3);
  const tallest = Math.max(...rows.map((r) => Math.max(Math.round(r.spent / per), r.planned / per)));
  const h = Math.ceil(tallest * thick + ry * 2 + 14);
  const g = (name: string) => `${name}-${id}`;
  return (
    <ChartCard title={title} caption={`${caption} ${tr('Each coin is {amount}.', { amount: money(per) })}`} summary={rowsSummary(rows, money)} p={p}>
      <Svg width={w} height={h}>
        <Defs>
          <LinearGradient id={g('side')} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={GOLD.edge} />
            <Stop offset="0.45" stopColor={GOLD.mid} />
            <Stop offset="1" stopColor={GOLD.rim} />
          </LinearGradient>
          <RadialGradient id={g('face')} cx="40%" cy="35%" r="70%">
            <Stop offset="0" stopColor={GOLD.shine} />
            <Stop offset="0.5" stopColor={GOLD.face} />
            <Stop offset="1" stopColor={GOLD.mid} />
          </RadialGradient>
        </Defs>
        {rows.map((r, i) => {
          const x = i * slot + slot / 2;
          const base = h - ry - 2;
          const coins = Math.max(r.spent > 0 ? 1 : 0, Math.round(r.spent / per));
          const within = r.planned > 0 ? Math.floor(r.planned / per + 0.5) : coins;
          const mark = base - (r.planned / per) * thick - ry;
          return (
            <G key={r.name}>
              <Ellipse cx={x} cy={base + 1} rx={rx + 3} ry={ry + 1} fill={p.text} fillOpacity={0.07} />
              {Array.from({ length: coins }, (_, k) => {
                const over = r.planned > 0 && k >= within && isOver(r.spent, r.planned);
                const y = base - k * thick;
                const cx = x + ((k * 7) % 3) - 1;
                return (
                  <G key={k}>
                    <Path d={`M ${cx - rx} ${y - thick} L ${cx - rx} ${y} A ${rx} ${ry} 0 0 0 ${cx + rx} ${y} L ${cx + rx} ${y - thick} Z`} fill={over ? '#9A3D35' : `url(#${g('side')})`} />
                    <Ellipse cx={cx} cy={y - thick} rx={rx} ry={ry} fill={over ? '#D9675C' : `url(#${g('face')})`} stroke={over ? '#7E2F29' : GOLD.rim} strokeWidth={0.7} />
                  </G>
                );
              })}
              {r.planned > 0 && <Line x1={x - rx - 4} x2={x + rx + 4} y1={mark} y2={mark} stroke={p.textSecondary} strokeWidth={1.2} strokeDasharray="3 3" />}
            </G>
          );
        })}
      </Svg>
      <View style={styles.coinLabels}>
        {rows.map((r) => {
          const over = r.planned > 0 && isOver(r.spent, r.planned);
          return (
            <View key={r.name} style={{ width: slot, alignItems: 'center' }}>
              {values && (
                <Text style={[styles.cellValue, { color: over ? p.negative : p.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {over ? `+${money(r.spent - r.planned)}` : money(r.spent)}
                </Text>
              )}
              <Text style={[styles.coinName, { color: over && !values ? p.negative : p.textSecondary }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>{r.name}</Text>
            </View>
          );
        })}
      </View>
    </ChartCard>
  );
}

const GOLD = { face: '#F2D27A', mid: '#D9AE45', edge: '#A9802A', rim: '#8A6620', shine: '#FFF4CF' };
const BRASS = { light: '#E9C77B', mid: '#C9A04E', dark: '#8E6B2C' };

/**
 * A brass balance: the budget as a gold bar on the left pan, what's been spent as coins on the right. While
 * spending is under budget the budget side sits lower; spend past it and the scale tips the other way.
 */
function Balance({ id, spent, budget, p, size = 124 }: { id: string; spent: number; budget: number; p: Palette; size?: number }) {
  // Wide enough for the pans at full tilt.
  const w = 156;
  const h = 132;
  const cx = w / 2;
  const pivotY = 26;
  const arm = 50;
  const ratio = budget > 0 ? spent / budget : 1;
  // Degrees: negative lifts the right (spending) pan.
  const tilt = Math.max(-16, Math.min(16, (ratio - 1) * 70));
  const a = (tilt * Math.PI) / 180;
  const left = { x: cx - Math.cos(a) * arm, y: pivotY - Math.sin(a) * arm };
  const right = { x: cx + Math.cos(a) * arm, y: pivotY + Math.sin(a) * arm };
  const drop = 40;
  const g = (name: string) => `${name}-${id}`;
  const pan = (x: number, y: number, children: React.ReactNode) => (
    <G>
      <Line x1={x} y1={y} x2={x - 20} y2={y + drop} stroke={BRASS.dark} strokeWidth={1} />
      <Line x1={x} y1={y} x2={x + 20} y2={y + drop} stroke={BRASS.dark} strokeWidth={1} />
      <Line x1={x} y1={y} x2={x} y2={y + drop - 2} stroke={BRASS.dark} strokeWidth={0.8} strokeOpacity={0.6} />
      {children}
      <Path d={`M ${x - 25} ${y + drop} Q ${x} ${y + drop + 16} ${x + 25} ${y + drop} Z`} fill={`url(#${g('pan')})`} stroke={BRASS.dark} strokeWidth={0.8} />
      <Circle cx={x} cy={y} r={2.2} fill={BRASS.dark} />
    </G>
  );
  const over = ratio > 1.02;
  return (
    <Svg width={size} height={(size * h) / w} viewBox={`0 0 ${w} ${h}`}>
      <Defs>
        <LinearGradient id={g('brass')} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={BRASS.dark} />
          <Stop offset="0.5" stopColor={BRASS.light} />
          <Stop offset="1" stopColor={BRASS.dark} />
        </LinearGradient>
        <LinearGradient id={g('pan')} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={BRASS.light} />
          <Stop offset="1" stopColor={BRASS.dark} />
        </LinearGradient>
        <LinearGradient id={g('bar')} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={GOLD.shine} />
          <Stop offset="1" stopColor={GOLD.mid} />
        </LinearGradient>
      </Defs>
      {/* Stand */}
      <Ellipse cx={cx} cy={h - 6} rx={34} ry={5} fill={p.text} fillOpacity={0.08} />
      <Path d={`M ${cx - 26} ${h - 8} L ${cx + 26} ${h - 8} L ${cx + 18} ${h - 16} L ${cx - 18} ${h - 16} Z`} fill={`url(#${g('brass')})`} />
      <Rect x={cx - 3} y={pivotY} width={6} height={h - 16 - pivotY} fill={`url(#${g('brass')})`} />
      {/* Beam */}
      <Line x1={left.x} y1={left.y} x2={right.x} y2={right.y} stroke={BRASS.mid} strokeWidth={3.5} strokeLinecap="round" />
      {pan(left.x, left.y, <Rect x={left.x - 13} y={left.y + drop - 11} width={26} height={11} rx={2} fill={`url(#${g('bar')})`} stroke={GOLD.rim} strokeWidth={0.8} />)}
      {pan(
        right.x,
        right.y,
        <G>
          {[[-8, 0], [6, 0], [-1, -5]].map(([dx, dy], i) => (
            <Ellipse key={i} cx={right.x + dx} cy={right.y + drop - 3 + dy} rx={7} ry={3} fill={over && i === 2 ? '#D9675C' : GOLD.face} stroke={over && i === 2 ? '#7E2F29' : GOLD.rim} strokeWidth={0.8} />
          ))}
        </G>,
      )}
      <Circle cx={cx} cy={pivotY} r={5} fill={p.accent} stroke={BRASS.dark} strokeWidth={1} />
      <Path d={`M ${cx - 4} ${pivotY - 9} L ${cx + 4} ${pivotY - 9} L ${cx} ${pivotY - 3} Z`} fill={BRASS.dark} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  pans: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 },
  panLabel: { width: '40%', alignItems: 'center' },
  panAmount: { fontSize: 17, fontWeight: '700' },
  panWord: { fontSize: 13 },
  verdict: { fontSize: 17, fontWeight: '700', textAlign: 'center', marginTop: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md },
  cellName: { fontSize: 11, marginTop: 2 },
  cellValue: { fontSize: 12, fontWeight: '700' },
  coinName: { fontSize: 10, lineHeight: 12, textAlign: 'center', marginTop: 1, paddingHorizontal: 1 },
  coinLabels: { flexDirection: 'row', marginTop: 4 },
});
