import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { addMonths, getMonthLabel, type MonthRecord } from '../../budgetModel';
import { monthStory, yearStory } from '../logic/story';
import { isOver } from '../logic/over';
import type { CategoryYear, YearMonth } from '../logic/yearInsights';
import { appLocale } from '../logic/locale';
import { space, type Palette } from '../ui/theme';
import { tr, trn } from '../i18n';
import { categoryTotals, type Money } from './chartKit';

/**
 * Refined's Insights: no charts, a story. The month (and the year) as a short deck of cards to swipe through, one
 * fact per card in big type with a plain sentence under it.
 */

/** A drawn picture on a card: a pile of coins growing with what's spent, or a balance weighing budget against spending. */
type Art = { kind: 'coins'; share: number } | { kind: 'scale'; spent: number; budget: number };
type Story = { key: string; icon: keyof typeof Feather.glyphMap; label: string; big: string; line: string; sub?: string; tone?: 'accent' | 'over' | 'plain' | 'good'; art?: Art };

const monthName = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'long' });
const dayName = (iso: string) => new Date(iso).toLocaleDateString(appLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

export function RefinedMonth({ month, months, p, money }: { month: MonthRecord; months: MonthRecord[]; p: Palette; money: Money }) {
  const stories = useMemo(() => {
    const previous = months.find((m) => m.id === addMonths(month.id, -1));
    const s = monthStory(month, previous);
    const out: Story[] = [];
    const names = new Map(month.categories.map((c) => [c.id, c.name]));
    out.push({ key: 'spent', icon: 'shopping-bag', label: tr('So far'), big: money(s.spent), line: tr('spent in {month}', { month: monthName(month.id) }), sub: s.planned > 0 ? tr('of {amount} planned', { amount: money(s.planned) }) : undefined, tone: 'plain', art: { kind: 'coins', share: s.planned > 0 ? s.spent / s.planned : 0.6 } });
    if (s.planned > 0) {
      if (s.left >= 0) {
        const days = s.daysLeft ?? 0;
        out.push({ key: 'left', icon: 'feather', label: tr('Still to spend'), big: money(s.left), line: days > 0 ? trn(days, 'for {n} more day', 'for {n} more days') : tr('left from this month'), sub: days > 0 ? tr('about {amount} a day', { amount: money(s.left / days) }) : undefined, art: { kind: 'scale', spent: s.spent, budget: s.planned } });
      } else {
        out.push({ key: 'left', icon: 'alert-triangle', label: tr('Over budget'), big: money(-s.left), line: tr('more than you planned this month'), tone: 'over', art: { kind: 'scale', spent: s.spent, budget: s.planned } });
      }
    }
    if (s.over.length) {
      out.push({ key: 'over', icon: 'eye', label: tr('Watch out'), big: s.over[0].name, line: tr('is {amount} over its budget', { amount: money(s.over[0].by) }), sub: s.over.length > 1 ? trn(s.over.length - 1, 'and {n} more category', 'and {n} more categories') : undefined, tone: 'over' });
    } else if (s.planned > 0) {
      out.push({ key: 'over', icon: 'smile', label: tr('Good news'), big: tr('Nothing over'), line: tr('every budget is within its plan'), tone: 'good' });
    }
    const done = categoryTotals(month).filter((c) => c.planned > 0 && !isOver(c.spent, c.planned) && c.spent >= c.planned * 0.98);
    if (done.length) {
      out.push({ key: 'done', icon: 'check-circle', label: tr('Paid as planned'), big: String(done.length), line: trn(done.length, 'budget used exactly as planned', 'budgets used exactly as planned'), sub: done.map((c) => c.name).join(' · ') });
    }
    const biggest = [...month.transactions].filter((x) => x.kind !== 'income').sort((a, b) => b.amount - a.amount)[0];
    if (biggest) {
      out.push({ key: 'biggest', icon: 'star', label: tr('Biggest payment'), big: money(biggest.amount), line: biggest.note?.trim() || names.get(biggest.categoryId) || tr('Uncategorised'), sub: `${names.get(biggest.categoryId) ?? ''} · ${dayName(biggest.happenedAt)}`, tone: 'accent' });
    }
    if (s.vsLast !== null && previous && Math.abs(s.vsLast) >= 1) {
      out.push({ key: 'vs', icon: s.vsLast > 0 ? 'trending-up' : 'trending-down', label: tr('Compared with {month}', { month: monthName(previous.id) }), big: money(Math.abs(s.vsLast)), line: s.vsLast > 0 ? tr('more than by this day last month') : tr('less than by this day last month'), tone: s.vsLast > 0 ? 'plain' : 'good' });
    }
    return out;
  }, [month, months, money]);
  return <Deck title={tr('Your {month} in a few cards', { month: monthName(month.id) })} stories={stories} p={p} />;
}

export function RefinedYear({ year, months, categories, allMonths, p, money }: { year: number; months: YearMonth[]; categories: CategoryYear[]; allMonths: MonthRecord[]; p: Palette; money: Money }) {
  const stories = useMemo(() => {
    const out: Story[] = [];
    const known = months.filter((m) => m.exists && m.spent > 0);
    if (!known.length) return out;
    const spent = known.reduce((s, m) => s + m.spent, 0);
    const planned = categories.reduce((s, c) => s + c.planned, 0);
    out.push({ key: 'spent', icon: 'calendar', label: String(year), big: money(spent), line: tr('spent in {year}', { year }), sub: planned > 0 ? tr('of {amount} budgeted', { amount: money(planned) }) : undefined, tone: 'plain', art: { kind: 'coins', share: planned > 0 ? spent / planned : 0.6 } });
    const ys = yearStory(categories);
    if (Math.abs(ys.gap) >= 1) {
      const names = ys.drivers.map((d) => `${d.name} (${d.by > 0 ? '+' : '−'}${money(Math.abs(d.by))})`).join(tr(' and '));
      out.push({ key: 'gap', icon: ys.gap > 0 ? 'alert-triangle' : 'smile', label: ys.gap > 0 ? tr('Over budget') : tr('Under budget'), big: money(Math.abs(ys.gap)), line: ys.gap > 0 ? tr('over budget so far') : tr('under budget so far'), sub: names ? tr('mostly {names}', { names }) : undefined, tone: ys.gap > 0 ? 'over' : 'good', art: { kind: 'scale', spent: spent, budget: spent - ys.gap } });
    }
    const finished = known.filter((m) => m.monthId < `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`);
    const pool = finished.length ? finished : known;
    const priciest = [...pool].sort((a, b) => b.spent - a.spent)[0];
    out.push({ key: 'priciest', icon: 'sun', label: tr('Priciest month'), big: monthName(priciest.monthId), line: money(priciest.spent), sub: priciest.planned > 0 && isOver(priciest.spent, priciest.planned) ? tr('{amount} over its budget', { amount: money(priciest.spent - priciest.planned) }) : undefined });
    if (pool.length > 1) {
      const calmest = [...pool].sort((a, b) => a.spent - b.spent)[0];
      out.push({ key: 'calmest', icon: 'moon', label: tr('Calmest month'), big: monthName(calmest.monthId), line: money(calmest.spent), sub: calmest.planned > 0 && calmest.spent <= calmest.planned ? tr('{amount} under its budget', { amount: money(calmest.planned - calmest.spent) }) : undefined, tone: 'good' });
    }
    const top = [...categories].sort((a, b) => b.spent - a.spent)[0];
    if (top && top.spent > 0) {
      out.push({ key: 'top', icon: 'layers', label: tr('Biggest category'), big: top.name, line: tr('{amount} this year', { amount: money(top.spent) }), sub: tr('{share} of everything you spent', { share: `${Math.round((top.spent / spent) * 100)}%` }), tone: 'accent' });
    }
    const saved = known.reduce((s, m) => s + m.saved, 0);
    if (saved > 0) out.push({ key: 'saved', icon: 'archive', label: tr('Put aside'), big: money(saved), line: tr('saved this year'), tone: 'good' });
    let biggest: { amount: number; note: string; id: string; date: string } | null = null;
    for (const m of allMonths) {
      if (!m.id.startsWith(`${year}-`)) continue;
      for (const x of m.transactions) if (x.kind !== 'income' && (!biggest || x.amount > biggest.amount)) biggest = { amount: x.amount, note: x.note?.trim() || m.categories.find((c) => c.id === x.categoryId)?.name || '', id: x.id, date: x.happenedAt };
    }
    if (biggest) out.push({ key: 'biggest', icon: 'star', label: tr('Biggest payment'), big: money(biggest.amount), line: biggest.note, sub: getMonthLabel(biggest.date.slice(0, 7), appLocale()) });
    return out;
  }, [year, months, categories, allMonths, money]);
  if (!stories.length) return null;
  return <Deck title={tr('Your {year} in a few cards', { year })} stories={stories} p={p} />;
}

/** The deck: cards side by side, one per swipe, with the next one peeking in and dots for where you are. */
function Deck({ title, stories, p }: { title: string; stories: Story[]; p: Palette }) {
  const { width } = useWindowDimensions();
  const cardW = Math.min(width, 520) - space.lg * 2 - 28;
  const gap = space.sm;
  const [index, setIndex] = useState(0);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.max(0, Math.min(stories.length - 1, Math.round(e.nativeEvent.contentOffset.x / (cardW + gap)))));
  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: p.textSecondary }]}>{title}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={cardW + gap}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingHorizontal: space.lg, gap }}
      >
        {stories.map((s, i) => (
          <Card key={s.key} story={s} width={cardW} p={p} n={i + 1} of={stories.length} />
        ))}
      </ScrollView>
      <View style={styles.dots}>
        {stories.map((s, i) => (
          <View key={s.key} style={[styles.dot, { backgroundColor: i === index ? p.accent : p.hairline, width: i === index ? 18 : 6 }]} />
        ))}
      </View>
    </View>
  );
}

function Card({ story, width, p, n, of }: { story: Story; width: number; p: Palette; n: number; of: number }) {
  const tone = story.tone ?? 'plain';
  // Cards with a drawing stay light, so the gold and brass read; an over-budget one says so in red type instead.
  const solid = !story.art && (tone === 'accent' || tone === 'over');
  const bg = !solid ? p.elevated : tone === 'accent' ? p.accent : p.negative;
  const ink = solid ? p.onAccent : p.text;
  const soft = solid ? p.onAccent : p.textSecondary;
  const bigColor = solid ? p.onAccent : tone === 'good' ? p.positive : tone === 'over' ? p.negative : p.text;
  const long = story.big.length > 9;
  return (
    <View
      style={[styles.card, { width, backgroundColor: bg, borderColor: solid ? 'transparent' : tone === 'over' ? p.negative : p.hairline }]}
      accessible
      accessibilityLabel={[story.label, story.big, story.line, story.sub].filter(Boolean).join('. ')}
    >
      <View style={styles.cardHead}>
        <Text style={[styles.label, { color: tone === 'over' && !solid ? p.negative : soft }]}>{story.label}</Text>
        <Text style={[styles.count, { color: soft }]}>{n}/{of}</Text>
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.big, { color: bigColor, fontSize: long || story.art ? 38 : 52, lineHeight: long || story.art ? 44 : 58 }]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.55}>
            {story.big}
          </Text>
          <Text style={[styles.line, { color: ink }]} numberOfLines={3}>{story.line}</Text>
          {story.sub ? <Text style={[styles.sub, { color: soft }]} numberOfLines={3}>{story.sub}</Text> : null}
        </View>
        {story.art?.kind === 'coins' && <Coins id={story.key} share={story.art.share} p={p} />}
        {story.art?.kind === 'scale' && <Balance id={story.key} spent={story.art.spent} budget={story.art.budget} p={p} />}
      </View>
      {!story.art && <Feather name={story.icon} size={64} color={ink} style={styles.icon} />}
    </View>
  );
}

const GOLD = { face: '#F2D27A', mid: '#D9AE45', edge: '#A9802A', rim: '#8A6620', shine: '#FFF4CF' };
const BRASS = { light: '#E9C77B', mid: '#C9A04E', dark: '#8E6B2C' };

/**
 * Gold coins in three piles, front pile tallest: fourteen coins make a full budget, so the piles grow as the month
 * is spent. Coins past the budget are tinted red.
 */
function Coins({ id, share, p }: { id: string; share: number; p: Palette }) {
  const w = 112;
  const h = 128;
  const total = Math.max(1, Math.min(20, Math.round(share * 14)));
  const within = Math.min(total, 14);
  // Share the coins out: front pile first, then the two behind.
  const piles = [0, 0, 0];
  for (let i = 0; i < total; i += 1) piles[i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2] += 1;
  const rx = 21;
  const ry = 6.5;
  const thick = 5.5;
  const spots = [
    { x: 30, base: h - 14, n: piles[1] },
    { x: 80, base: h - 18, n: piles[2] },
    { x: 54, base: h - 6, n: piles[0] },
  ];
  const extra = total - within;
  const g = (name: string) => `${name}-${id}`;
  return (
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
        <LinearGradient id={g('overside')} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#A8443B" />
          <Stop offset="1" stopColor="#7E2F29" />
        </LinearGradient>
      </Defs>
      <Ellipse cx={w / 2} cy={h - 4} rx={w / 2 - 4} ry={6} fill={p.text} fillOpacity={0.08} />
      {spots.map((spot, k) =>
        Array.from({ length: spot.n }, (_, i) => {
          // Past the budget: the top coins of the front pile.
          const over = k === 2 && i >= spot.n - extra;
          const y = spot.base - i * thick;
          const x = spot.x + ((i * 5 + k * 3) % 3) - 1;
          return (
            <G key={`${k}-${i}`}>
              <Path d={`M ${x - rx} ${y - thick} L ${x - rx} ${y} A ${rx} ${ry} 0 0 0 ${x + rx} ${y} L ${x + rx} ${y - thick} Z`} fill={`url(#${g(over ? 'overside' : 'side')})`} />
              {Array.from({ length: 9 }, (__, m) => (
                <Line key={m} x1={x - rx + 3 + m * 4.6} x2={x - rx + 3 + m * 4.6} y1={y - thick + 1.5} y2={y + (m > 1 && m < 8 ? 4 : 1)} stroke={over ? '#6B2722' : GOLD.rim} strokeOpacity={0.45} strokeWidth={0.8} />
              ))}
              <Ellipse cx={x} cy={y - thick} rx={rx} ry={ry} fill={over ? '#D9675C' : `url(#${g('face')})`} stroke={over ? '#7E2F29' : GOLD.rim} strokeWidth={0.8} />
              <Ellipse cx={x} cy={y - thick} rx={rx - 4.5} ry={ry - 1.8} fill="none" stroke={over ? '#7E2F29' : GOLD.edge} strokeOpacity={0.6} strokeWidth={0.8} />
            </G>
          );
        }),
      )}
    </Svg>
  );
}

/**
 * A brass balance: the budget as a gold bar on the left pan, what's been spent as coins on the right. While
 * spending is under budget the budget side sits lower; spend past it and the scale tips the other way.
 */
function Balance({ id, spent, budget, p }: { id: string; spent: number; budget: number; p: Palette }) {
  const w = 124;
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
    <Svg width={w} height={h}>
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
  wrap: { marginTop: space.md },
  title: { fontSize: 13, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase', marginHorizontal: space.xl, marginBottom: space.sm },
  card: { height: 260, borderRadius: 24, padding: space.xl, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 13, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', opacity: 0.85 },
  count: { fontSize: 12, fontWeight: '600', opacity: 0.7, fontVariant: ['tabular-nums'] },
  big: { fontWeight: '800', letterSpacing: -1.5 },
  line: { fontSize: 18, lineHeight: 24, fontWeight: '500', marginTop: 4 },
  sub: { fontSize: 14, lineHeight: 19, marginTop: 6, opacity: 0.9 },
  icon: { position: 'absolute', right: -6, bottom: -8, opacity: 0.1 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5, marginTop: space.sm },
  dot: { height: 6, borderRadius: 3 },
});
