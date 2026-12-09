import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import type { MonthRecord } from '../../budgetModel';
import type { YearMonth } from '../logic/yearInsights';
import { isOver } from '../logic/over';
import { everydaySpending } from '../logic/daily';
import { monthPeriod, toDateKey } from '../logic/period';
import { appLocale } from '../logic/locale';
import { fade } from '../ui/arcs';
import { type as t, space, type Palette } from '../ui/theme';
import { tr } from '../i18n';
import { useBudgetStore } from '../store/useBudgetStore';
import { ChartCard, Key, MonthTaps, categoryTotals, monthLetter, pct, rowsSummary, useChartWidth, type Money, type OnMonth } from './chartKit';
import { rowsTakeaway } from '../logic/takeaway';

/**
 * Midnight's charts: the night sky and the city under it. The month is a skyline of budgets, a flow of the money
 * and a sky of payments; the year is a skyline of months and the rhythm of the week.
 */

/** Lamplight in a window: warm against the navy, kept apart from the red of over-budget. */
const LAMP = '#FFD98A';
const NIGHT = '#0E1B2C';

/** A faint field of stars behind a chart, the same every time. */
function Stars({ width, height, p, density = 1400 }: { width: number; height: number; p: Palette; density?: number }) {
  let seed = 7;
  const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const stars = Array.from({ length: Math.round((width * height) / density) }, () => ({ x: rand() * width, y: rand() * height, r: 0.4 + rand() * 1, o: 0.12 + rand() * 0.4 }));
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      {stars.map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={p.text} fillOpacity={s.o} />)}
    </Svg>
  );
}

export function MidnightMonth({ month, colors, p, money }: { month: MonthRecord; colors: Map<string, string>; p: Palette; money: Money }) {
  return (
    <>
      <CityAtNight month={month} p={p} money={money} />
      <MoneyFlow month={month} colors={colors} p={p} money={money} />
      <PaymentSky month={month} colors={colors} p={p} money={money} />
    </>
  );
}

export function MidnightYear({ year, months, allMonths, p, money, onMonth }: { year: number; months: YearMonth[]; allMonths: MonthRecord[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  return (
    <>
      <YearSkyline months={months} p={p} money={money} onMonth={onMonth} />
      <WeeklyRhythm year={year} allMonths={allMonths} p={p} money={money} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Month

/** Each budget a building as tall as its budget; its windows light up as it's spent. A red roof light: over. */
function CityAtNight({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  const rows = categoryTotals(month).filter((c) => c.planned > 0).sort((a, b) => b.planned - a.planned).slice(0, 8);
  const w = useChartWidth();
  if (!rows.length) return null;
  const n = rows.length;
  const gap = 6;
  const bw = (w - (n - 1) * gap) / n;
  const ground = 176;
  const max = Math.max(...rows.map((r) => r.planned));
  const cols = bw >= 34 ? 3 : bw >= 22 ? 2 : 1;
  const ww = (bw - 8 - (cols - 1) * 3) / cols;
  const state = (r: (typeof rows)[number]) =>
    isOver(r.spent, r.planned) ? `+${money(r.spent - r.planned)}` : r.spent >= r.planned * 0.98 ? tr('Done') : pct(r.spent / r.planned);
  return (
    <ChartCard title={tr('Your budgets after dark')} takeaway={rowsTakeaway(rows, money)} caption={tr('Each building is a budget, as tall as the money in it. Windows light up as you spend; a red light on the roof means it went over.')} summary={rowsSummary(rows, money)} p={p}>
      <View>
        <Stars width={w} height={ground * 0.55} p={p} />
        <Svg width={w} height={ground + 1}>
          {rows.map((r, i) => {
            const h = 36 + (r.planned / max) * (ground - 52);
            const x = i * (bw + gap);
            const y = ground - h;
            const over = isOver(r.spent, r.planned);
            const floors = Math.max(1, Math.floor((h - 8) / 9));
            const total = floors * cols;
            const lit = Math.min(total, Math.round((r.spent / r.planned) * total));
            return (
              <G key={r.name}>
                <Rect x={x} y={y} width={bw} height={h} rx={3} fill={NIGHT} stroke={p.hairline} strokeWidth={1} />
                {Array.from({ length: total }, (_, k) => {
                  const floor = Math.floor(k / cols);
                  const col = k % cols;
                  const on = k < lit;
                  return <Rect key={k} x={x + 4 + col * (ww + 3)} y={ground - 9 - floor * 9} width={ww} height={5} rx={1} fill={on ? (over ? p.negative : LAMP) : p.fill} fillOpacity={on ? 0.95 : 0.45} />;
                })}
                {over && (
                  <>
                    <Line x1={x + bw / 2} x2={x + bw / 2} y1={y} y2={y - 7} stroke={p.textTertiary} strokeWidth={1} />
                    <Circle cx={x + bw / 2} cy={y - 9} r={8} fill={p.negative} fillOpacity={0.22} />
                    <Circle cx={x + bw / 2} cy={y - 9} r={3.5} fill={p.negative} />
                  </>
                )}
              </G>
            );
          })}
          <Line x1={0} x2={w} y1={ground + 0.5} y2={ground + 0.5} stroke={p.hairline} strokeWidth={1} />
        </Svg>
      </View>
      <View style={[styles.labels, { gap }]}>
        {rows.map((r) => {
          const over = isOver(r.spent, r.planned);
          const done = !over && r.spent >= r.planned * 0.98;
          return (
            <View key={r.name} style={{ width: bw, alignItems: 'center' }}>
              <Text style={[styles.value, { color: over ? p.negative : done ? p.positive : p.text }]} numberOfLines={1} adjustsFontSizeToFit>{state(r)}</Text>
              <Text style={[styles.tiny, { color: p.textSecondary, textAlign: 'center' }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75}>{r.name}</Text>
            </View>
          );
        })}
      </View>
    </ChartCard>
  );
}

/** Income splitting into needs, wants and savings, then into each category; what isn't spent keeps its own stream. */
function MoneyFlow({ month, colors, p, money }: { month: MonthRecord; colors: Map<string, string>; p: Palette; money: Money }) {
  const w = useChartWidth();
  const totals = categoryTotals(month);
  const spentAll = totals.reduce((s, c) => s + c.spent, 0);
  if (spentAll <= 0) return null;
  const incomeTx = month.transactions.filter((x) => x.kind === 'income').reduce((s, x) => s + x.amount, 0);
  const income = incomeTx || Number(month.monthlyLimit) || month.categories.reduce((s, c) => s + c.planned, 0);
  const base = Math.max(income, spentAll);
  // Without needs, wants and savings, the money flows through one "Spent" stream to the categories.
  const grouped = useBudgetStore((s) => !!s.settings.showBuckets);
  const bucketOf = new Map(month.categories.map((c) => [c.name, grouped ? c.bucket : 'wants']));
  const groupDefs = grouped
    ? [
        { id: 'needs', name: tr('Needs'), color: p.accent },
        { id: 'wants', name: tr('Wants'), color: p.positive },
        { id: 'savings', name: tr('Savings'), color: p.series[3] ?? p.positive },
      ]
    : [{ id: 'wants', name: tr('Spent'), color: p.accent }];
  const leavesAll = totals.filter((c) => c.spent > 0).map((c) => ({ ...c, bucket: bucketOf.get(c.name) ?? 'wants', color: colors.get(c.name) ?? p.seriesOther }));
  const groups = [
    ...groupDefs.map((g) => ({ ...g, v: leavesAll.filter((l) => l.bucket === g.id).reduce((s, l) => s + l.spent, 0) })).filter((g) => g.v > 0),
    ...(income - spentAll >= 1 ? [{ id: 'left', name: tr('Not spent yet'), color: p.textTertiary, v: income - spentAll }] : []),
  ];
  const H = 200;
  const scale = H / base;
  const nodeW = 7;
  const x0 = 0;
  const x1 = Math.round(w * 0.3);
  const x2 = Math.round(w * 0.6);
  // Group nodes, then leaves under their group, leaving room for each leaf's label.
  let gy = 0;
  const gNodes = groups.map((g) => {
    const node = { ...g, y: gy, h: g.v * scale };
    gy += node.h + 10;
    return node;
  });
  let ly = 0;
  const leaves = groupDefs.flatMap((g) => leavesAll.filter((l) => l.bucket === g.id).sort((a, b) => b.spent - a.spent)).map((l) => {
    const h = l.spent * scale;
    const node = { ...l, y: ly, h };
    ly += Math.max(h, 13) + 3;
    return node;
  });
  const height = Math.max(gy, ly, income * scale) + 4;
  const ribbon = (ax: number, ay: number, bx: number, by: number, h: number) => {
    const m = (ax + bx) / 2;
    return `M ${ax} ${ay} C ${m} ${ay} ${m} ${by} ${bx} ${by} L ${bx} ${by + h} C ${m} ${by + h} ${m} ${ay + h} ${ax} ${ay + h} Z`;
  };
  let fromIncome = 0;
  const offsets = new Map<string, number>();
  const labelChars = Math.floor((w - x2 - nodeW - 6) / 5.2);
  const cut = (s: string) => (s.length > labelChars ? `${s.slice(0, labelChars - 1)}…` : s);
  return (
    <ChartCard
      title={tr('Where the money flows')}
      caption={tr('Your income splits into needs, wants and savings, then into each category. Each stream is as wide as the money in it.')}
      summary={[`${tr('Income')} ${money(income)}`, ...groups.map((g) => `${g.name} ${money(g.v)}`)].join('; ')}
      p={p}
    >
      <Svg width={w} height={height}>
        {gNodes.map((g) => {
          const d = ribbon(x0 + nodeW, fromIncome, x1, g.y, g.h);
          fromIncome += g.h;
          return <Path key={`i-${g.id}`} d={d} fill={g.color} fillOpacity={g.id === 'left' ? 0.16 : 0.3} />;
        })}
        {leaves.map((l) => {
          const g = gNodes.find((x) => x.id === l.bucket)!;
          const from = offsets.get(g.id) ?? g.y;
          offsets.set(g.id, from + l.h);
          return <Path key={`l-${l.name}`} d={ribbon(x1 + nodeW, from, x2, l.y, l.h)} fill={l.color} fillOpacity={0.45} />;
        })}
        <Rect x={x0} y={0} width={nodeW} height={income * scale} rx={3} fill={p.positive} />
        <Rect x={x0 - 2} y={-2} width={nodeW + 4} height={income * scale + 4} rx={5} fill={p.positive} fillOpacity={0.18} />
        {gNodes.map((g) => (
          <G key={g.id}>
            <Rect x={x1} y={g.y} width={nodeW} height={Math.max(2, g.h)} rx={3} fill={g.color} />
            <SvgText x={x1 + nodeW + 4} y={g.y + Math.max(9, g.h / 2) + 3} fill={p.text} fontSize={10} fontWeight="700">{g.name}</SvgText>
            <SvgText x={x1 + nodeW + 4} y={g.y + Math.max(9, g.h / 2) + 15} fill={p.textSecondary} fontSize={9}>{money(g.v)}</SvgText>
          </G>
        ))}
        {leaves.map((l) => (
          <G key={l.name}>
            <Rect x={x2} y={l.y} width={nodeW - 2} height={Math.max(2, l.h)} rx={2} fill={l.color} />
            <SvgText x={x2 + nodeW + 3} y={l.y + Math.max(5, l.h / 2) + 3.5} fill={p.textSecondary} fontSize={9}>{cut(`${l.name} ${money(l.spent)}`)}</SvgText>
          </G>
        ))}
      </Svg>
      <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>{tr('Income {amount}', { amount: money(income) })}{!incomeTx ? ` · ${tr('from your budget')}` : ''}</Text>
    </ChartCard>
  );
}

/** Every payment a star on its day: higher and brighter the bigger it is, coloured by category. */
function PaymentSky({ month, colors, p, money }: { month: MonthRecord; colors: Map<string, string>; p: Palette; money: Money }) {
  const w = useChartWidth();
  const period = monthPeriod(month.id);
  const names = new Map(month.categories.map((c) => [c.id, c.name]));
  const days = Math.round((period.end.getTime() - period.start.getTime()) / 86400000) + 1;
  const pays = month.transactions
    .filter((x) => x.kind !== 'income' && x.amount > 0)
    .map((x) => ({ id: x.id, day: Math.floor((new Date(x.happenedAt).getTime() - period.start.getTime()) / 86400000), amount: x.amount, name: names.get(x.categoryId) ?? tr('Uncategorised'), note: x.note }))
    .filter((x) => x.day >= 0 && x.day < days);
  if (!pays.length) return null;
  const h = 170;
  const lo = Math.max(0, Math.log10(Math.max(1, Math.min(...pays.map((x) => x.amount)))) - 0.15);
  const hi = Math.max(lo + 1, Math.log10(Math.max(...pays.map((x) => x.amount))) + 0.08);
  const X = (d: number) => 12 + (d / Math.max(1, days - 1)) * (w - 24);
  const Y = (a: number) => h - 14 - ((Math.log10(Math.max(1, a)) - lo) / (hi - lo)) * (h - 30);
  const grid = [1, 10, 100, 1000, 10000].filter((v) => Math.log10(v) > lo && Math.log10(v) < hi);
  const todayIndex = Math.floor((Date.now() - period.start.getTime()) / 86400000);
  const shown = [...new Set(pays.map((x) => x.name))];
  const biggest = [...pays].sort((a, b) => b.amount - a.amount).slice(0, 3);
  // A swarm: biggest first, each star slides sideways from its day until it no longer covers another, so a day
  // with many payments (an import dated the 1st) spreads out instead of piling up.
  const placed: { id: string; x: number; y: number; r: number; color: string }[] = [];
  for (const x of [...pays].sort((a, b) => b.amount - a.amount)) {
    const r = Math.min(13, 1.8 + Math.sqrt(x.amount) / 3);
    const y = Y(x.amount);
    const home = X(x.day);
    let cx = home;
    for (let k = 0; k < 400; k += 1) {
      const step = Math.ceil(k / 2) * 2 * (k % 2 ? 1 : -1);
      cx = Math.min(w - r, Math.max(r, home + step));
      if (!placed.some((o) => Math.hypot(o.x - cx, o.y - y) < o.r + r + 1)) break;
    }
    placed.push({ id: x.id, x: cx, y, r, color: colors.get(x.name) ?? p.seriesOther });
  }
  // Small stars drawn last, so they stay visible on top of the glow of big ones.
  const ordered = [...placed].reverse();
  return (
    <ChartCard
      title={tr('Every payment, a star')}
      takeaway={biggest.length ? tr('The biggest payment: {what}, {amount}.', { what: biggest[0].note || biggest[0].name, amount: money(biggest[0].amount) }) : undefined}
      caption={tr('Each payment sits on its day. Bigger payments sit higher and shine larger.')}
      summary={tr('Biggest: {list}', { list: biggest.map((b) => `${b.note || b.name} ${money(b.amount)}`).join(', ') })}
      p={p}
    >
      <View>
        <Stars width={w} height={h} p={p} density={900} />
        <Svg width={w} height={h + 14}>
          {grid.map((v) => (
            <G key={v}>
              <Line x1={0} x2={w} y1={Y(v)} y2={Y(v)} stroke={p.hairline} strokeDasharray="2 4" strokeWidth={1} />
              <SvgText x={w - 2} y={Y(v) - 3} textAnchor="end" fill={p.textTertiary} fontSize={9}>{money(v)}</SvgText>
            </G>
          ))}
          {todayIndex >= 0 && todayIndex < days && (
            <>
              <Line x1={X(todayIndex)} x2={X(todayIndex)} y1={6} y2={h - 8} stroke={p.textTertiary} strokeDasharray="1 3" strokeWidth={1} />
              <SvgText x={X(todayIndex) + 3} y={14} fill={p.textTertiary} fontSize={9}>{tr('Today')}</SvgText>
            </>
          )}
          {placed.map((x) => <Circle key={`g${x.id}`} cx={x.x} cy={x.y} r={x.r * 1.8} fill={x.color} fillOpacity={0.14} />)}
          {ordered.map((x) => <Circle key={x.id} cx={x.x} cy={x.y} r={x.r} fill={x.color} fillOpacity={0.95} />)}
          {[0, 7, 14, 21, 28].filter((d) => d < days).map((d) => (
            <SvgText key={d} x={X(d)} y={h + 10} textAnchor="middle" fill={p.textTertiary} fontSize={9}>{new Date(period.start.getTime() + d * 86400000).getDate()}</SvgText>
          ))}
        </Svg>
      </View>
      <View style={styles.legend}>
        {shown.map((name) => <Key key={name} color={colors.get(name) ?? p.seriesOther} label={name} p={p} />)}
      </View>
    </ChartCard>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Year

/**
 * The year as a skyline: each month a tower as tall as what was spent, under a dashed horizon at that month's
 * budget. Windows below the horizon glow like lamps; anything above it glows red.
 */
function YearSkyline({ months, p, money, onMonth }: { months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  const w = useChartWidth();
  const known = months.filter((m) => m.exists && (m.spent > 0 || m.planned > 0));
  if (!known.length) return null;
  const ground = 186;
  const top = 34;
  const max = Math.max(1, ...known.map((m) => Math.max(m.spent, m.planned))) * 1.04;
  const Y = (v: number) => ground - (v / max) * (ground - top);
  const slot = w / 12;
  const bw = Math.min(26, slot - 5);
  const cols = bw >= 18 ? 2 : 1;
  const ww = (bw - 6 - (cols - 1) * 2) / cols;
  const over = known.filter((m) => m.planned > 0 && isOver(m.spent, m.planned));
  const finished = known.filter((m) => m.planned > 0);
  const priciest = [...known].sort((a, b) => b.spent - a.spent)[0];
  const short = (n: number) => `+${n.toFixed(2)}`;
  // Only the three furthest-over months carry their amount; the list below has the rest.
  const named = new Set([...over].sort((a, b) => b.spent - b.planned - (a.spent - a.planned)).slice(0, 3).map((m) => m.monthId));
  // The horizon steps with each month's own budget.
  const horizon = months
    .map((m, i) => (m.exists && m.planned > 0 ? `M ${i * slot} ${Y(m.planned)} L ${(i + 1) * slot} ${Y(m.planned)}` : ''))
    .join(' ');
  return (
    <ChartCard
      title={tr('Your year after dark')}
      takeaway={
        finished.length
          ? `${tr('{n} of {total} months over budget', { n: over.length, total: finished.length })} · ${tr('{month} cost the most', { month: new Date(Number(priciest.monthId.slice(0, 4)), Number(priciest.monthId.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'long' }) })}`
          : undefined
      }
      summary={rowsSummary(known.map((m) => ({ name: new Date(Number(m.monthId.slice(0, 4)), Number(m.monthId.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'long' }), spent: m.spent, planned: m.planned })), money)}
      p={p}
    >
      <View>
        <Stars width={w} height={ground * 0.45} p={p} />
        <Svg width={w} height={ground + 1}>
          {months.map((m, i) => {
            if (!m.exists || m.spent <= 0) return null;
            const x = i * slot + (slot - bw) / 2;
            const y = Y(m.spent);
            const line = m.planned > 0 ? Y(m.planned) : -1;
            const floors = Math.max(0, Math.floor((ground - y - 6) / 7));
            const out = m.planned > 0 && isOver(m.spent, m.planned);
            return (
              <G key={m.monthId}>
                <Rect x={x} y={y} width={bw} height={ground - y} rx={2} fill={NIGHT} stroke={p.hairline} strokeWidth={1} />
                {Array.from({ length: floors * cols }, (_, k) => {
                  const fy = ground - 8 - Math.floor(k / cols) * 7;
                  const above = line >= 0 && fy + 2 < line && out;
                  return <Rect key={k} x={x + 3 + (k % cols) * (ww + 2)} y={fy} width={ww} height={4} rx={1} fill={above ? p.negative : LAMP} fillOpacity={0.92} />;
                })}
                {out && named.has(m.monthId) && <SvgText x={i === 0 ? x : i === months.length - 1 ? x + bw : x + bw / 2} y={Math.min(y, ...[months[i - 1], months[i + 1]].filter((n) => n?.exists && n.spent > 0 && named.has(n.monthId)).map((n) => Y(n!.spent))) - 5 - (i % 2 ? 11 : 0)} textAnchor={i === 0 ? 'start' : i === months.length - 1 ? 'end' : 'middle'} fill={p.negative} fontSize={9} fontWeight="700">{short(m.spent - m.planned)}</SvgText>}
              </G>
            );
          })}
          <Path d={horizon} stroke={p.textSecondary} strokeWidth={1.5} strokeDasharray="4 4" fill="none" />
          <Line x1={0} x2={w} y1={ground + 0.5} y2={ground + 0.5} stroke={p.hairline} strokeWidth={1} />
        </Svg>
        <MonthTaps slots={months.map((m) => (m.exists && m.spent > 0 ? m.monthId : null))} height={ground + 1} onMonth={onMonth} />
      </View>
      <View style={[styles.axis, { justifyContent: 'space-around' }]}>
        {months.map((m) => <Text key={m.monthId} style={[styles.tiny, { color: p.textTertiary, width: slot, textAlign: 'center' }]}>{monthLetter(m.monthId)}</Text>)}
      </View>
      <View style={styles.legend}>
        <Key color={LAMP} label={tr('Within budget')} p={p} />
        <Key color={p.negative} label={tr('Over budget')} p={p} />
        <Text style={[styles.tiny, { color: p.textTertiary }]}>{tr('Dashed line: that month’s budget')}</Text>
      </View>
    </ChartCard>
  );
}

/** Everyday spending by weekday, as a glowing shape over last year's dashed outline. */
function WeeklyRhythm({ year, allMonths, p, money }: { year: number; allMonths: MonthRecord[]; p: Palette; money: Money }) {
  const w = useChartWidth();
  const todayKey = toDateKey(new Date());
  // Average everyday spending per weekday (Monday first) over the days of `y` that have passed.
  const rhythm = (y: number) => {
    const sum = new Array(7).fill(0);
    const count = new Array(7).fill(0);
    for (const m of allMonths) {
      if (!m.id.startsWith(`${y}-`)) continue;
      for (const d of everydaySpending(m, monthPeriod(m.id))) {
        if (toDateKey(d.date) > todayKey) continue;
        const k = (d.date.getDay() + 6) % 7;
        sum[k] += d.spent;
        count[k] += 1;
      }
    }
    return count.some((c) => c > 0) ? sum.map((s, k) => (count[k] ? s / count[k] : 0)) : null;
  };
  const now = rhythm(year);
  if (!now || now.every((v) => v <= 0)) return null;
  const before = rhythm(year - 1);
  const size = Math.min(w, 260);
  const c = size / 2;
  const R = c - 26;
  const max = Math.max(1, ...now, ...(before ?? [])) * 1.05;
  const pt = (k: number, v: number): [number, number] => {
    const a = ((-90 + (k * 360) / 7) * Math.PI) / 180;
    return [c + Math.cos(a) * (v / max) * R, c + Math.sin(a) * (v / max) * R];
  };
  const names = Array.from({ length: 7 }, (_, k) => new Date(2024, 0, 1 + k).toLocaleDateString(appLocale(), { weekday: 'short' }));
  const longName = (k: number) => new Date(2024, 0, 1 + k).toLocaleDateString(appLocale(), { weekday: 'long' });
  const top = now.indexOf(Math.max(...now));
  const shape = (values: number[]) => values.map((v, k) => pt(k, v).join(',')).join(' ');
  return (
    <ChartCard
      title={tr('The rhythm of your week')}
      takeaway={tr('{day} costs the most: about {amount} a day', { day: longName(top), amount: money(now[top]) })}
      summary={names.map((n, k) => `${n} ${money(now[k])}`).join('; ')}
      p={p}
    >
      <View style={{ alignItems: 'center' }}>
        <Svg width={size} height={size}>
          {[0.33, 0.66, 1].map((f) => <Polygon key={f} points={shape(new Array(7).fill(max * f))} fill="none" stroke={p.hairline} strokeWidth={1} />)}
          {names.map((n, k) => {
            const [ex, ey] = pt(k, max);
            const [lx, ly] = pt(k, max * 1.17);
            return (
              <G key={n}>
                <Line x1={c} y1={c} x2={ex} y2={ey} stroke={p.hairline} strokeWidth={1} />
                <SvgText x={lx} y={ly + 4} textAnchor="middle" fill={k === top ? p.accent : p.textSecondary} fontSize={10} fontWeight={k === top ? '700' : '400'}>{n}</SvgText>
              </G>
            );
          })}
          {before && <Polygon points={shape(before)} fill="none" stroke={p.textTertiary} strokeWidth={1.5} strokeDasharray="4 4" />}
          <Polygon points={shape(now)} fill={p.accent} fillOpacity={0.12} stroke={p.accent} strokeOpacity={0.25} strokeWidth={8} strokeLinejoin="round" />
          <Polygon points={shape(now)} fill={fade(p.accent, 0.14)} stroke={p.accent} strokeWidth={2} strokeLinejoin="round" />
          {now.map((v, k) => {
            const [x, y] = pt(k, v);
            return <Circle key={k} cx={x} cy={y} r={k === top ? 4.5 : 3} fill={p.accent} />;
          })}
        </Svg>
      </View>
      <View style={styles.legend}>
        <Key color={p.accent} label={String(year)} p={p} />
        {before && <Key color={p.textTertiary} label={String(year - 1)} p={p} />}
        <Text style={[styles.tiny, { color: p.textTertiary }]}>{tr('Bills and planned payments left out')}</Text>
      </View>
    </ChartCard>
  );
}

const styles = StyleSheet.create({
  labels: { flexDirection: 'row', marginTop: 6 },
  value: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
  tiny: { fontSize: 10, lineHeight: 13 },
  axis: { flexDirection: 'row', marginTop: 4 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.md, rowGap: 4, marginTop: space.sm },
});

