import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { currency } from '../../budgetModel';
import { useActiveBook, useBudgetStore } from '../store/useBudgetStore';
import { tripSpentHome, tripTotal } from '../logic/tripFund';
import { toDateKey, fromDateKey } from '../logic/period';
import { appLocale } from '../logic/locale';
import { tr } from '../i18n';
import { usePalette, type as t, space } from './theme';
import { ProgressBar } from './primitives';
import { useBooks, useGoalMoney } from './useGoalMoney';

const monthsUntil = (from: Date, to: Date) => Math.max(1, (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth());

/**
 * On a trip paid from a goal: before it starts, how the saving is going and what to put aside each month; once it
 * has started, what the trip has spent from the goal and what's left in it.
 */
export function TripGoalCard() {
  const p = usePalette();
  const book = useActiveBook();
  const goals = useBudgetStore((s) => s.goals);
  const months = useBudgetStore((s) => s.months);
  const books = useBooks();
  const money = useGoalMoney();
  const goal = book?.kind === 'trip' && book.goalId ? goals.find((g) => g.id === book.goalId) : undefined;
  // Once the trip is over, its wrap-up tells what happened to the goal.
  if (!book || !goal || !book.trip || toDateKey(new Date()) > book.trip.end) return null;
  const home = books.find((b) => b.kind !== 'trip')?.currencyCode ?? book.currencyCode;
  const fmt = (n: number) => currency(n, home);
  const left = money.left(goal);
  const spent = tripSpentHome(book, months);
  const planned = months.reduce((s, m) => s + tripTotal(m), 0);
  const budget = book.conversion ? planned * book.conversion.rate : planned;
  const today = toDateKey(new Date());
  const before = today < book.trip.start;

  if (before) {
    // Still saving: the trip's budget against what the goal holds now.
    const need = Math.max(0, budget - left);
    const start = fromDateKey(book.trip.start);
    const perMonth = need / monthsUntil(new Date(), start);
    return (
      <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
        <View style={styles.head}>
          <Feather name="target" size={16} color={p.accent} />
          <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{tr('Saving in {goal}', { goal: goal.name })}</Text>
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{spent} of {planned}', { spent: fmt(Math.max(0, left)), planned: fmt(budget) })}</Text>
        </View>
        <ProgressBar ratio={budget > 0 ? Math.max(0, left) / budget : 0} color={need <= 0 ? p.positive : p.accent} />
        <Text style={[t.caption, { color: need <= 0 ? p.positive : p.textSecondary }]}>
          {need <= 0
            ? tr('The goal covers the whole trip.')
            : tr('{amount} to go: about {monthly} a month until {date}.', { amount: fmt(need), monthly: fmt(perMonth), date: start.toLocaleDateString(appLocale(), { day: 'numeric', month: 'long' }) })}
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <View style={styles.head}>
        <Feather name="target" size={16} color={p.accent} />
        <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{tr('Paid from {goal}', { goal: goal.name })}</Text>
      </View>
      <Text style={[t.body, { color: left < 0 ? p.negative : p.text }]}>
        {left < 0
          ? tr('The trip has spent {amount} more than the goal held.', { amount: fmt(-left) })
          : tr('{spent} spent on this trip · {left} left in the goal', { spent: fmt(spent), left: fmt(left) })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.lg, marginTop: space.lg, padding: space.lg, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
