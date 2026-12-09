import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { currency, type MonthRecord } from '../../budgetModel';
import { useActiveBook, useBudgetStore } from '../store/useBudgetStore';
import { tripInsights } from '../logic/wrapUps';
import { tripSpentHome, tripTotal } from '../logic/tripFund';
import { fromDateKey, toDateKey } from '../logic/period';
import { appLocale } from '../logic/locale';
import { tr } from '../i18n';
import { usePalette, type as t, space, type Palette } from './theme';
import { ProgressBar } from './primitives';
import { ChartCard } from '../screens/chartKit';
import { useBooks, useGoalMoney } from './useGoalMoney';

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
});
