import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import type { MonthRecord } from '../../budgetModel';
import type { YearMonth } from '../logic/yearInsights';
import { isOver } from '../logic/over';
import { budgetMonthFor, monthPeriod } from '../logic/period';
import { appLocale } from '../logic/locale';
import { type as t, space, type Palette } from '../ui/theme';
import { tr, trn } from '../i18n';
import { ChartCard, categoryTotals, monthLong, monthShort, rowsSummary, useChartWidth, type Money, type OnMonth } from './chartKit';
import { rowsTakeaway } from '../logic/takeaway';

/**
 * Copper's charts: things from a shop. The month is a till receipt and a string of price tags; the year is a wall
 * calendar with a page per month. Paper and ink, so each reads like the real thing.
 */

const PAPER = '#F4EFE6';
const INK = '#2B2621';
const FADED = '#7C7064';
const RED = '#B3261E';
const GREEN = '#3F6E3A';
const PINK = '#FFD9D2';
const STRING = '#8B6A4F';
const MONO = Platform.select({ ios: 'Courier New', default: 'monospace' });

export function CopperMonth({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  return (
    <>
      <Receipt month={month} p={p} money={money} />
      <PriceTags month={month} p={p} money={money} />
    </>
  );
}

export function CopperYear({ months, p, money, onMonth }: { months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  return <WallCalendar months={months} p={p} money={money} onMonth={onMonth} />;
}

// ---------------------------------------------------------------------------------------------------------------
// Month

/** The month as a till slip: each category a line, then spent, budget and what's left. Over lines print in red. */
function Receipt({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  const w = useChartWidth();
  const all = categoryTotals(month).sort((a, b) => b.spent - a.spent);
  if (!all.some((r) => r.spent > 0)) return null;
  const shown = all.filter((r) => r.spent > 0).slice(0, 8);
  const rest = all.filter((r) => r.spent > 0).slice(8);
  const spent = all.reduce((s, r) => s + r.spent, 0);
  const planned = all.reduce((s, r) => s + r.planned, 0);
  const left = planned - spent;
  const period = monthPeriod(month.id);
  const today = new Date();
  const total = Math.round((period.end.getTime() - period.start.getTime()) / 86400000) + 1;
  const day = Math.min(total, Math.max(1, Math.floor((today.getTime() - period.start.getTime()) / 86400000) + 1));
  const live = month.id === budgetMonthFor();
  const title = new Date(Number(month.id.slice(0, 4)), Number(month.id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' });
  // The slip is narrower than the card, centred, with a torn bottom edge.
  const slip = Math.min(w, 320);
  const teeth = Math.floor(slip / 12);
  const edge = `M0 0 ${Array.from({ length: teeth }, (_, i) => `L${(i + 0.5) * (slip / teeth)} 8 L${(i + 1) * (slip / teeth)} 0`).join(' ')} Z`;
  const line = (label: string, value: string, opts: { over?: boolean; big?: boolean } = {}) => (
    <View style={styles.receiptRow} key={label}>
      <Text style={[styles.mono, opts.big && styles.monoBig, opts.over && { color: RED, fontWeight: '700' }, { flex: 1 }]} numberOfLines={1}>{label}</Text>
      <Text style={[styles.mono, opts.big && styles.monoBig, opts.over && { color: RED, fontWeight: '700' }]}>{value}</Text>
    </View>
  );
  const plain = (n: number) => money(n).replace(/[^\d.,\-−]/g, '');
  return (
    <ChartCard title={tr('The month’s receipt')} takeaway={rowsTakeaway(all, money)} caption={tr('Every category as a line, then what you spent, your budget and what’s left.')} summary={rowsSummary(all, money)} p={p}>
      <View style={{ alignSelf: 'center', width: slip }}>
        <View style={styles.paper}>
          <Text style={[styles.mono, styles.center, { fontWeight: '700', letterSpacing: 2 }]}>BUDGET BUDDY</Text>
          <Text style={[styles.mono, styles.center, styles.small]}>
            {live ? tr('{month} · day {day} of {total}', { month: title, day, total }) : title}
          </Text>
          <View style={styles.dash} />
          {shown.map((r) => {
            const out = r.planned > 0 && isOver(r.spent, r.planned);
            return line(out ? tr('{name} · over {amount}', { name: r.name, amount: plain(r.spent - r.planned) }) : r.name, plain(r.spent), { over: out });
          })}
          {rest.length > 0 && line(trn(rest.length, '{n} more', '{n} more'), plain(rest.reduce((s, r) => s + r.spent, 0)))}
          <View style={styles.dash} />
          {line(tr('SPENT'), plain(spent), { big: true })}
          {line(tr('BUDGET'), plain(planned))}
          {left >= 0 ? line(tr('LEFT'), plain(left), { big: true }) : line(tr('OVER'), plain(-left), { big: true, over: true })}
          <View style={styles.dash} />
          <Text style={[styles.mono, styles.center, styles.small]}>{live ? tr('Thank you. Come again tomorrow.') : tr('Thank you. Come again.')}</Text>
        </View>
        <Svg width={slip} height={9}>
          <Path d={edge} fill={PAPER} />
        </Svg>
      </View>
    </ChartCard>
  );
}

/** Each category a price tag on a string, with what's left in big type. Pink when over; a tick when used as planned. */
function PriceTags({ month, p, money }: { month: MonthRecord; p: Palette; money: Money }) {
  const w = useChartWidth();
  const rows = categoryTotals(month).filter((r) => r.planned > 0).sort((a, b) => b.planned - a.planned).slice(0, 9);
  if (!rows.length) return null;
  const cols = 3;
  const gap = 10;
  const tw = (w - gap * (cols - 1)) / cols;
  const th = 82;
  const over = rows.filter((r) => isOver(r.spent, r.planned));
  const shape = `M${tw * 0.22} 0 L${tw * 0.78} 0 L${tw} 14 L${tw} ${th - 8} Q${tw} ${th} ${tw - 8} ${th} L8 ${th} Q0 ${th} 0 ${th - 8} L0 14 Z`;
  const short = (s: string) => (s.length > 13 ? `${s.slice(0, 12)}…` : s);
  const lines = Math.ceil(rows.length / cols);
  return (
    <ChartCard title={tr('Price tags')} takeaway={rowsTakeaway(rows, money)} caption={tr('Each tag shows what’s left of a budget. Pink means over; a tick means used up as planned.')} summary={rowsSummary(rows, money)} p={p}>
      <View style={{ gap: 16 }}>
        {Array.from({ length: lines }, (_, line) => (
          <View key={line}>
            <View style={[styles.string, { backgroundColor: STRING }]} />
            <View style={{ flexDirection: 'row', gap }}>
              {rows.slice(line * cols, line * cols + cols).map((r) => {
                const out = isOver(r.spent, r.planned);
                const left = r.planned - r.spent;
                const done = !out && Math.abs(left) < 0.005;
                return (
                  <Svg key={r.name} width={tw} height={th}>
                    <Path d={shape} fill={out ? PINK : PAPER} />
                    <Circle cx={tw / 2} cy={8} r={4} fill={p.elevated} />
                    <SvgText x={tw / 2} y={28} textAnchor="middle" fill={FADED} fontSize={10.5} fontWeight="700">{short(r.name)}</SvgText>
                    <SvgText x={tw / 2} y={50} textAnchor="middle" fill={out ? RED : INK} fontSize={15} fontWeight="800">
                      {out ? `−${money(-left)}` : money(Math.max(0, left))}{done ? ' ✓' : ''}
                    </SvgText>
                    <SvgText x={tw / 2} y={68} textAnchor="middle" fill={FADED} fontSize={9.5}>
                      {out ? tr('over {amount}', { amount: money(r.planned) }) : done ? tr('all of {amount}', { amount: money(r.planned) }) : tr('left of {amount}', { amount: money(r.planned) })}
                    </SvgText>
                  </Svg>
                );
              })}
            </View>
          </View>
        ))}
      </View>
      <Text style={[t.body, styles.say, { color: over.length ? p.negative : p.text }]}>
        {over.length === 1
          ? tr('{name} is {amount} over', { name: over[0].name, amount: money(over[0].spent - over[0].planned) })
          : over.length
            ? trn(over.length, '{n} tag is over', '{n} tags are over')
            : tr('No tag is over its budget')}
      </Text>
    </ChartCard>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Year

/** Twelve tear-off pages: what each month cost in big type, and how far over or under budget it ran. */
function WallCalendar({ months, p, money, onMonth }: { months: YearMonth[]; p: Palette; money: Money; onMonth?: OnMonth }) {
  const now = budgetMonthFor();
  const lived = months.filter((m) => m.exists && m.monthId < now && m.planned > 0);
  const over = lived.filter((m) => isOver(m.spent, m.planned));
  const priciest = [...months].filter((m) => m.exists && m.spent > 0).sort((a, b) => b.spent - a.spent)[0];
  return (
    <ChartCard
      title={tr('The wall calendar')}
      takeaway={rowsTakeaway(months.filter((m) => m.exists).map((m) => ({ name: monthLong(m.monthId), spent: m.spent, planned: m.planned })), money, 'month')}
      caption={tr('A page for each month: what it cost, and how far over or under its budget.')}
      summary={rowsSummary(months.filter((m) => m.exists).map((m) => ({ name: monthShort(m.monthId), spent: m.spent, planned: m.planned })), money)}
      p={p}
    >
      <View style={styles.calendar}>
        {months.map((m) => {
          const current = m.monthId === now;
          const out = m.planned > 0 && isOver(m.spent, m.planned);
          const empty = !m.exists || (m.spent <= 0 && m.monthId > now);
          const note = empty
            ? '–'
            : current
              ? tr('so far')
              : m.planned <= 0
                ? ''
                : out
                  ? `+${money(m.spent - m.planned)}`
                  : tr('{amount} under', { amount: money(m.planned - m.spent) });
          return (
            <Pressable
              key={m.monthId}
              disabled={!onMonth || !m.exists}
              onPress={() => onMonth?.(m.monthId)}
              accessibilityRole="button"
              accessibilityLabel={monthLong(m.monthId)}
              style={({ pressed }) => [styles.page, { opacity: empty ? 0.35 : pressed ? 0.7 : 1 }]}
            >
              <View style={[styles.pageTop, { backgroundColor: current ? '#9DB59A' : '#C98042' }]}>
                <View style={[styles.ring, { left: '25%' }]} />
                <View style={[styles.ring, { right: '25%' }]} />
                <Text style={[styles.pageMonth, { color: current ? '#1E2A1D' : '#FFFFFF' }]}>{monthShort(m.monthId).toUpperCase()}</Text>
              </View>
              <Text style={styles.pageAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{empty ? ' ' : money(m.spent)}</Text>
              <Text style={[styles.pageNote, { color: out && !current ? RED : current ? FADED : GREEN }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{note}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[t.body, styles.say, { color: over.length ? p.negative : p.text }]}>
        {lived.length
          ? `${trn(over.length, '{n} month over', '{n} months over')}${priciest ? ` · ${tr('{month} cost the most', { month: new Date(Number(priciest.monthId.slice(0, 4)), Number(priciest.monthId.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'long' }) })}` : ''}`
          : tr('The first pages fill in as months finish')}
      </Text>
    </ChartCard>
  );
}

const styles = StyleSheet.create({
  paper: { backgroundColor: PAPER, paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.sm, gap: 2 },
  mono: { fontFamily: MONO, fontSize: 13, color: INK },
  monoBig: { fontSize: 15, fontWeight: '700' },
  small: { fontSize: 11, color: FADED },
  center: { textAlign: 'center' },
  dash: { borderTopWidth: 1, borderStyle: 'dashed', borderColor: '#8B8378', marginVertical: 6 },
  receiptRow: { flexDirection: 'row', gap: 8 },
  string: { height: 2, borderRadius: 1, marginBottom: -1, marginHorizontal: -4 },
  say: { fontWeight: '600', textAlign: 'center', marginTop: space.md },
  calendar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  page: { width: '22.6%', flexGrow: 1, backgroundColor: PAPER, borderRadius: 6, overflow: 'visible', alignItems: 'center', paddingBottom: 6 },
  pageTop: { alignSelf: 'stretch', borderTopLeftRadius: 6, borderTopRightRadius: 6, paddingVertical: 3, alignItems: 'center' },
  ring: { position: 'absolute', top: -3, width: 4, height: 8, borderRadius: 2, backgroundColor: '#5B4636' },
  pageMonth: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  pageAmount: { fontSize: 14, fontWeight: '800', color: INK, marginTop: 5, paddingHorizontal: 4, fontVariant: ['tabular-nums'] },
  pageNote: { fontSize: 10.5, fontWeight: '700', paddingHorizontal: 4, fontVariant: ['tabular-nums'] },
});
