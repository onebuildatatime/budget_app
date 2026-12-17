import React from 'react';
import { isOver, isSavingsCategory } from '../logic/over';
import Svg, { Circle, Path } from 'react-native-svg';
import { arcPath } from '../ui/arcs';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { currency, type CategorySummary } from '../../budgetModel';
import type { HomeLayout } from '../ui/looks';
import { usePalette, type as t, space, toneColor, type Palette } from '../ui/theme';
import { ProgressBar } from '../ui/primitives';
import { tr, trn } from '../i18n';

export type HeroData = {
  /** "Left to spend", "Left for this trip", "Over budget"… */
  label: string;
  /** Left to spend, or the amount over or spent when that's what the label says. */
  amount: number;
  negative: boolean;
  spent: number;
  planned: number;
  ratio: number;
  /** Income and unassigned money; only for monthly budgets. */
  income?: number;
  unassigned?: number;
  daysLeft: number | null;
  /** Day-to-day money only (no bills, saving or planned payments), for the pace. */
  pace?: { spent: number; planned: number };
  /** How far through the period today is, 0–1, or null outside it. */
  progress: number | null;
  /** Extra caption lines: conversion, trip status, money per day. */
  notes: string[];
  currencyCode: string;
};

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** A progress ring drawn with plain views: two half-rings, each rotated into view inside a half-width mask. */
export function Ring({ size, width, progress, color, track, start = 0, sweep = 360 }: { size: number; width: number; progress: number; color: string; track: string; start?: number; sweep?: number }) {
  // Drawn as real arcs: a track over `sweep` degrees from `start` (clockwise from 12 o'clock), and the fill over
  // `progress` of it, with rounded ends.
  const r = (size - width) / 2;
  const c = size / 2;
  const fill = Math.max(0, Math.min(1, progress)) * sweep;
  return (
    <Svg width={size} height={size}>
      {sweep >= 360 ? (
        <Circle cx={c} cy={c} r={r} stroke={track} strokeWidth={width} fill="none" />
      ) : (
        <Path d={arcPath(c, c, r, start, start + sweep)} stroke={track} strokeWidth={width} strokeLinecap="round" fill="none" />
      )}
      {fill > 0.5 && <Path d={arcPath(c, c, r, start, start + fill)} stroke={color} strokeWidth={width} strokeLinecap="round" fill="none" />}
    </Svg>
  );
}

export function HomeHero({ layout, data }: { layout: HomeLayout['hero']; data: HeroData }) {
  const p = usePalette();
  const money = (n: number) => currency(n, data.currencyCode);
  const amountColor = data.negative ? p.heroNegative : p.heroAmount;
  const barColor = isOver(data.spent, data.planned) ? p.negative : data.ratio >= 0.85 ? p.warning : p.positive;
  const notes = data.notes.map((note) => (
    <Text key={note} style={[t.caption, { color: p.onHeroMuted, marginTop: 2 }]}>{note}</Text>
  ));
  const hasBudget = data.planned > 0;

  if (layout === 'ring') {
    return (
      <View style={[styles.card, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
        <View style={styles.row}>
          <RingLabel data={data} size={96} p={p} color={barColor} />
          <View style={[styles.divider, { backgroundColor: p.heroBorder }]} />
          <View style={{ flex: 1 }}>
            <Text style={[t.number, styles.amountL, { color: amountColor }]} adjustsFontSizeToFit numberOfLines={1}>{money(data.amount)}</Text>
            <Text style={[t.body, { color: p.onHero }]}>{data.label}</Text>
            {hasBudget && <Text style={[t.caption, { color: p.onHeroMuted, marginTop: space.xs }]}>{tr('{spent} spent of {planned}', { spent: money(data.spent), planned: money(data.planned) })}</Text>}
          </View>
        </View>
        {notes}
        <MoneyRow data={data} p={p} money={money} />
      </View>
    );
  }

  if (layout === 'pace') {
    const pace = data.pace ?? { spent: data.spent, planned: data.planned };
    const expected = data.progress !== null && pace.planned > 0 ? pace.planned * data.progress : null;
    // A few euros either way is on pace: only a real gap (3% of the money, at least €10) is worth a warning.
    const raw = expected !== null ? expected - pace.spent : null;
    const under = raw !== null && raw < 0 && -raw < Math.max(10, pace.planned * 0.03) ? 0 : raw;
    return (
      <View style={[styles.card, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
        <View style={styles.between}>
          <Text style={[t.overline, { color: p.onHeroMuted }]}>{data.label}</Text>
          {data.daysLeft !== null && <Text style={[t.caption, { color: p.onHeroMuted }]}>{trn(data.daysLeft, '{n} day left', '{n} days left')}</Text>}
        </View>
        <View style={[styles.between, { alignItems: 'flex-end', marginTop: space.xs }]}>
          <Text style={[t.number, styles.amountXL, { color: amountColor, flexShrink: 1 }]} adjustsFontSizeToFit numberOfLines={1}>{money(data.amount)}</Text>
          {data.daysLeft !== null && !data.negative && (
            <View style={[styles.chip, { backgroundColor: p.fill }]}>
              <Text style={[t.bodyStrong, { color: p.text, fontSize: 14 }]}>{tr('{amount} a day', { amount: money(data.amount / data.daysLeft) })}</Text>
            </View>
          )}
        </View>
        {hasBudget && (
          <View style={{ marginTop: space.lg }}>
            <View>
              <ProgressBar ratio={data.ratio} color={barColor} height={12} track={p.heroTrack} />
              {data.progress !== null && <View style={[styles.marker, { left: `${data.progress * 100}%`, backgroundColor: p.onHero, height: 22, top: -5 }]} />}
            </View>
            <View style={[styles.between, { marginTop: space.sm }]}>
              <Text style={[t.caption, { color: p.onHeroMuted }]}>{tr('{amount} spent', { amount: money(data.spent) })}</Text>
              {data.progress !== null && <Text style={[t.caption, { color: p.onHero, fontWeight: '600' }]}>{tr('Today')}</Text>}
              <Text style={[t.caption, { color: p.onHeroMuted }]}>{money(data.planned)}</Text>
            </View>
          </View>
        )}
        {under !== null && hasBudget && (
          <View style={[styles.status, { backgroundColor: under >= 0 ? withAlpha(p.positive, 0.14) : withAlpha(p.warning, 0.16) }]}>
            <Feather name={under >= 0 ? 'check-circle' : 'alert-circle'} size={18} color={under >= 0 ? p.positive : p.warning} />
            <Text style={[t.caption, { color: p.onHero, flex: 1 }]}>
              <Text style={{ fontWeight: '700', color: under >= 0 ? p.positive : p.warning }}>
                {under >= 0 ? (under < 1 ? tr('On pace.') : tr('{amount} under pace.', { amount: money(under) })) : tr('{amount} ahead of pace.', { amount: money(-under) })}
              </Text>{' '}
              {under >= 0 ? tr('Keep this up and you’ll have money left at the end.') : tr('Slow down a little to make it to the end.')}
            </Text>
          </View>
        )}
        {notes}
        {data.income !== undefined && (
          <View style={[styles.tiles, { marginTop: space.md }]}>
            <View style={[styles.tile, { backgroundColor: p.fill }]}>
              <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Income')}</Text>
              <Text style={[t.number, styles.tileAmount, { color: p.text }]}>{money(data.income)}</Text>
            </View>
            <View style={[styles.tile, { backgroundColor: p.fill, borderColor: p.accent, borderWidth: 1, borderStyle: 'dashed' }]}>
              <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Not assigned yet')}</Text>
              <Text style={[t.number, styles.tileAmount, { color: p.text }]}>{money(data.unassigned ?? 0)}</Text>
            </View>
          </View>
        )}
      </View>
    );
  }

  if (layout === 'ringStats') {
    return (
      <View style={styles.bare}>
        <View style={styles.row}>
          <RingLabel data={data} size={100} p={p} color={p.accent} />
          <View style={[styles.divider, { backgroundColor: p.hairline }]} />
          <View style={{ flex: 1 }}>
            <Text style={[t.body, { color: p.textSecondary }]}>{data.label}</Text>
            <Text style={[t.number, styles.amountL, { color: data.negative ? p.negative : p.text }]} adjustsFontSizeToFit numberOfLines={1}>{money(data.amount)}</Text>
            {hasBudget && <Text style={[t.body, { color: p.textSecondary }]}>{tr('{spent} spent of {planned}', { spent: money(data.spent), planned: money(data.planned) })}</Text>}
          </View>
        </View>
        {data.notes.map((note) => <Text key={note} style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{note}</Text>)}
        <Stats
          p={p}
          boxed
          items={[
            ...(data.income !== undefined ? [{ label: tr('Income'), value: money(data.income) }] : []),
            { label: tr('Planned'), value: money(data.planned) },
            ...(data.unassigned !== undefined ? [{ label: tr('Unassigned'), value: money(data.unassigned) }] : [{ label: tr('Spent'), value: money(data.spent) }]),
          ]}
        />
      </View>
    );
  }

  if (layout === 'split') {
    const spentShare = Math.max(0, Math.min(1, data.ratio));
    return (
      <View style={styles.bare}>
        {/* What's left leads; the split bar below shows it against what's spent. */}
        <View>
          <Text style={[t.body, { color: p.textSecondary }]}>{data.label}</Text>
          <Text style={[t.number, styles.amountXL, { color: data.negative ? p.negative : p.text }]} adjustsFontSizeToFit numberOfLines={1}>{money(data.amount)}</Text>
          {hasBudget && <Text style={[t.body, { color: p.textSecondary }]}>{tr('{spent} spent of {planned}', { spent: money(data.spent), planned: money(data.planned) })}</Text>}
        </View>
        {hasBudget && (
          <View style={[styles.split, { backgroundColor: p.positive }]}>
            <View style={[styles.splitPart, { flex: spentShare, paddingHorizontal: spentShare >= 0.2 ? space.md : 0, backgroundColor: p.accent }]}>
              {spentShare >= 0.2 && <Text style={[t.bodyStrong, { color: p.onAccent, fontSize: 14 }]} numberOfLines={1}>{spentShare >= 0.4 ? tr('{percent} spent', { percent: pct(spentShare) }) : pct(spentShare)}</Text>}
            </View>
            {spentShare < 1 && (
              <View style={[styles.splitPart, { flex: 1 - spentShare, alignItems: 'flex-end', paddingHorizontal: space.md }]}>
                {spentShare <= 0.8 && <Text style={[t.bodyStrong, { color: p.bg, fontSize: 14 }]} numberOfLines={1}>{spentShare <= 0.6 ? tr('{percent} remaining', { percent: pct(1 - spentShare) }) : pct(1 - spentShare)}</Text>}
              </View>
            )}
          </View>
        )}
        {data.notes.map((note) => <Text key={note} style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{note}</Text>)}
        <MoneyRow data={data} p={p} money={money} boxed />
      </View>
    );
  }

  // Gauge: a half ring with the amount inside it.
  const size = 260;
  return (
    <View style={styles.bare}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: size, height: size / 2 + 14, overflow: 'hidden' }}>
          <Ring size={size} width={16} progress={Math.min(data.ratio, 1)} color={barColor} track={withAlpha(p.text, 0.12)} start={-90} sweep={180} />
        </View>
        <View style={styles.gaugeText}>
          {hasBudget && <Text style={[t.body, { color: p.textSecondary }]}>{tr('{percent} spent', { percent: pct(data.ratio) })}</Text>}
          <Text style={[t.number, styles.amountL, { color: data.negative ? p.negative : p.text }]} adjustsFontSizeToFit numberOfLines={1}>{money(data.amount)}</Text>
          <Text style={[t.body, { color: p.textSecondary }]}>{data.label}</Text>
        </View>
      </View>
      {data.notes.map((note) => <Text key={note} style={[t.caption, { color: p.textSecondary, marginTop: 2, textAlign: 'center' }]}>{note}</Text>)}
      <Stats
        p={p}
        items={[
          { label: tr('Planned'), value: money(data.planned) },
          { label: tr('Spent'), value: money(data.spent), color: p.accent },
          ...(data.income !== undefined ? [{ label: tr('Income'), value: money(data.income) }] : []),
          ...(data.unassigned !== undefined ? [{ label: tr('Unassigned'), value: money(data.unassigned) }] : []),
        ]}
      />
    </View>
  );
}

function RingLabel({ data, size, p, color }: { data: HeroData; size: number; p: Palette; color: string }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={StyleSheet.absoluteFill}>
        <Ring size={size} width={12} progress={Math.min(data.ratio, 1)} color={color} track={withAlpha(p.onHero, 0.14)} />
      </View>
      <Text style={[t.number, styles.ringPct, { color: p.onHero }]}>{pct(data.ratio)}</Text>
      <Text style={[t.caption, { color: p.onHeroMuted }]}>{tr('spent')}</Text>
    </View>
  );
}

function MoneyRow({ data, p, money, boxed = false }: { data: HeroData; p: Palette; money: (n: number) => string; boxed?: boolean }) {
  if (data.income === undefined) return null;
  const color = boxed ? p.text : p.onHero;
  const muted = boxed ? p.textSecondary : p.onHeroMuted;
  return (
    <View style={[styles.moneyRow, boxed ? [styles.box, { borderColor: p.hairline, backgroundColor: p.elevated }] : { borderTopColor: p.heroBorder, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md }]}>
      <View style={styles.moneyItem}>
        <Feather name="credit-card" size={16} color={p.accent} />
        <Text style={[t.caption, { color: muted }]}>{tr('Income')}</Text>
        <Text style={[t.bodyStrong, { color }]}>{money(data.income)}</Text>
      </View>
      <View style={[styles.vr, { backgroundColor: boxed ? p.hairline : p.heroBorder }]} />
      <View style={styles.moneyItem}>
        <Feather name="layers" size={16} color={p.accent} />
        <Text style={[t.caption, { color: muted }]}>{tr('Unassigned')}</Text>
        <Text style={[t.bodyStrong, { color }]}>{money(data.unassigned ?? 0)}</Text>
      </View>
    </View>
  );
}

function Stats({ items, p, boxed = false, large = false }: { items: { label: string; value: string; color?: string }[]; p: Palette; boxed?: boolean; large?: boolean }) {
  return (
    <View style={[styles.stats, boxed && [styles.box, { borderColor: p.hairline }]]}>
      {items.map((item, i) => (
        <View key={item.label} style={[styles.stat, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: p.hairline }]}>
          <Text style={[t.caption, { color: p.textSecondary }]} numberOfLines={1}>{item.label}</Text>
          <Text style={[large ? [t.number, styles.statLarge] : t.numberMedium, { color: item.color ?? p.text }]} adjustsFontSizeToFit numberOfLines={1}>
            {item.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const icons: [RegExp, keyof typeof Feather.glyphMap][] = [
  [/rent|hous|mortgage|accommodation|stay|hotel|hostel/i, 'home'],
  [/grocer|supermarket/i, 'shopping-cart'],
  [/eat|dining|restaurant|food|coffee|lunch/i, 'coffee'],
  [/transport|getting there|car|fuel|train|taxi/i, 'navigation'],
  [/utilit|electric|energy/i, 'zap'],
  [/health|wellness|insurance|doctor|pharmacy|medic/i, 'heart'],
  [/gym|fitness|sport|workout/i, 'activity'],
  [/fixed|recurring|bills?\b|subscription/i, 'repeat'],
  [/planned|goal/i, 'target'],
  [/family|support|parent/i, 'users'],
  [/lifestyle|personal/i, 'smile'],
  [/phone|internet/i, 'smartphone'],
  [/gift/i, 'gift'],
  [/shop|cloth|outfit/i, 'shopping-bag'],
  [/entertain|fun|going out|activit|lift|equipment/i, 'film'],
  [/travel|trip|holiday|flight/i, 'map'],
  [/child|kid/i, 'users'],
  [/study|school|book/i, 'book-open'],
  [/debt|loan|credit/i, 'credit-card'],
  [/invest|pension|retire/i, 'trending-up'],
  [/emergency|buffer|saving/i, 'shield'],
  [/tax/i, 'file-text'],
];
export const categoryIcon = (name: string) => icons.find(([re]) => re.test(name))?.[1] ?? 'tag';

const iconTints = (p: Palette) => [p.accent, p.positive, p.warning];

/** The category list on Home, shaped by the look: separate cards or one group, plain amounts or pills. */
export function CategoryRows({
  summaries,
  layout,
  progress,
  currencyCode,
  onOpen,
  onPin,
  pinned,
  paceRatio,
}: {
  summaries: CategorySummary[];
  /** Each category's day-to-day share spent (null: bills or planned payments only), for "Ahead of pace". */
  paceRatio?: Map<string, number | null>;
  layout: HomeLayout;
  progress: number | null;
  currencyCode: string;
  onOpen: (id: string) => void;
  /** Press and hold a category to pin it to the top (or unpin it). */
  onPin?: (id: string) => void;
  pinned?: Set<string>;
}) {
  const p = usePalette();
  const money = (n: number) => currency(n, currencyCode);
  const rows = summaries.map((s, index) => {
    const noBudget = s.category.planned <= 0;
    // Red only when clearly over; a euro or two over shows as a warning.
    // Putting more into savings than planned is saving more: shown in green, never as over.
    const extraSaved = !noBudget && isSavingsCategory(s.category) && s.left < -0.005;
    const over = !noBudget && !extraSaved && isOver(s.spent, s.category.planned);
    const slightly = !noBudget && !extraSaved && !over && s.left < -0.005;
    const everyday = paceRatio ? paceRatio.get(s.category.id) ?? null : s.ratio;
    const ahead = layout.paceMarker && progress !== null && !over && everyday !== null && everyday > progress + 0.15;
    // Where this category ends the month at its current pace, when that's clearly over its budget.
    const leftLabel = noBudget ? (s.spent > 0 ? tr('{amount} spent', { amount: money(s.spent) }) : tr('No budget set yet')) : extraSaved ? tr('{amount} extra saved', { amount: money(-s.left) }) : over ? tr('{amount} over', { amount: money(-s.left) }) : slightly ? tr('{amount} over', { amount: money(-s.left) }) : tr('{amount} left', { amount: money(s.left) });
    const tint = iconTints(p)[index % 3];
    return (
      <Pressable
        key={s.category.id}
        onPress={() => onOpen(s.category.id)}
        onLongPress={onPin ? () => onPin(s.category.id) : undefined}
        accessibilityRole="button"
        accessibilityLabel={`${s.category.name}, ${leftLabel}`}
        style={({ pressed }) => [
          styles.category,
          layout.separateCards
            ? [styles.separate, { backgroundColor: p.elevated, borderColor: p.hairline }]
            : index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.hairline },
          pressed && { backgroundColor: p.fill },
        ]}
      >
        <View style={[styles.icon, { backgroundColor: layout.tintedIcons ? withAlpha(tint, 0.16) : 'transparent' }]}>
          <Feather name={categoryIcon(s.category.name)} size={layout.tintedIcons ? 18 : 22} color={layout.tintedIcons ? tint : p.text} />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <View style={styles.between}>
            {/* The name keeps at least half the row; a long amount wraps instead of cutting the name off. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: '50%' }}>
              {pinned?.has(s.category.id) && <Feather name="bookmark" size={13} color={p.accent} />}
              <Text style={[t.bodyStrong, { color: p.text, flexShrink: 1 }]} numberOfLines={2}>{s.category.name}</Text>
            </View>
            {layout.amount === 'pill' && !noBudget ? (
              <View style={[styles.pill, { flexShrink: 1, marginLeft: space.sm, backgroundColor: extraSaved ? p.positive : over ? p.negative : slightly ? p.warning : p.accent }]}>
                <Text style={[t.caption, { color: p.onAccent, fontWeight: '700', textAlign: 'right' }]}>{leftLabel}</Text>
              </View>
            ) : (
              <Text style={[t.bodyStrong, { flexShrink: 1, marginLeft: space.sm, textAlign: 'right', color: extraSaved ? p.positive : over ? p.negative : slightly || ahead ? p.warning : p.text }]}>{leftLabel}</Text>
            )}
          </View>
          <View>
            {/* Spent exactly to plan (a bill paid, a saving made) is done, not a warning. */}
            {/* Spent with no budget of its own: a full bar in a quiet colour, so the spending shows without looking like a warning. */}
            <ProgressBar ratio={noBudget && s.spent > 0 ? 1 : s.ratio} color={noBudget && s.spent > 0 ? p.textTertiary : extraSaved || Math.abs(s.ratio - 1) < 0.0005 ? p.positive : ahead ? p.warning : toneColor(p, s.ratio)} height={6} />
            {layout.paceMarker && progress !== null && <View style={[styles.marker, { left: `${progress * 100}%`, backgroundColor: p.textSecondary, height: 12, top: -3 }]} />}
          </View>
          <View style={styles.between}>
            <Text style={[t.caption, { color: p.textSecondary }]}>{noBudget && s.spent > 0 ? tr('No budget set yet') : tr('{spent} of {planned}', { spent: money(s.spent), planned: money(s.category.planned) })}</Text>
            {ahead ? (
              <Text style={[t.caption, { color: p.warning, fontWeight: '600' }]}>{tr('Ahead of pace')}</Text>
            ) : null}
          </View>
        </View>
        <Feather name="chevron-right" size={16} color={p.textTertiary} />
      </Pressable>
    );
  });
  return layout.separateCards ? (
    <View style={{ gap: space.sm, marginHorizontal: space.lg }}>{rows}</View>
  ) : (
    <View style={[styles.group, { backgroundColor: p.elevated, borderColor: p.hairline }]}>{rows}</View>
  );
}

export function withAlpha(color: string, alpha: number) {
  if (!color.startsWith('#')) return color;
  const n = parseInt(color.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.lg, marginTop: space.lg, padding: space.xl, borderWidth: 1, borderRadius: 24, gap: space.xs },
  bare: { marginHorizontal: space.xl, marginTop: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  divider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  vr: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  amountL: { fontSize: 40, fontWeight: '700', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  amountXL: { fontSize: 50, fontWeight: '700', letterSpacing: -1.6, fontVariant: ['tabular-nums'] },
  ringPct: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  chip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 12 },
  marker: { position: 'absolute', width: 2, borderRadius: 1, marginLeft: -1 },
  status: { flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.md, borderRadius: 14, marginTop: space.md },
  tiles: { flexDirection: 'row', gap: space.md },
  tile: { flex: 1, padding: space.md, borderRadius: 16, gap: 2 },
  tileAmount: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  moneyRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.md },
  moneyItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  box: { borderWidth: 1, borderRadius: 16, padding: space.md },
  stats: { flexDirection: 'row' },
  stat: { flex: 1, paddingHorizontal: space.sm, gap: 2 },
  statLarge: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  split: { flexDirection: 'row', height: 40, borderRadius: 20, overflow: 'hidden' },
  splitPart: { justifyContent: 'center' },
  gaugeText: { position: 'absolute', bottom: 0, alignItems: 'center', left: 0, right: 0 },
  category: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  separate: { borderWidth: 1, borderRadius: 16 },
  group: { marginHorizontal: space.lg, borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
});
