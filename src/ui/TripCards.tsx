import React, { useState } from 'react';
import { withSkips } from '../logic/skips';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { currency, getMonthLabel, type MonthRecord } from '../../budgetModel';
import { useActiveBook, useBudgetStore } from '../store/useBudgetStore';
import { tripInsights } from '../logic/wrapUps';
import { tripSpentHome, tripTotal } from '../logic/tripFund';
import { budgetMonthFor, formatTripRange, fromDateKey, toDateKey } from '../logic/period';
import { addTripExtra, markRepaid, repayments, setAsideFor, tripParts, tripPayments, type TripPart, type TripSummary } from '../logic/trips';
import { useToast } from './Toast';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';
import { usePalette, type as t, space, type Palette } from './theme';
import { ProgressBar } from './primitives';
import { ChartCard } from '../screens/chartKit';
import { useBooks, useGoalMoney, useTripSummaries } from './useGoalMoney';

const dayName = (key: string) => fromDateKey(key).toLocaleDateString(appLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

/** Once a trip is over: what it cost against its budget, per day, where most went, and what happened to the goal. */
export function TripWrapCard() {
  const p = usePalette();
  const book = useActiveBook();
  const months = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const books = useBooks();
  const money = useGoalMoney();
  if (!book?.trip || toDateKey(new Date()) <= book.trip.end) return null;
  const budget = months.reduce((s, m) => s + tripTotal(m), 0);
  const i = tripInsights(months, book.trip, budget);
  if (i.total <= 0) return null;
  const fmt = (n: number) => currency(n, book.currencyCode);
  const goal = book.goalId ? goals.find((g) => g.id === book.goalId) : undefined;
  const home = books.find((b) => b.kind !== 'trip')?.currencyCode ?? book.currencyCode;
  const left = goal ? money.left(goal) : 0;
  const top = i.categories[0];
  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <View style={styles.head}>
        <Feather name="flag" size={16} color={p.accent} />
        <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{tr('Trip wrap-up')}</Text>
      </View>
      <Text style={[t.body, { color: p.text }]}>
        {i.budget > 0
          ? tr('You spent {spent} of {planned}.', { spent: fmt(i.total), planned: fmt(i.budget) })
          : tr('You spent {spent}.', { spent: fmt(i.total) })}{' '}
        {i.during > 0 ? tr('About {amount} a day while you were there.', { amount: fmt(i.perDay) }) : ''}
      </Text>
      {top && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Most went to {name}: {percent}%.', { name: top.name, percent: Math.round(top.share * 100) })}</Text>}
      {goal && (
        <Text style={[t.caption, { color: left < 0 ? p.negative : p.positive }]}>
          {left >= 0
            ? tr('{amount} stays in {goal}.', { amount: currency(left, home), goal: goal.name })
            : tr('{amount} more than {goal} held came from elsewhere.', { amount: currency(-left, home), goal: goal.name })}
        </Text>
      )}
      {goal && left < 0 && <TripExtra tripId={book.id} tripName={book.name} end={book.trip.end} amount={-left} home={home} />}
    </View>
  );
}

/**
 * What a trip spent beyond its goal came out of the monthly budget: one tap records it in the month the trip ended
 * (in its travel category), so that month shows what the trip really cost it.
 */
function TripExtra({ tripId, tripName, end, amount, home }: { tripId: string; tripName: string; end: string; amount: number; home: string }) {
  const p = usePalette();
  const books = useBooks();
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  const monthly = books.find((b) => b.kind !== 'trip');
  const monthId = budgetMonthFor(fromDateKey(end));
  const key = `trip-extra:${tripId}`;
  const name = getMonthLabel(monthId, appLocale());
  if (!monthly || !monthly.months.some((m) => m.id === monthId)) return null;
  if (skip?.includes(key)) return <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Recorded in {month} of {budget}.', { month: name, budget: monthly.name })}</Text>;
  const add = () => {
    const s = useBudgetStore.getState();
    const next = addTripExtra(monthly.months, monthId, { amount, tripName, day: end, label: tr('{trip}: beyond its goal', { trip: tripName }), newCategory: tr('Trips') });
    if (!next) return;
    s.setBudgetMonths(monthly.id, next);
    s.updateSettings({ tidySkip: withSkips(s.settings.tidySkip, [key], budgetMonthFor()) });
    useToast.getState().show(tr('{amount} added to {month}', { amount: currency(amount, home), month: name }), 'success');
  };
  return (
    <View style={{ gap: 2 }}>
      <Text style={[t.caption, { color: p.textSecondary }]}>{tr('That came from your monthly money. Record it in {month} so the month shows it.', { month: name })}</Text>
      <Pressable onPress={add} hitSlop={8} accessibilityRole="button" style={styles.action}>
        <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Add {amount} to {month}', { amount: currency(amount, home), month: name })}</Text>
      </Pressable>
    </View>
  );
}

/** What others paid for you on the trip ("Spent by others – to repay"): tick each off once it's paid back. */
export function RepayCard() {
  const p = usePalette();
  const book = useActiveBook();
  const months = useBudgetStore((s) => s.months);
  if (book?.kind !== 'trip') return null;
  const groups = repayments(months);
  if (!groups.length) return null;
  const code = book.currencyCode;
  const fmt = (n: number) => currency(n, code);
  const open = groups.reduce((s, g) => s + g.openTotal, 0);
  const all = groups.flatMap((g) => [...g.open, ...g.repaid]).sort((a, b) => Number(!!a.repaidAt) - Number(!!b.repaidAt) || b.amount - a.amount);
  const toggle = (id: string, repaid: boolean) => {
    const s = useBudgetStore.getState();
    s.setMonths(markRepaid(s.months, id, repaid ? null : toDateKey(new Date())));
  };
  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <View style={styles.head}>
        <Feather name="repeat" size={16} color={p.accent} />
        <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>
          {open > 0.005 ? tr('{amount} to pay back', { amount: fmt(open) }) : tr('All paid back')}
        </Text>
        {open <= 0.005 && <Feather name="check-circle" size={16} color={p.positive} />}
      </View>
      <Text style={[t.caption, { color: p.textSecondary }]}>{tr('What others paid for you. Tick each one off when you pay it back.')}</Text>
      {all.slice(0, 8).map((x) => {
        const repaid = !!x.repaidAt;
        return (
          <Pressable key={x.id} onPress={() => toggle(x.id, repaid)} accessibilityRole="checkbox" accessibilityState={{ checked: repaid }} style={({ pressed }) => [styles.row, { minHeight: 44, opacity: pressed ? 0.6 : 1 }]}>
            <Feather name={repaid ? 'check-square' : 'square'} size={18} color={repaid ? p.positive : p.textSecondary} />
            <Text style={[t.body, { color: repaid ? p.textSecondary : p.text, flex: 1, textDecorationLine: repaid ? 'line-through' : 'none' }]} numberOfLines={1}>
              {x.note || x.subcategory || tr('Payment')}
            </Text>
            <Text style={[t.body, { color: repaid ? p.textSecondary : p.text }]}>{fmt(x.amount)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Trips side by side, in your own currency: what each cost and what a day of it cost. With `year`, only the trips
 * of that year, with their total (the Year view); without, every trip (a trip's insights), `current` marked.
 */
export function TripsCard({ year, month, current, p }: { year?: number; month?: string; current?: string; p: Palette }) {
  const books = useBooks();
  const all = useTripSummaries();
  const [open, setOpen] = useState<string | null>(null);
  const trips = month !== undefined ? all.filter((x) => x.start.slice(0, 7) === month) : year === undefined ? all : all.filter((x) => Number(x.start.slice(0, 4)) === year);
  if (!trips.length || (year === undefined && month === undefined && trips.length < 2)) return null;
  const home = books.find((b) => b.kind !== 'trip')?.currencyCode ?? books[0]?.currencyCode ?? 'EUR';
  const fmt = (n: number) => currency(n, home);
  const total = trips.reduce((s, x) => s + x.total, 0);
  const dear = [...trips].sort((a, b) => b.perDay - a.perDay);
  const takeaway =
    month !== undefined
      ? trn(trips.length, '{n} trip this month, {amount} in all. Tap it to see where the money went.', '{n} trips this month, {amount} in all. Tap one to see where the money went.', { amount: fmt(total) })
      : year !== undefined
      ? trn(trips.length, '{n} trip in {year}, {amount} in all.', '{n} trips in {year}, {amount} in all.', { year, amount: fmt(total) })
      : tr('{name} cost the most a day: {amount}.', { name: dear[0].name, amount: fmt(dear[0].perDay) });
  const max = Math.max(...trips.map((x) => x.total));
  return (
    <ChartCard
      title={year !== undefined || month !== undefined ? tr('Trips') : tr('Your trips')}
      takeaway={takeaway}
      caption={year !== undefined ? (trips.some((x) => x.from) ? tr('Trip budgets come on top of the months here; trips kept in a month are already part of it.') : tr('Paid from their own trip budgets, on top of the months here.')) : undefined}
      summary={trips.map((x) => `${x.name} ${fmt(x.total)}, ${fmt(x.perDay)}`).join('; ')}
      p={p}
    >
      <View style={{ gap: space.md }}>
        {year !== undefined && <TripYearStrip year={year} trips={trips} p={p} />}
        {trips.map((x) => (
          <View key={x.id} style={{ gap: space.sm }}>
            <Pressable onPress={() => setOpen((o) => (o === x.id ? null : x.id))} accessibilityRole="button" accessibilityState={{ expanded: open === x.id }} accessibilityHint={tr('Shows where its money went')}>
              <TripRow trip={x} mine={x.id === current} ratio={max > 0 ? x.total / max : 0} fmt={fmt} p={p} open={open === x.id} />
            </Pressable>
            {open === x.id && <TripBreakdown trip={x} fmt={fmt} p={p} />}
          </View>
        ))}
      </View>
    </ChartCard>
  );
}

/** The year as twelve months, a dot on each month a trip started in: bigger for a dearer trip. */
function TripYearStrip({ year, trips, p }: { year: number; trips: TripSummary[]; p: Palette }) {
  const max = Math.max(...trips.map((x) => x.total), 1);
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  return (
    <View style={styles.strip} accessible accessibilityLabel={trips.map((x) => x.name).join(', ')}>
      {months.map((id) => {
        const here = trips.filter((x) => x.start.slice(0, 7) === id);
        const total = here.reduce((s, x) => s + x.total, 0);
        const size = here.length ? 10 + 18 * Math.sqrt(total / max) : 0;
        const letter = getMonthLabel(id, appLocale()).slice(0, 1).toUpperCase();
        return (
          <View key={id} style={styles.stripMonth}>
            <View style={styles.stripDot}>
              {here.length > 0 ? (
                <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: here.some((x) => !x.from) ? p.accent : p.series[1] ?? p.accent }} />
              ) : (
                <View style={[styles.stripEmpty, { backgroundColor: p.fill }]} />
              )}
            </View>
            <Text style={[t.caption, { color: here.length ? p.text : p.textTertiary, fontWeight: here.length ? '700' : '400' }]}>{letter}</Text>
          </View>
        );
      })}
    </View>
  );
}

const PART_ICON: Record<TripPart, keyof typeof Feather.glyphMap> = { food: 'coffee', travel: 'navigation', stay: 'home', do: 'star', bought: 'shopping-bag', papers: 'file-text', other: 'more-horizontal' };
const partName = (part: TripPart) =>
  ({ food: tr('Food and drink'), travel: tr('Getting there and around'), stay: tr('Places to stay'), do: tr('Things to do'), bought: tr('Things bought'), papers: tr('Visas and insurance'), other: tr('Other') })[part];

/** Where a trip's money went, in a few plain groups, each with what it was for. */
function TripBreakdown({ trip, fmt, p }: { trip: TripSummary; fmt: (n: number) => string; p: Palette }) {
  const books = useBooks();
  const payments = tripPayments(trip, books);
  const parts = tripParts(payments);
  if (!parts.length) return null;
  const top = parts[0];
  const pot = setAsideFor(trip, books);
  const gap = pot ? trip.total - pot.amount : 0;
  return (
    <View style={[styles.breakdown, { backgroundColor: p.fill }]}>
      <Text style={[t.body, { color: p.text }]}>
        {tr('{part} took the most: {amount} of {total}.', { part: partName(top.part), amount: fmt(top.total), total: fmt(trip.total) })}
      </Text>
      {parts.map((x) => (
        <View key={x.part} style={{ gap: 4 }} accessible accessibilityLabel={`${partName(x.part)} ${fmt(x.total)}`}>
          <View style={styles.row}>
            <Feather name={PART_ICON[x.part]} size={14} color={p.textSecondary} />
            <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{partName(x.part)}</Text>
            <Text style={[t.bodyStrong, { color: p.text }]}>{fmt(x.total)}</Text>
          </View>
          <ProgressBar ratio={trip.total > 0 ? x.total / trip.total : 0} color={p.accent} height={6} />
          <Text style={[t.caption, { color: p.textSecondary }]} numberOfLines={2}>
            {x.payments.slice(0, 5).map((y) => `${y.label} ${fmt(y.amount)}`).join(' · ')}
            {x.payments.length > 5 ? ` · ${trn(x.payments.length - 5, '{n} more', '{n} more')}` : ''}
          </Text>
        </View>
      ))}
      {pot && (
        <Text style={[t.body, { color: Math.abs(gap) < 0.5 || gap < 0 ? p.positive : p.text }]}>
          {Math.abs(gap) < 0.5
            ? tr('{line} had {amount} for it: just right.', { line: pot.line, amount: fmt(pot.amount) })
            : gap < 0
              ? tr('{line} had {amount} for it: {left} to spare.', { line: pot.line, amount: fmt(pot.amount), left: fmt(-gap) })
              : tr('{line} had {amount} for it: it cost {more} more.', { line: pot.line, amount: fmt(pot.amount), more: fmt(gap) })}
        </Text>
      )}
      {payments.length > 0 && (
        <Text style={[t.caption, { color: p.textTertiary }]}>
          {tr('Biggest payment: {label}, {amount}.', { label: payments[0].label, amount: fmt(payments[0].amount) })}
        </Text>
      )}
    </View>
  );
}

function TripRow({ trip, mine, ratio, fmt, p, open }: { trip: TripSummary; mine: boolean; ratio: number; fmt: (n: number) => string; p: Palette; open?: boolean }) {
  const over = trip.budget > 0 && trip.total > trip.budget + 0.5;
  return (
    <View style={{ gap: 4 }}>
      <View style={styles.row}>
        {/* A suitcase for a trip budget of its own, a pin for a trip kept in a month's budget. */}
        <Feather name={trip.from ? 'map-pin' : 'briefcase'} size={14} color={mine ? p.accent : p.textSecondary} />
        <Text style={[t.bodyStrong, { color: mine ? p.accent : p.text, flex: 1 }]} numberOfLines={2}>{trip.name}</Text>
        <Text style={[t.bodyStrong, { color: p.text }]}>{fmt(trip.total)}</Text>
        <Feather name={open ? 'chevron-up' : 'chevron-down'} size={16} color={p.textTertiary} />
      </View>
      <ProgressBar ratio={ratio} color={mine || !trip.from ? p.accent : p.series[1] ?? p.accent} height={8} />
      <View style={styles.row}>
        <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]} numberOfLines={1}>
          {(trip.days === 1
            ? [trip.from, fromDateKey(trip.start).toLocaleDateString(appLocale(), { weekday: 'short', day: 'numeric', month: 'short' }), tr('Day trip')]
            : [trip.from, formatTripRange({ start: trip.start, end: trip.end }), trn(trip.days, '{n} day', '{n} days')]
          ).filter(Boolean).join(' · ')}
        </Text>
        {trip.days > 1 && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{amount} a day', { amount: fmt(trip.perDay) })}</Text>}
      </View>
      {trip.budget > 0 && (
        <Text style={[t.caption, { color: over ? p.negative : p.positive }]}>
          {over ? tr('{amount} over its budget', { amount: fmt(trip.total - trip.budget) }) : tr('Within its budget')}
        </Text>
      )}
    </View>
  );
}

/** Insights for a trip: before, during and after it, the cost of a day, its biggest day and payment, and where it went. */
export function TripInsightsCard({ months, dates, p, homeTotal }: { months: MonthRecord[]; dates: { start: string; end: string }; p: Palette; homeTotal?: string }) {
  const book = useActiveBook();
  const code = book?.currencyCode ?? 'EUR';
  const fmt = (n: number) => currency(n, code);
  const budget = months.reduce((s, m) => s + tripTotal(m), 0);
  const i = tripInsights(months, dates, budget);
  if (i.total <= 0) return null;
  const parts = [
    { key: 'before', label: tr('Before you left'), value: i.before, color: p.series[1] ?? p.accent },
    { key: 'during', label: tr('During the trip'), value: i.during, color: p.accent },
    { key: 'after', label: tr('After'), value: i.after, color: p.textTertiary },
  ].filter((x) => x.value > 0);
  const takeaway = i.during > 0
    ? i.budgetPerDay > 0
      ? tr('{amount} a day while you were there, against {budget} a day in the budget.', { amount: fmt(i.perDay), budget: fmt(i.budgetPerDay) })
      : tr('{amount} a day while you were there.', { amount: fmt(i.perDay) })
    : tr('Nothing paid during the trip yet.');
  return (
    <ChartCard
      title={tr('This trip')}
      takeaway={takeaway}
      summary={[...parts.map((x) => `${x.label} ${fmt(x.value)}`), ...i.categories.slice(0, 5).map((c) => `${c.name} ${fmt(c.spent)}`)].join('; ')}
      p={p}
    >
      <View style={{ gap: space.md }}>
        <View style={styles.bar}>
          {parts.map((x) => <View key={x.key} style={{ flex: x.value, backgroundColor: x.color }} />)}
        </View>
        <View style={styles.legend}>
          {parts.map((x) => (
            <View key={x.key} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: x.color }]} />
              <Text style={[t.caption, { color: p.text }]}>{x.label} </Text>
              <Text style={[t.caption, { color: p.textSecondary }]}>{fmt(x.value)}</Text>
            </View>
          ))}
        </View>
        {i.before > 0 && i.during > 0 && (
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {tr('{percent}% was paid before you left: tickets, stays, papers.', { percent: Math.round((i.before / i.total) * 100) })}
          </Text>
        )}
        <View style={{ gap: 6 }}>
          {i.biggestDay && (
            <View style={styles.row}>
              <Feather name="sun" size={14} color={p.textSecondary} />
              <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]} numberOfLines={1}>{tr('Biggest day: {date}', { date: dayName(i.biggestDay.date) })}</Text>
              <Text style={[t.caption, { color: p.text, fontWeight: '600' }]}>{fmt(i.biggestDay.amount)}</Text>
            </View>
          )}
          {i.biggestPayment && (
            <View style={styles.row}>
              <Feather name="tag" size={14} color={p.textSecondary} />
              <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]} numberOfLines={1}>{tr('Biggest payment: {name}', { name: i.biggestPayment.label || tr('Payment') })}</Text>
              <Text style={[t.caption, { color: p.text, fontWeight: '600' }]}>{fmt(i.biggestPayment.amount)}</Text>
            </View>
          )}
          <View style={styles.row}>
            <Feather name="calendar" size={14} color={p.textSecondary} />
            <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]}>{tr('{n} days, all in', { n: i.days })}</Text>
            <Text style={[t.caption, { color: p.text, fontWeight: '600' }]}>{tr('{amount} a day', { amount: fmt(i.total / Math.max(1, i.days)) })}</Text>
          </View>
          {homeTotal && <Text style={[t.caption, { color: p.textTertiary }]}>{tr('In your own currency: {amount}', { amount: homeTotal })}</Text>}
        </View>
        <View style={{ gap: space.sm }}>
          {i.categories.slice(0, 5).map((c) => (
            <View key={c.name} style={{ gap: 4 }}>
              <View style={styles.row}>
                <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>{c.name}</Text>
                <Text style={[t.caption, { color: p.textSecondary }]}>{fmt(c.spent)} · {Math.round(c.share * 100)}%</Text>
              </View>
              <ProgressBar ratio={c.share} color={p.accent} />
            </View>
          ))}
        </View>
      </View>
    </ChartCard>
  );
}

/** A trip's spending in the home currency, for trips abroad with a rate set. */
export function useTripHomeTotal(): string | undefined {
  const book = useActiveBook();
  const months = useBudgetStore((s) => s.months);
  const books = useBooks();
  if (!book?.conversion) return undefined;
  return currency(tripSpentHome(book, months), book.conversion.currencyCode ?? books.find((b) => b.kind !== 'trip')?.currencyCode ?? '');
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.lg, marginTop: space.lg, padding: space.lg, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  bar: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  strip: { flexDirection: 'row', justifyContent: 'space-between' },
  stripMonth: { alignItems: 'center', gap: 4, flex: 1 },
  stripDot: { height: 30, alignItems: 'center', justifyContent: 'center' },
  stripEmpty: { width: 6, height: 6, borderRadius: 3 },
  breakdown: { borderRadius: 12, padding: space.md, gap: space.md },
});
