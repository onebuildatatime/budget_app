import React, { useState } from 'react';
import { isOver } from '../logic/over';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { currency, getTotalPlanned, getTotalSpent, type MonthRecord } from '../../budgetModel';
import { dailyPlan, type Envelope } from '../logic/daily';
import { tripTotal } from '../logic/tripFund';
import type { Period } from '../logic/period';
import { appLocale } from '../logic/locale';
import { usePalette, type as t, space, type Palette } from '../ui/theme';
import { Screen } from '../ui/primitives';
import { tr, trn } from '../i18n';

const BAR_HEIGHT = 72;
const SHORT_BAR_HEIGHT = 80;

/** Shrinks the big amount for longer figures so it stays on one line. */
const bigSize = (text: string) => (text.length <= 5 ? 76 : text.length <= 7 ? 60 : 46);

function withAlpha(hex: string, alpha: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Days up to two weeks get wide labelled bars; longer periods get thin bars with only the first and last date. */
const SHORT_PERIOD = 14;

/**
 * The "Today" home: what can safely be spent today, how each day went, and envelopes for the rest of the period.
 * Shown by looks that use it, while today is inside the budget's period.
 */
export function TodayHome({
  month,
  period,
  currencyCode,
  pill,
  switcher,
  tripName,
  onOpenCategory,
  onPinCategory,
  onEditBudget,
  notice,
}: {
  month: MonthRecord;
  period: Period;
  currencyCode: string;
  /** The budget switcher, top right. */
  pill: React.ReactNode;
  /** Month navigation, for monthly budgets. */
  switcher?: React.ReactNode;
  /** Set for a trip: its name goes in the header and the day count moves onto the card. */
  tripName?: string;
  onOpenCategory: (categoryId: string) => void;
  onPinCategory?: (categoryId: string) => void;
  onEditBudget: () => void;
  /** A card under the hero (importing next month). */
  notice?: React.ReactNode;
}) {
  const p = usePalette();
  // The month-end estimate is a guess from the pace so far: shown when asked for, not as a headline.
  const [showForecast, setShowForecast] = useState(false);
  const plan = dailyPlan(month, period);
  if (!plan) return null;
  const money = (n: number) => currency(n, currencyCode);
  const locale = appLocale();
  const totalDays = plan.days.length;
  const over = plan.safeToday < 0;
  const short = totalDays <= SHORT_PERIOD;
  const barHeight = short ? SHORT_BAR_HEIGHT : BAR_HEIGHT;
  // The daily share sits at a steady height; one big day caps at the top instead of flattening every other day.
  const max = Math.max(plan.baseAllowance * 1.8, 1);
  const lineBottom = Math.min(barHeight, (plan.baseAllowance / max) * barHeight);
  const trip = tripName !== undefined;
  // The headline is the same as every other look's: what's left of the plan. The day's share is an estimate under it.
  const planned = tripName !== undefined ? tripTotal(month) : getTotalPlanned(month);
  const left = planned - getTotalSpent(month);
  const bigText = money(Math.abs(left));
  const dayCount = tr('Day {day} of {total}', { day: String(plan.todayIndex + 1), total: String(totalDays) });
  const dayMonth = (d: Date) => d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const dayAt = (i: number) => new Date(period.start.getFullYear(), period.start.getMonth(), period.start.getDate() + i);
  const envelopesLeft = plan.envelopes.reduce((sum, e) => sum + Math.max(e.left, 0), 0);
  const envelopesPlanned = plan.envelopes.reduce((sum, e) => sum + e.category.planned, 0);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={[t.caption, { color: p.textSecondary, fontWeight: '600' }]}>
              {new Date().toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
            </Text>
            <Text style={[t.title, styles.headerTitle, { color: p.text }]} numberOfLines={1}>
              {trip ? tripName : dayCount}
            </Text>
          </View>
          {pill}
        </View>
        {switcher && <View style={styles.switcher}>{switcher}</View>}

        <View style={[styles.hero, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[t.body, styles.heroLabel, { color: p.onHeroMuted }]}>{left < 0 ? tr('Over budget') : trip ? tr('Left for this trip') : tr('Left to spend')}</Text>
              <Text style={[t.number, styles.big, { color: left < 0 ? p.heroNegative : p.heroAmount, fontSize: bigSize(bigText), lineHeight: bigSize(bigText) * 1.05, marginBottom: -bigSize(bigText) * 0.22 }]} numberOfLines={1}>
                {bigText}
              </Text>
              <Text style={[t.body, styles.heroNote, { color: p.onHero }]}>
                {[
                  tr('Estimated daily budget: {amount}', { amount: money(Math.max(plan.allowanceToday, 0)) }),
                  plan.spentToday > 0 ? tr('{spent} spent today', { spent: money(plan.spentToday) }) : '',
                ].filter(Boolean).join(' · ')}
              </Text>
              {over && <Text style={[t.caption, { color: p.heroNegative, fontWeight: '600' }]}>{tr('{amount} over today’s estimate', { amount: money(-plan.safeToday) })}</Text>}
            </View>
            {trip && (
              <View style={[styles.badge, { backgroundColor: withAlpha(p.heroAmount, 0.14) }]}>
                <Text style={[t.caption, { color: p.heroAmount, fontWeight: '700' }]}>{dayCount}</Text>
              </View>
            )}
          </View>

          <View style={{ marginTop: 18 }} accessible accessibilityLabel={tr('Spending each day this period')}>
            <View style={[styles.bars, { height: barHeight, gap: short ? 8 : 3 }]}>
              {plan.days.map((value, i) => {
                const future = value === null;
                const isToday = i === plan.todayIndex;
                return (
                  <View
                    key={i}
                    style={{
                      flex: 1,
                      borderRadius: short ? 8 : 3,
                      height: future ? lineBottom : Math.max(short ? 6 : 4, (Math.min(value, max) / max) * barHeight),
                      // Days to come: a soft preview of each day's share.
                      backgroundColor: future
                        ? withAlpha(p.onHero.startsWith('#') ? p.onHero : '#FFFFFF', 0.1)
                        : isToday
                          ? p.heroAmount
                          : value > plan.baseAllowance
                            ? '#F2B45A'
                            : withAlpha(p.heroAmount.startsWith('#') ? p.heroAmount : '#FFFFFF', 0.45),

                    }}
                  />
                );
              })}
              <View style={[styles.line, { bottom: lineBottom, borderColor: p.onHeroMuted }]} />
            </View>
            {short ? (
              <View style={[styles.axis, { gap: 8 }]}>
                {plan.days.map((_, i) => (
                  <Text
                    key={i}
                    style={[styles.axisDay, { color: i === plan.todayIndex ? p.onHero : p.onHeroMuted, fontWeight: i === plan.todayIndex ? '700' : '400' }]}
                    numberOfLines={1}
                  >
                    {dayAt(i).toLocaleDateString(locale, { weekday: 'short' })}
                  </Text>
                ))}
              </View>
            ) : (
              <View style={[styles.axis, { justifyContent: 'space-between' }]}>
                <Text style={[styles.axisDay, { color: p.onHeroMuted, flex: 0 }]}>{dayMonth(period.start)}</Text>
                <Text style={[styles.axisDay, { color: p.onHeroMuted, flex: 0 }]}>{tr('Daily share {amount}', { amount: money(plan.baseAllowance) })}</Text>
                <Text style={[styles.axisDay, { color: p.onHeroMuted, flex: 0 }]}>{dayMonth(period.end)}</Text>
              </View>
            )}
          </View>

          <Text style={[t.body, styles.heroNote, { color: p.onHero, marginTop: 18 }]}>
            {plan.todayIndex >= 3
              ? trn(plan.todayIndex, 'Under on {under} of {n} day.', 'Under on {under} of {n} days.', { under: String(plan.daysUnder) }) + ' '
              : ''}
            {tr('Spend less today and tomorrow’s share goes up.')}
          </Text>
        </View>

        {/* A forecast needs a few days of spending to mean anything. */}
        {plan.todayIndex >= 5 && !showForecast && (
          <Pressable onPress={() => setShowForecast(true)} accessibilityRole="button" style={({ pressed }) => [styles.card, styles.forecast, { backgroundColor: pressed ? p.fill : p.elevated, borderColor: p.hairline }]}>
            <Feather name="trending-up" size={18} color={p.textSecondary} />
            <Text style={[t.body, { color: p.text, flex: 1 }]}>{trip ? tr('Estimate the end of the trip') : tr('Estimate the end of the month')}</Text>
            <Feather name="chevron-down" size={16} color={p.textTertiary} />
          </Pressable>
        )}
        {plan.todayIndex >= 5 && showForecast && <Pressable onPress={() => setShowForecast(false)} accessibilityRole="button" style={[styles.card, styles.forecast, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
          <View style={[styles.icon, { backgroundColor: plan.forecast >= 0 ? p.tint : p.warningTint }]}>
            <Feather name={plan.forecast >= 0 ? 'trending-up' : 'trending-down'} size={22} color={plan.forecast >= 0 ? p.positive : p.onWarningTint} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[t.caption, { color: p.textSecondary }]}>
              {tr('At this pace, on {date}', { date: period.end.toLocaleDateString(locale, { day: 'numeric', month: 'long' }) })}
            </Text>
            <Text style={[t.bodyStrong, { fontSize: 17, fontWeight: '700', color: plan.forecast >= 0 ? p.text : p.negative }]}>
              {plan.forecast >= 0
                ? tr('{amount} left over', { amount: money(plan.forecast) })
                : tr('{amount} over', { amount: money(-plan.forecast) })}
            </Text>
          </View>
        </Pressable>}

        {plan.envelopes.length > 0 && (
          <>
            <Section
              title={trip ? tr('Spending money') : tr('Envelopes')}
              right={
                trip
                  ? tr('{left} of {total} left', { left: money(envelopesLeft), total: money(envelopesPlanned) })
                  : tr('{amount} left', { amount: money(envelopesLeft) })
              }
              onPress={trip ? undefined : onEditBudget}
              action={tr('Edit')}
            />
            <View style={styles.grid}>
              {plan.envelopes.map((e) => (
                <EnvelopeTile
                  key={e.category.id}
                  envelope={e}
                  wide={trip}
                  daysLeft={plan.daysLeft}
                  money={money}
                  p={p}
                  onPress={() => onOpenCategory(e.category.id)}
                  onLongPress={onPinCategory ? () => onPinCategory(e.category.id) : undefined}
                />
              ))}
            </View>
          </>
        )}

        {plan.bills.length > 0 && trip && (
          <>
            <Section title={tr('Booked')} right={tr('Not in your daily money')} />
            <View style={[styles.list, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
              {plan.bills.map((b, i) => (
                <Pressable
                  key={b.category.id}
                  onPress={() => onOpenCategory(b.category.id)}
                  onLongPress={onPinCategory ? () => onPinCategory(b.category.id) : undefined}
                  accessibilityRole="button"
                  style={[styles.booked, i > 0 && { borderTopWidth: 1, borderTopColor: p.hairline }]}
                >
                  <View style={[styles.check, { backgroundColor: p.fill }]}>
                    <Feather name={b.left <= 0 ? 'check' : 'clock'} size={18} color={p.positive} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[t.bodyStrong, { color: p.text }]} numberOfLines={1}>{b.category.name}</Text>
                    <Text style={[t.caption, { color: p.textSecondary }]}>
                      {b.left <= 0 ? tr('Paid') : tr('{amount} to go', { amount: money(b.left) })}
                    </Text>
                  </View>
                  <Text style={[t.bodyStrong, { color: p.text }]}>{money(b.category.planned)}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {plan.bills.length > 0 && !trip && (
          <>
            <Section title={tr('Set aside')} right={plan.setAside > 0 ? tr('{amount} to go', { amount: money(plan.setAside) }) : tr('All paid')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bills}>
              {plan.bills.map((b) => (
                <Pressable
                  key={b.category.id}
                  onPress={() => onOpenCategory(b.category.id)}
                  onLongPress={onPinCategory ? () => onPinCategory(b.category.id) : undefined}
                  accessibilityRole="button"
                  style={[styles.card, styles.bill, { backgroundColor: p.elevated, borderColor: p.hairline }]}
                >
                  <View style={[styles.tag, { backgroundColor: p.fill }]}>
                    <Text style={[t.caption, { color: p.textSecondary, fontWeight: '600' }]}>
                      {b.category.bucket === 'savings' ? tr('Saving') : tr('Bill')}
                    </Text>
                  </View>
                  <Text style={[t.bodyStrong, { color: p.text }]} numberOfLines={1}>{b.category.name}</Text>
                  <Text style={[t.caption, { color: b.left <= 0 ? p.positive : p.textSecondary }]}>
                    {b.left <= 0 ? tr('Done') : tr('{amount} to go', { amount: money(b.left) })}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}

        {/* Notes for the month come after the money for today and the envelopes. */}
        {notice}
      </ScrollView>
    </Screen>
  );
}

/**
 * An envelope with a fill for how much is left: rising from the bottom in a three-column grid, or across from the
 * left on wide two-column tiles (trips), which also show what's left per day.
 */
function EnvelopeTile({
  envelope,
  wide,
  daysLeft,
  money,
  p,
  onPress,
  onLongPress,
}: {
  envelope: Envelope;
  wide: boolean;
  daysLeft: number;
  money: (n: number) => string;
  p: Palette;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { category, left } = envelope;
  const share = category.planned > 0 ? Math.max(0, Math.min(1, left / category.planned)) : 0;
  // Paid exactly as planned (a transfer, a gift fund): done, not running low.
  const done = category.planned > 0 && Math.abs(left) < 0.005;
  const low = !done && (left < 0 || share < 0.15);
  const clearlyOver = isOver(category.planned - left, category.planned);
  const amountColor = clearlyOver ? p.negative : low ? p.onWarningTint : done ? p.positive : p.text;
  const perDay = tr('{amount} a day', { amount: money(Math.max(left, 0) / Math.max(daysLeft, 1)) });
  const amount = (
    <Text style={[t.number, styles.tileAmount, wide && { fontSize: 24 }, { color: amountColor }]} adjustsFontSizeToFit numberOfLines={1}>
      {left < 0 ? tr('{amount} over', { amount: money(-left) }) : done ? tr('Done') : money(left)}
    </Text>
  );
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={tr('{name}: {left} left of {planned}', { name: category.name, left: money(left), planned: money(category.planned) })}
      style={({ pressed }) => [
        styles.tile,
        wide ? styles.wideTile : styles.narrowTile,
        {
          backgroundColor: p.elevated,
          borderColor: low ? (clearlyOver ? p.negative : p.warning) : p.hairline,
          borderWidth: low ? 1.5 : 1,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={StyleSheet.absoluteFill}>
        <View
          style={[
            styles.tileFill,
            wide ? { top: 0, width: `${share * 100}%` } : { right: 0, height: `${share * 100}%` },
            { backgroundColor: low ? p.warningTint : p.tint },
          ]}
        />
      </View>
      <Text style={[t.body, styles.tileName, { color: p.text }]} numberOfLines={1}>
        {category.name}
      </Text>
      {wide ? (
        <View style={styles.wideBottom}>
          <View style={{ flexShrink: 1 }}>{amount}</View>
          <Text style={[t.caption, styles.tileNote, { color: low ? p.onWarningTint : p.textSecondary, fontWeight: low ? '600' : '400' }]} numberOfLines={1}>
            {perDay}
          </Text>
        </View>
      ) : (
        <View>
          {amount}
          <Text style={[t.caption, styles.tileNote, { color: low ? p.onWarningTint : p.textSecondary, fontWeight: low ? '600' : '400' }]} numberOfLines={1}>
            {low && left > 0 ? perDay : tr('of {amount}', { amount: money(category.planned) })}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

function Section({ title, right, action, onPress }: { title: string; right?: string; action?: string; onPress?: () => void }) {
  const p = usePalette();
  return (
    <View style={styles.section}>
      <Text style={[t.title, { color: p.text, fontSize: 22, letterSpacing: -0.3, flex: 1 }]}>{title}</Text>
      {right && <Text style={[t.caption, { color: p.textSecondary, fontSize: 13 }]}>{right}</Text>}
      {onPress && action && (
        <Pressable onPress={onPress} hitSlop={10}>
          <Text style={[t.caption, { color: p.accent === p.hero ? p.text : p.accent, fontWeight: '600' }]}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: 20, paddingTop: space.md },
  headerTitle: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4, marginTop: 2 },
  switcher: { alignSelf: 'flex-start', marginLeft: space.lg, marginTop: space.sm },
  hero: { marginHorizontal: space.lg, marginTop: space.lg, padding: 22, borderRadius: 28, borderWidth: 1 },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  heroLabel: { fontSize: 14, fontWeight: '500' },
  heroNote: { fontSize: 14, lineHeight: 20 },
  badge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  big: { letterSpacing: -3 },
  bars: { flexDirection: 'row', alignItems: 'flex-end' },
  line: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1.5, borderStyle: 'dashed', opacity: 0.55 },
  axis: { flexDirection: 'row', marginTop: space.sm },
  axisDay: { flex: 1, textAlign: 'center', fontSize: 12 },
  card: { borderRadius: 20, borderWidth: 1 },
  forecast: { marginHorizontal: space.lg, marginTop: space.md, padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  section: { flexDirection: 'row', alignItems: 'baseline', gap: space.lg, paddingHorizontal: space.xl, marginTop: space.xl, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: space.lg },
  tile: { borderRadius: 18, justifyContent: 'space-between', overflow: 'hidden' },
  narrowTile: { flexBasis: '30%', flexGrow: 1, height: 118, padding: space.md },
  wideTile: { flexBasis: '45%', flexGrow: 1, height: 100, paddingVertical: space.md, paddingHorizontal: 14 },
  tileFill: { position: 'absolute', left: 0, bottom: 0 },
  tileName: { fontSize: 14, fontWeight: '600' },
  tileAmount: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  tileNote: { fontSize: 12 },
  wideBottom: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  bills: { gap: 10, paddingHorizontal: space.lg },
  bill: { width: 132, padding: space.md, gap: 6 },
  tag: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  list: { marginHorizontal: space.lg, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  booked: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 13, paddingHorizontal: space.lg },
  check: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
