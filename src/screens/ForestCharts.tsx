import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { MonthRecord } from '../../budgetModel';
import type { YearMonth } from '../logic/yearInsights';
import { everydayPace, everydaySpending } from '../logic/daily';
import { isOver } from '../logic/over';
import { budgetMonthFor, monthPeriod } from '../logic/period';
import { appLocale } from '../logic/locale';
import { type as t, space, type Palette } from '../ui/theme';
import { tr } from '../i18n';
import { ChartCard, monthLong, monthShort, type Money, type OnMonth } from './chartKit';
import { useChartWidth } from './chartKit';

/**
 * Forest's charts: a walk outside. The month is a trail you and your money walk along, and stepping stones across a
 * stream, one per week; the year is its four seasons.
 */

const GROUND = '#1B3326';
const PATH = '#3E5E3A';
const SAND = '#C9B98A';
const PINE = '#2E5A33';
const LIME = '#B8E05A';
const WALKER = '#ECEAE6';
const WATER = '#17344A';
const RIPPLE = '#2C5470';
const STONE = ['#7E8C80', '#98A699'];
const RED_STONE = ['#8C5A50', '#B0756A'];

export function ForestMonth({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  return (
    <>
      <Trail month={month} p={p} money={money} />
      <Stones month={month} p={p} money={money} />
    </>
  );
}

export function ForestYear({ months, p, money, onMonth }: { months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  return <Seasons months={months} p={p} money={money} onMonth={onMonth} />;
}

// ---------------------------------------------------------------------------------------------------------------
// Month

/**
 * Two walkers on one path: you, as far into the month as today, and your money, as far into the everyday budget as
 * you've spent. Bills paid on the first don't count, or the money would always start ahead.
 */
function Trail({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  const W = useChartWidth();
  const H = 200;
  const pace = everydayPace(month);
  if (pace.planned <= 0) return null;
  const period = monthPeriod(month.id);
  const days = Math.round((period.end.getTime() - period.start.getTime()) / 86400000) + 1;
  const now = budgetMonthFor();
  const day = month.id < now ? days : month.id > now ? 0 : Math.min(days, Math.max(1, Math.floor((Date.now() - period.start.getTime()) / 86400000) + 1));
  const time = day / days;
  const used = pace.spent / pace.planned;
  // A winding path from bottom left to top right.
  const at = (f: number) => {
    const x = 22 + f * (W - 44);
    const y = H - 34 - f * (H - 74) + Math.sin(f * Math.PI * 2.4) * 26;
    return { x, y };
  };
  const d = Array.from({ length: 61 }, (_, i) => at(i / 60)).map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(' ');
  const you = at(Math.min(1, time));
  const cash = at(Math.min(1, used));
  const beyond = used > 1;
  const ahead = used - time > 0.05;
  const pines = [0.08, 0.2, 0.36, 0.52, 0.66, 0.84].map((f, i) => {
    const q = at(f);
    const up = i % 2 ? 1 : -1;
    return { x: q.x + (i % 3) * 6 - 6, y: q.y + up * 38, s: 9 + (i % 3) * 2 };
  });
  const dayLabel = tr('You · day {day}', { day });
  const moneyLabel = tr('Money · {n}%', { n: Math.round(used * 100) });
  // Labels sit above or below their walker so the two never overlap.
  const close = Math.abs(you.x - cash.x) < 70;
  return (
    <ChartCard
      title={tr('The month’s trail')}
      takeaway={beyond ? tr('The everyday budget is used up, with {n} days to go.', { n: Math.max(0, days - day) }) : ahead ? tr('Spending is ahead of the days: {n}% of the money is gone on day {day}.', { n: Math.round(used * 100), day }) : tr('On track: {n}% of the money is gone on day {day} of {days}.', { n: Math.round(used * 100), day, days })}
      caption={tr('You walk the month day by day; your money walks through the everyday budget. Bills are left out.')}
      summary={tr('Day {day} of {days}; {spent} of {planned} everyday budget spent.', { day, days, spent: money(pace.spent), planned: money(pace.planned) })}
      p={p}
    >
      <Svg width={W} height={H}>
        <Rect x={0} y={0} width={W} height={H} rx={12} fill={GROUND} />
        {pines.map((q, i) => (
          <Path key={i} d={`M${q.x - q.s} ${q.y + q.s * 1.2} L${q.x} ${q.y - q.s * 1.4} L${q.x + q.s} ${q.y + q.s * 1.2} Z`} fill={PINE} />
        ))}
        <Path d={d} stroke={PATH} strokeWidth={14} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <Path d={d} stroke={SAND} strokeWidth={2} strokeDasharray="4 6" strokeLinecap="round" fill="none" />
        <Circle cx={at(0).x} cy={at(0).y} r={5} fill={SAND} />
        <Circle cx={at(1).x} cy={at(1).y} r={5} fill={SAND} />
        {/* The ends are named only when no walker stands near them. */}
        {Math.min(you.x, cash.x) - at(0).x > 60 && <SvgText x={at(0).x} y={at(0).y + 20} fill="#A9C2A0" fontSize={10} textAnchor="start">{tr('Day 1')}</SvgText>}
        {at(1).x - Math.max(you.x, cash.x) > 60 && <SvgText x={at(1).x} y={at(1).y - 12} fill="#A9C2A0" fontSize={10} textAnchor="end">{tr('Day {day}', { day: days })}</SvgText>}
        <Circle cx={you.x} cy={you.y} r={8} fill={WALKER} stroke={GROUND} strokeWidth={2} />
        <Circle cx={cash.x} cy={cash.y} r={8} fill={beyond ? '#FF8A7A' : LIME} stroke={GROUND} strokeWidth={2} />
        <SvgText x={Math.min(W - 40, Math.max(40, you.x))} y={close && you.y >= cash.y ? you.y + 22 : you.y - 14} fill={WALKER} fontSize={10.5} fontWeight="700" textAnchor="middle">{dayLabel}</SvgText>
        <SvgText x={Math.min(W - 44, Math.max(44, cash.x))} y={close && you.y >= cash.y ? cash.y - 14 : cash.y + 22} fill={beyond ? '#FF8A7A' : LIME} fontSize={10.5} fontWeight="700" textAnchor="middle">{moneyLabel}</SvgText>
      </Svg>
      <Text style={[t.body, styles.say, { color: beyond || ahead ? p.negative : p.text }]}>
        {beyond
          ? tr('Your money has reached the end of the trail')
          : ahead
            ? tr('Your money is ahead of you on the trail')
            : used < time - 0.05
              ? tr('You’re ahead of your money: spending slower than the month')
              : tr('You and your money are walking together')}
      </Text>
    </ChartCard>
  );
}

/** Each week of the month a stone across a stream, as big as its everyday spending. Bigger than usual: red. */
function Stones({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  const W = useChartWidth();
  const H = 190;
  const period = monthPeriod(month.id);
  const days = everydaySpending(month, period);
  if (!days.some((d) => d.spent > 0)) return null;
  const weeks: { spent: number; future: boolean }[] = [];
  const today = Date.now();
  days.forEach((d, i) => {
    const w = Math.floor(i / 7);
    weeks[w] = weeks[w] ?? { spent: 0, future: true };
    weeks[w].spent += d.spent;
    if (d.date.getTime() <= today) weeks[w].future = false;
  });
  // A short last week of one or two days joins the week before it.
  if (weeks.length > 4 && days.length - (weeks.length - 1) * 7 < 3) {
    const last = weeks.pop()!;
    weeks[weeks.length - 1].spent += last.spent;
  }
  const lived = weeks.filter((w) => !w.future && w.spent > 0).map((w) => w.spent).sort((a, b) => a - b);
  const usual = lived.length ? lived[Math.floor(lived.length / 2)] : 0;
  const max = Math.max(1, ...weeks.map((w) => w.spent));
  const slot = W / weeks.length;
  const biggest = weeks.reduce((b, w, i) => (w.spent > weeks[b].spent ? i : b), 0);
  return (
    <ChartCard
      title={tr('Stepping stones')}
      takeaway={tr('Week {n} cost the most: {amount}.', { n: biggest + 1, amount: money(weeks[biggest].spent) })}
      caption={tr('Each week of the month is a stone, as big as its everyday spending. A stone much bigger than usual turns red.')}
      summary={weeks.map((w, i) => `${tr('Week {n}', { n: i + 1 })}: ${w.future ? tr('still to come') : money(w.spent)}`).join('; ')}
      p={p}
    >
      <Svg width={W} height={H}>
        <Rect x={0} y={0} width={W} height={H} rx={12} fill={WATER} />
        <Path d={`M0 34 Q ${W * 0.25} 24 ${W * 0.5} 36 T ${W} 30`} stroke={RIPPLE} strokeWidth={2} fill="none" />
        <Path d={`M0 158 Q ${W * 0.28} 148 ${W * 0.54} 162 T ${W} 154`} stroke={RIPPLE} strokeWidth={2} fill="none" />
        {weeks.map((w, i) => {
          const cx = slot * i + slot / 2;
          const cy = 92 + (i % 2 ? 10 : -4);
          const rx = Math.max(12, Math.min(slot / 2 - 4, 14 + Math.sqrt(w.spent / max) * (slot / 2 - 14)));
          const ry = rx * 0.72;
          const big = !w.future && usual > 0 && lived.length >= 2 && w.spent > usual * 1.5;
          const [under, top] = big ? RED_STONE : STONE;
          return (
            <G key={i}>
              {w.future && w.spent <= 0 ? (
                <Ellipse cx={cx} cy={cy} rx={14} ry={10} fill="none" stroke={STONE[1]} strokeWidth={2} strokeDasharray="4 4" />
              ) : (
                <>
                  <Ellipse cx={cx} cy={cy + 4} rx={rx} ry={ry} fill={under} />
                  <Ellipse cx={cx} cy={cy} rx={rx * 0.9} ry={ry * 0.8} fill={top} />
                  {rx > 24 && <SvgText x={cx} y={cy + 4} textAnchor="middle" fill={big ? '#2A0F0B' : '#14201A'} fontSize={10.5} fontWeight="800">{money(w.spent)}</SvgText>}
                </>
              )}
              <SvgText x={cx} y={cy + ry + 24} textAnchor="middle" fill="#B9D2E0" fontSize={10}>{tr('Week {n}', { n: i + 1 })}</SvgText>
              {rx <= 24 && !(w.future && w.spent <= 0) && <SvgText x={cx} y={cy + ry + 36} textAnchor="middle" fill="#E3EEF3" fontSize={9.5} fontWeight="700">{money(w.spent)}</SvgText>}
            </G>
          );
        })}
      </Svg>
      <Text style={[t.body, styles.say, { color: p.text }]}>
        {weeks.filter((w) => !w.future).length <= 1
          ? tr('Week {n} so far: {amount}', { n: biggest + 1, amount: money(weeks[biggest].spent) })
          : tr('Week {n} was the biggest step: {amount}', { n: biggest + 1, amount: money(weeks[biggest].spent) })}
      </Text>
    </ChartCard>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Year

const SEASONS = [
  { key: 'winter', name: () => tr('Winter'), months: [1, 2, 12], bg: '#20343A', fg: '#D7ECF0' },
  { key: 'spring', name: () => tr('Spring'), months: [3, 4, 5], bg: '#2C4426', fg: '#DDF2C9' },
  { key: 'summer', name: () => tr('Summer'), months: [6, 7, 8], bg: '#4A4419', fg: '#FBF1B8' },
  { key: 'autumn', name: () => tr('Autumn'), months: [9, 10, 11], bg: '#4E2E19', fg: '#FBDCC0' },
];

/** The year in four seasons: what each cost and how far over or under budget it ran. Big numbers, no axes. */
function Seasons({ months, p, money, onMonth }: { months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  const now = budgetMonthFor();
  const seasons = SEASONS.map((s) => {
    const ms = months.filter((m) => m.exists && s.months.includes(Number(m.monthId.slice(5, 7))) && m.monthId <= now);
    const finished = ms.filter((m) => m.monthId < now);
    const spent = ms.reduce((sum, m) => sum + m.spent, 0);
    const diff = finished.reduce((sum, m) => sum + (m.spent - m.planned), 0);
    const planned = finished.reduce((sum, m) => sum + m.planned, 0);
    const names = s.months.map((n) => ms.find((m) => Number(m.monthId.slice(5, 7)) === n)).filter(Boolean).map((m) => m!.monthId);
    return { ...s, spent, diff, planned, names, has: ms.length > 0 };
  });
  const known = seasons.filter((s) => s.has && s.spent > 0);
  if (!known.length) return null;
  const top = known.reduce((a, b) => (b.spent > a.spent ? b : a));
  // The month that made the top season what it was.
  const topMonth = months
    .filter((m) => m.exists && top.months.includes(Number(m.monthId.slice(5, 7))))
    .sort((a, b) => b.spent - a.spent)[0];
  return (
    <ChartCard
      title={tr('The four seasons')}
      takeaway={tr('{season} cost the most: {amount}.', { season: top.name(), amount: money(top.spent) })}
      caption={tr('The year by season: what each cost, and how far over or under budget it ran.')}
      summary={known.map((s) => `${s.name()}, ${money(s.spent)}`).join('; ')}
      p={p}
    >
      <View style={styles.seasons}>
        {seasons.map((s) => (
          <View key={s.key} style={[styles.season, { backgroundColor: s.bg, opacity: s.has ? 1 : 0.4 }, s === top && { borderColor: LIME, borderWidth: 2 }]}>
            <Text style={[styles.seasonName, { color: s.fg }]}>{s.name().toUpperCase()}</Text>
            <Text style={[styles.seasonAmount, { color: s.fg }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{s.has ? money(s.spent) : '–'}</Text>
            {s.has && (
              <View style={styles.seasonMonths}>
                {s.names.map((id) => (
                  <Pressable key={id} disabled={!onMonth} onPress={() => onMonth?.(id)} hitSlop={4} accessibilityRole="button" accessibilityLabel={monthLong(id)} style={({ pressed }) => [styles.monthChip, { borderColor: s.fg, opacity: pressed ? 0.6 : 1 }]}>
                    <Text style={[styles.seasonNote, { color: s.fg }]}>{monthShort(id)}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <Text style={[styles.seasonNote, { color: s.fg }]} numberOfLines={2}>
              {!s.has
                ? tr('Still to come')
                : s.planned <= 0
                  ? ''
                  : isOver(s.planned + s.diff, s.planned)
                    ? tr('{amount} over', { amount: money(s.diff) })
                    : tr('{amount} under', { amount: money(Math.max(0, -s.diff)) })}
            </Text>
          </View>
        ))}
      </View>
      <Text style={[t.body, styles.say, { color: p.text }]}>
        {topMonth
          ? tr('{season} cost the most, mostly {month}', { season: top.name(), month: new Date(Number(topMonth.monthId.slice(0, 4)), Number(topMonth.monthId.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'long' }) })
          : tr('{season} cost the most', { season: top.name() })}
      </Text>
    </ChartCard>
  );
}

const styles = StyleSheet.create({
  say: { fontWeight: '600', textAlign: 'center', marginTop: space.md },
  seasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  season: { width: '48%', flexGrow: 1, borderRadius: 12, padding: space.md, gap: 2, borderWidth: 2, borderColor: 'transparent' },
  seasonName: { fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  seasonAmount: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  seasonNote: { fontSize: 12, fontVariant: ['tabular-nums'] },
  seasonMonths: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginVertical: 3 },
  monthChip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
});
