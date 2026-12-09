import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore } from '../store/useBudgetStore';
import { addMonths, compareMonthIds, currency, getMonthLabel, getTotalPlanned, type Category, type MonthRecord } from '../../budgetModel';
import { copyMonth } from '../logic/rollover';
import { monthlyNeeded } from '../logic/goals';
import {
  goalReachedBy,
  recurringPayments,
  seasonalMonths,
  sharedCosts,
  topPlaces,
  tripPlanning,
  unusualPayments,
  usualIncome,
  usualSpending,
  yearOverYear,
} from '../logic/smart';
import { appLocale } from '../logic/locale';
import { applyRebalance, foldSuggestion, rebalance, type Fold, type Rebalance } from '../logic/rebalance';
import { combineInAllMonths } from '../logic/sameCategory';
import { applyRaises, yearRaises } from '../logic/yearPlan';
import { categoryIdentity } from '../logic/yearInsights';
import { budgetMonthFor } from '../logic/period';
import { applyTidyItem, tidyMonth, tidySuggestions, type TidyItem } from '../logic/tidy';
import { applyLineOffer, lineOffers, type LineOffer } from '../logic/lineCarry';
import { triggerHaptic } from '../utils/haptics';
import { useToast } from '../ui/Toast';
import { type as t, space, type Palette } from '../ui/theme';
import { tr, trn } from '../i18n';

const calendarName = (mm: string) => new Date(2000, Number(mm) - 1, 1).toLocaleDateString(appLocale(), { month: 'long' });

/** Smart planning from the budget's history: what changed, what repeats, what's coming and what to set aside. */
export function PlanView({ monthId, p }: { monthId: string; p: Palette }) {
  const months = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const code = useBudgetStore((s) => s.preferences.currencyCode);
  const money = (n: number) => currency(n, code);
  const year = Number(monthId.slice(0, 4));
  const [extra, setExtra] = useState(0);
  const [showAll, setShowAll] = useState(false);
  // The rest of the insights, out of the way until asked for.
  const [more, setMore] = useState(false);

  const data = useMemo(() => {
    const lastMonth = addMonths(monthId, -1);
    return {
      // Only real changes: 15% and €50 or more.
      yoy: yearOverYear(months, year, monthId).filter((y) => Math.abs(y.change) >= 15 && Math.abs(y.now - y.before) >= 50).slice(0, 5),
      recurring: recurringPayments(months, monthId),
      unusual: unusualPayments(months, addMonths(monthId, -2)).slice(0, 5),
      trips: tripPlanning(months),
      // Expensive months only when one is coming up (this month or the next two).
      season: (() => {
        const s = seasonalMonths(months);
        const soon = [0, 1, 2].map((i) => addMonths(monthId, i).slice(5));
        return { ...s, expensive: s.expensive.filter((m) => soon.includes(m.month)) };
      })(),
      places: topPlaces(months, monthId, 5),
      shared: sharedCosts(months, year),
      income: usualIncome(months, monthId),
      review: monthReview(months, lastMonth),
      lastMonth,
    };
  }, [months, monthId, year]);
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  const suggestions = useMemo(() => {
    // Only for months ahead: the past keeps the plan it was lived by, and the month under way keeps the plan it was
    // given (often a sheet imported as is).
    const plan = compareMonthIds(monthId, budgetMonthFor()) > 0 ? rebalance(months, monthId) : null;
    const planKey = plan && `rebalance:${monthId}:${[...plan.raise, ...plan.lower].map((m) => `${m.name}=${m.to}`).join(',') || plan.unmet.map((u) => u.name).join(',')}`;
    return {
      plan: plan && !skip?.includes(planKey!) ? { ...plan, key: planKey! } : null,
      fold: foldSuggestion(months, monthId, skip),
    };
  }, [months, monthId, skip]);

  const cleanup = useCleanup();
  const offers = useLineOffers();
  const hasHistory = months.filter((m) => m.transactions.length > 0).length >= 3;
  if (!hasHistory) {
    return <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{tr('Smart planning appears once you have three months of spending.')}</Text>;
  }

  const current = months.find((m) => m.id === monthId);
  const planned = current ? getTotalPlanned(current) : 0;
  const monthIncome = current ? current.transactions.filter((x) => x.kind === 'income').reduce((s, x) => s + x.amount, 0) || Number(current.monthlyLimit) || 0 : 0;
  const income = monthIncome || data.income || 0;
  const changed = data.recurring.filter((r) => r.change !== 0);
  const incomeOff = income > 0 && planned > 0 && Math.abs(income - planned) >= 1;
  // Price changes first; the full list when asked for.
  const recurringShown = showAll ? data.recurring : changed.length ? changed : data.recurring.slice(0, 3);
  const nextYear = year + 1;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
      {(cleanup.length > 0 || offers.length > 0 || !!data.review || data.unusual.length > 0 || incomeOff || changed.length > 0 || !!suggestions.plan || !!suggestions.fold) && <Group title={tr('Needs attention')} p={p} />}
      {cleanup.length > 0 && <CleanupCard items={cleanup} p={p} money={money} />}
      {offers.length > 0 && <LineOffersCard offers={offers} p={p} money={money} />}
      {suggestions.plan && <RebalanceCard plan={suggestions.plan} monthId={monthId} p={p} money={money} />}
      {suggestions.fold && <FoldCard fold={suggestions.fold} p={p} />}
      {income > 0 && planned > 0 && Math.abs(income - planned) >= 1 && (
        <Card p={p} icon="dollar-sign" title={tr('Income check')}>
          <Text style={[t.body, { color: planned > income ? p.warning : p.text }]}>
            {planned > income
              ? tr('This month plans {planned}, {over} more than your income of {income}.', { planned: money(planned), over: money(planned - income), income: money(income) })
              : income - planned < 1
                ? tr('All of {income} has a job this month.', { income: money(income) })
                : tr('This month plans {planned} of {income}: {left} not given a job yet.', { planned: money(planned), income: money(income), left: money(income - planned) })}
          </Text>
          {!monthIncome && data.income ? <Text style={[t.caption, { color: p.textTertiary }]}>{tr('Using your usual income ({amount}).', { amount: money(data.income) })}</Text> : null}
        </Card>
      )}

      {data.review && (
        <Card p={p} icon="check-square" title={tr('{month} in review', { month: getMonthLabel(data.lastMonth, appLocale()) })}>
          {data.review.over.map((c) => (
            <Row key={c.name} p={p} left={c.name} right={c.saving ? tr('{amount} extra saved', { amount: money(c.by) }) : tr('{amount} over', { amount: money(c.by) })} tone={c.saving ? 'positive' : 'warning'} />
          ))}
          {data.review.under.map((c) => (
            <Row key={c.name} p={p} left={c.name} right={c.saving ? tr('{amount} not saved', { amount: money(c.by) }) : tr('{amount} left', { amount: money(c.by) })} tone={c.saving ? 'warning' : 'positive'} />
          ))}
          {data.review.suggest.length > 0 && (
            <Text style={[t.caption, { color: p.textSecondary, marginTop: space.xs }]}>
              {tr('For next month, try: {list}', { list: data.review.suggest.map((s) => `${s.name} ${money(s.amount)}`).join(' · ') })}
            </Text>
          )}
        </Card>
      )}

      {data.unusual.length > 0 && (
        <Card p={p} icon="alert-circle" title={tr('Unusual payments')}>
          {data.unusual.map((u) => (
            <Row key={u.id} p={p} left={u.note || u.category} sub={tr('{times}× the usual {amount} · {month}', { times: u.times, amount: money(u.usual), month: getMonthLabel(u.monthId, appLocale()) })} right={money(u.amount)} />
          ))}
        </Card>
      )}

      {changed.length > 0 && (
        <Card p={p} icon="repeat" title={tr('Bills and subscriptions')} right={tr('{amount} a year', { amount: money(data.recurring.reduce((s, r) => s + r.yearly, 0)) })}>
          {changed.length > 0 && (
            <Text style={[t.caption, { color: p.warning, marginBottom: space.xs }]}>
              {changed.map((r) => (r.change > 0 ? tr('{name} up {amount}', { name: r.name, amount: money(r.change) }) : tr('{name} down {amount}', { name: r.name, amount: money(-r.change) }))).join(' · ')}
            </Text>
          )}
          {recurringShown.map((r) => (
            <Row key={r.name} p={p} left={r.name} sub={tr('{amount} a month · {n} months', { amount: money(r.typical), n: r.months })} right={money(r.yearly)} />
          ))}
          {data.recurring.length > recurringShown.length || showAll ? (
            <Pressable onPress={() => setShowAll((x) => !x)} hitSlop={8}>
              <Text style={[t.caption, { color: p.accent, fontWeight: '600', marginTop: space.xs }]}>{showAll ? tr('Show less') : tr('Show all {n}', { n: data.recurring.length })}</Text>
            </Pressable>
          ) : null}
        </Card>
      )}

      <Group title={tr('Coming up')} p={p} />
      {data.season.expensive.length > 0 && (
        <Card p={p} icon="calendar" title={tr('Expensive months')}>
          {data.season.expensive.map((m) => (
            <Row key={m.month} p={p} left={calendarName(m.month)} sub={trn(m.years, 'from {n} year', 'from {n} years')} right={`+${money(m.extra)}`} tone="warning" />
          ))}
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {tr('A usual month costs {amount}. Put a little aside in the months before.', { amount: money(data.season.overall) })}
          </Text>
        </Card>
      )}

      {data.trips.trips.length > 0 && (
        <Card p={p} icon="map" title={tr('Trips')}>
          <Text style={[t.body, { color: p.text }]}>
            {tr('A trip costs you about {amount}, about {n} a year. Setting aside {monthly} a month covers them.', { amount: money(data.trips.average), n: Math.round(data.trips.perYear), monthly: money(data.trips.monthly) })}
          </Text>
          {data.trips.trips.slice(0, 5).map((x) => (
            <Row key={x.name} p={p} left={x.name} right={money(x.cost)} />
          ))}
        </Card>
      )}

      <GoalsCard p={p} money={money} />
      {goals.length > 0 && (
        <Card p={p} icon="target" title={tr('Goals: what if')}>
          <View style={styles.stepper}>
            <Pressable onPress={() => setExtra(Math.max(0, extra - 25))} hitSlop={8} style={[styles.stepButton, { backgroundColor: p.fill }]} accessibilityLabel="−">
              <Feather name="minus" size={16} color={p.text} />
            </Pressable>
            <Text style={[t.bodyStrong, { color: p.text, flex: 1, textAlign: 'center' }]}>{tr('Save {amount} more a month', { amount: money(extra) })}</Text>
            <Pressable onPress={() => setExtra(extra + 25)} hitSlop={8} style={[styles.stepButton, { backgroundColor: p.fill }]} accessibilityLabel="+">
              <Feather name="plus" size={16} color={p.text} />
            </Pressable>
          </View>
          {goals.map((g) => {
            const perMonth = goalMonthly(months, g.id, monthId) + extra / goals.length;
            const remaining = g.target - g.saved;
            const by = goalReachedBy(remaining, perMonth);
            const late = by && g.targetDate && by > new Date(g.targetDate);
            return (
              <Row
                key={g.id}
                p={p}
                left={g.name}
                sub={remaining <= 0 ? tr('Reached') : tr('{left} to go · {amount} a month', { left: money(remaining), amount: money(perMonth) })}
                right={remaining <= 0 ? '✓' : by ? by.toLocaleDateString(appLocale(), { month: 'short', year: 'numeric' }) : tr('Not on track')}
                tone={late || !by ? 'warning' : 'positive'}
              />
            );
          })}
          {extra > 0 && <Text style={[t.caption, { color: p.textTertiary }]}>{tr('The extra is shared between your goals.')}</Text>}
        </Card>
      )}

      <YearPlanCard year={nextYear} p={p} />

      <Pressable onPress={() => setMore((v) => !v)} style={styles.more} accessibilityRole="button" accessibilityState={{ expanded: more }}>
        <Text style={[t.bodyStrong, { color: p.accent }]}>{more ? tr('Show less') : tr('More insights')}</Text>
        <Feather name={more ? 'chevron-up' : 'chevron-down'} size={18} color={p.accent} />
      </Pressable>
      {more && (
        <>
      {data.yoy.length > 0 && (
        <Card p={p} icon="trending-up" title={tr('This year vs last year')}>
          {data.yoy.map((y) => (
            <Row key={y.id} p={p} left={y.name} sub={`${money(y.before)} → ${money(y.now)}`} right={`${y.change > 0 ? '+' : ''}${y.change}%`} tone={(y.change > 0) !== /sav|invest|goal/i.test(`${y.id} ${y.name}`) ? 'warning' : 'positive'} />
          ))}
          <Text style={[t.caption, { color: p.textTertiary }]}>{tr('January to {month}, same months each year.', { month: getMonthLabel(monthId, appLocale()) })}</Text>
        </Card>
      )}

      {changed.length === 0 && data.recurring.length > 0 && (
        <Card p={p} icon="repeat" title={tr('Bills and subscriptions')} right={tr('{amount} a year', { amount: money(data.recurring.reduce((s, r) => s + r.yearly, 0)) })}>
          {changed.length > 0 && (
            <Text style={[t.caption, { color: p.warning, marginBottom: space.xs }]}>
              {changed.map((r) => (r.change > 0 ? tr('{name} up {amount}', { name: r.name, amount: money(r.change) }) : tr('{name} down {amount}', { name: r.name, amount: money(-r.change) }))).join(' · ')}
            </Text>
          )}
          {recurringShown.map((r) => (
            <Row key={r.name} p={p} left={r.name} sub={tr('{amount} a month · {n} months', { amount: money(r.typical), n: r.months })} right={money(r.yearly)} />
          ))}
          {data.recurring.length > recurringShown.length || showAll ? (
            <Pressable onPress={() => setShowAll((x) => !x)} hitSlop={8}>
              <Text style={[t.caption, { color: p.accent, fontWeight: '600', marginTop: space.xs }]}>{showAll ? tr('Show less') : tr('Show all {n}', { n: data.recurring.length })}</Text>
            </Pressable>
          ) : null}
        </Card>
      )}

      {data.places.length > 0 && (
        <Card p={p} icon="shopping-bag" title={tr('Where you spend most')}>
          {data.places.map((x) => (
            <Row key={x.name} p={p} left={x.name} sub={trn(x.times, '{n} time in 12 months', '{n} times in 12 months')} right={money(x.total)} />
          ))}
        </Card>
      )}

      {(data.shared.count > 0 || data.shared.repaid > 0) && (
        <Card p={p} icon="users" title={tr('Shared costs in {year}', { year })}>
          {data.shared.count > 0 && <Row p={p} left={tr('Your half of shared payments')} sub={tr('{n} payments, {amount} in total', { n: data.shared.count, amount: money(data.shared.full) })} right={money(data.shared.shared)} />}
          {data.shared.repaid > 0 && <Row p={p} left={tr('Repaid to others')} right={money(data.shared.repaid)} />}
        </Card>
      )}

        </>
      )}
    </ScrollView>
  );
}

/** What a goal usually gets a month: its linked category's usual spending, else nothing. */
function goalMonthly(months: MonthRecord[], goalId: string, monthId: string) {
  const latest = [...months].filter((m) => compareMonthIds(m.id, monthId) <= 0 && m.categories.some((c) => c.goalId === goalId)).sort((a, b) => compareMonthIds(b.id, a.id))[0];
  const category = latest?.categories.find((c) => c.goalId === goalId);
  if (!category) return 0;
  return usualSpending(months, category, addMonths(monthId, 1))?.typical ?? category.planned;
}

/** Last month's categories that went over or stayed well under, with a budget suggestion for each. */
function monthReview(months: MonthRecord[], monthId: string) {
  const month = months.find((m) => m.id === monthId);
  if (!month || !month.transactions.length) return null;
  const rows = month.categories.map((c) => {
    const spent = month.transactions.filter((x) => x.kind !== 'income' && x.categoryId === c.id).reduce((s, x) => s + x.amount, 0);
    return { c, spent, by: Math.round(Math.abs(spent - c.planned) * 100) / 100 };
  });
  const over = rows.filter((r) => r.c.planned > 0 && r.spent > r.c.planned + 5).sort((a, b) => b.by - a.by).slice(0, 3);
  const under = rows.filter((r) => r.c.planned > 0 && r.spent < r.c.planned * 0.6).sort((a, b) => b.by - a.by).slice(0, 2);
  const suggest = [...over, ...under]
    .map((r) => ({ name: r.c.name, amount: usualSpending(months, r.c, addMonths(monthId, 1))?.typical ?? 0, planned: r.c.planned }))
    .filter((s) => s.amount > 0 && Math.abs(s.amount - s.planned) >= 10);
  if (!over.length && !under.length) return null;
  // For saving, more than planned is good news and less is the thing to watch.
  const saving = (c: Category) => c.bucket === 'savings' || /sav|invest/i.test(c.name);
  return { over: over.map((r) => ({ name: r.c.name, by: r.by, saving: saving(r.c) })), under: under.map((r) => ({ name: r.c.name, by: r.by, saving: saving(r.c) })), suggest };
}

/**
 * Plans next year from this one: its empty months start as a copy of the latest lived month. Categories that cost
 * more than planned all year can start at what they really cost instead, so the new year doesn't begin over budget.
 */
function YearPlanCard({ year, p }: { year: number; p: Palette }) {
  const months = useBudgetStore((s) => s.months);
  const code = useBudgetStore((s) => s.preferences.currencyCode);
  const money = (n: number) => currency(n, code);
  const [real, setReal] = useState(true);
  // The budget to start from: the latest month with real spending, which is the plan you actually live by.
  const source = useMemo(
    () => [...months].filter((m) => m.categories.length && m.transactions.length).sort((a, b) => compareMonthIds(b.id, a.id))[0],
    [months],
  );
  // Only categories that carry on into the new year (a finished repayment isn't planned again).
  const raises = useMemo(
    () => (source ? yearRaises(months, year - 1, budgetMonthFor()).filter((r) => source.categories.some((c) => categoryIdentity(c) === r.identity)) : []),
    [months, year, source],
  );
  const ids = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const empty = ids.filter((id) => {
    const existing = months.find((x) => x.id === id);
    return !existing || (existing.categories.length === 0 && existing.transactions.length === 0);
  });
  // Months of that year already planned but not yet lived, which a raise can still reach.
  const ahead = ids.filter((id) => !empty.includes(id) && months.some((m) => m.id === id && m.transactions.length === 0));
  const pending = applyRaises(months, ahead, raises).some((m, i) => m !== months[i]);
  if (!source || (!empty.length && !pending)) return null; // nothing left to plan
  const use = real && raises.length > 0;
  const each = getTotalPlanned(source);
  const extra = raises.reduce((s, r) => s + Math.max(0, r.to - (source.categories.find((c) => categoryIdentity(c) === r.identity)?.planned ?? 0)), 0);
  const done = (message: string, before: typeof months) => {
    triggerHaptic('success');
    useToast.getState().show(message, 'success', { label: tr('Undo'), run: () => useBudgetStore.getState().updateState({ months: before }) });
  };
  const apply = () => {
    const state = useBudgetStore.getState();
    const before = state.months;
    let next = state.months;
    for (const id of empty) next = [...next.filter((x) => x.id !== id), { ...copyMonth(source, id, false, state.goals), recurringPending: true }];
    if (use) next = applyRaises(next, [...empty, ...ahead], raises);
    state.updateState({ months: [...next].sort((a, b) => compareMonthIds(a.id, b.id)) });
    done(trn(empty.length, '{n} month planned', '{n} months planned'), before);
  };
  const update = () => {
    const before = useBudgetStore.getState().months;
    useBudgetStore.getState().updateState({ months: applyRaises(before, ahead, raises) });
    done(tr('{year}’s plan updated', { year }), before);
  };
  return (
    <Card p={p} icon="layers" title={tr('Plan {year} ahead', { year })}>
      {raises.length > 0 && (
        <>
          <Text style={[t.body, { color: p.text }]}>
            {trn(raises.length, 'In {last}, {n} category cost more than planned, on average:', 'In {last}, {n} categories cost more than planned, on average:', { last: year - 1 })}
          </Text>
          {raises.map((r) => (
            <Row key={r.identity} p={p} left={r.name} sub={tr('Planned {planned} a month, really {spent}', { planned: money(r.planned), spent: money(r.spent) })} right={money(r.to)} tone="warning" />
          ))}
        </>
      )}
      {empty.length > 0 ? (
        <>
          {raises.length > 0 && (
            <View style={styles.choice}>
              <Pressable onPress={() => setReal(true)} style={[styles.choiceButton, { borderColor: real ? p.accent : p.hairline, backgroundColor: real ? p.fill : 'transparent' }]} accessibilityRole="radio" accessibilityState={{ selected: real }}>
                <Text style={[t.caption, { color: real ? p.text : p.textSecondary, fontWeight: '700' }]}>{tr('What you really spend')}</Text>
                <Text style={[t.caption, { color: p.textTertiary }]}>{tr('{amount} a month', { amount: money(each + extra) })}</Text>
              </Pressable>
              <Pressable onPress={() => setReal(false)} style={[styles.choiceButton, { borderColor: !real ? p.accent : p.hairline, backgroundColor: !real ? p.fill : 'transparent' }]} accessibilityRole="radio" accessibilityState={{ selected: !real }}>
                <Text style={[t.caption, { color: !real ? p.text : p.textSecondary, fontWeight: '700' }]}>{tr('As {month}', { month: getMonthLabel(source.id, appLocale()) })}</Text>
                <Text style={[t.caption, { color: p.textTertiary }]}>{tr('{amount} a month', { amount: money(each) })}</Text>
              </Pressable>
            </View>
          )}
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {use
              ? tr('Each month starts as a copy of {month}, with these categories at what they really cost. That’s {extra} more a month, so check it fits your income.', { month: getMonthLabel(source.id, appLocale()), extra: money(extra) })
              : tr('Each month starts as a copy of your {month} budget ({amount}), so it fits your income. Adjust any month later.', { month: getMonthLabel(source.id, appLocale()), amount: money(each) })}
          </Text>
          <Pressable onPress={apply} style={({ pressed }) => [styles.planButton, { backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
            <Feather name="zap" size={16} color={p.onAccent} />
            <Text style={[t.bodyStrong, { color: p.onAccent }]}>{trn(empty.length, 'Plan {n} month', 'Plan {n} months')}</Text>
          </Pressable>
        </>
      ) : (
        <Pressable onPress={update} style={({ pressed }) => [styles.planButton, { backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
          <Feather name="trending-up" size={16} color={p.onAccent} />
          <Text style={[t.bodyStrong, { color: p.onAccent }]}>{tr('Use these in {year}’s plan', { year })}</Text>
        </Pressable>
      )}
    </Card>
  );
}

/** Dismissals of Plan's suggestions live with the tidy-up ones, so a "Not now" holds on every device. */
const dismiss = (key: string) => {
  const s = useBudgetStore.getState();
  s.updateSettings({ tidySkip: [...(s.settings.tidySkip ?? []), key].slice(-500) });
};

/**
 * Plans that are always too small, given money from plans that are always too big. One tap applies it to this
 * month and the months planned ahead; the total stays the same, so it still fits the income.
 */
function RebalanceCard({ plan, monthId, p, money }: { plan: Rebalance & { key: string }; monthId: string; p: Palette; money: (n: number) => string }) {
  const months = useBudgetStore((s) => s.months);
  const key = plan.key;
  const ahead = months.filter((m) => compareMonthIds(m.id, monthId) > 0 && m.transactions.length === 0).length;
  const moves = [...plan.raise, ...plan.lower];
  // Nothing to move between everyday categories: offer to raise the plan, from savings when there's room.
  const month = months.find((m) => m.id === monthId);
  const need = moves.length === 0 && plan.unmet.length === 1 ? plan.unmet[0] : null;
  const short = need && month?.categories.find((c) => c.name === need.name);
  const savings = need && month ? month.categories.filter((c) => c.bucket === 'savings' && c.planned >= need.by).sort((a, b) => b.planned - a.planned)[0] : undefined;
  const raise = (from?: Category) => {
    if (!short || !need) return;
    const by = Math.round(need.by * 100) / 100;
    apply({
      ...plan,
      raise: [{ id: short.id, name: short.name, from: short.planned, to: Math.round((short.planned + by) * 100) / 100 }],
      lower: from ? [{ id: from.id, name: from.name, from: from.planned, to: Math.round((from.planned - by) * 100) / 100 }] : [],
    });
    dismiss(key);
  };
  const apply = (change: Rebalance = plan) => {
    const before = useBudgetStore.getState().months;
    useBudgetStore.getState().updateState({ months: applyRebalance(before, monthId, change) });
    triggerHaptic('success');
    useToast.getState().show(tr('Budget rebalanced'), 'success', { label: tr('Undo'), run: () => useBudgetStore.getState().updateState({ months: before }) });
  };
  return (
    <Card p={p} icon="sliders" title={tr('Rebalance your budget')}>
      {moves.map((m) => (
        <Row key={m.id} p={p} left={m.name} sub={`${money(m.from)} → ${money(m.to)}`} right={`${m.to > m.from ? '+' : '−'}${money(Math.abs(m.to - m.from))}`} tone={m.to > m.from ? 'warning' : 'positive'} />
      ))}
      {moves.length > 0 && (
        <Text style={[t.caption, { color: p.textSecondary }]}>
          {tr('From your last {n} months: these went over most months, those stayed well under. The total stays the same.', { n: plan.months })}
        </Text>
      )}
      {plan.unmet.map((u) => (
        <Text key={u.name} style={[t.body, { color: p.text }]}>
          {moves.length
            ? tr('{name} still usually needs {amount} more.', { name: u.name, amount: money(u.by) })
            : savings
              ? tr('{name} usually takes {usual}, {amount} more than planned. Only savings has room.', { name: u.name, usual: money(u.usual), amount: money(u.by) })
              : tr('{name} usually takes {usual}, {amount} more than planned, and went over most months. No other category has room to give, so it needs more income or less spending.', { name: u.name, usual: money(u.usual), amount: money(u.by) })}
        </Text>
      ))}
      <View style={styles.actions}>
        {moves.length > 0 && (
          <Pressable onPress={() => apply()} style={({ pressed }) => [styles.planButton, { flex: 1, marginTop: 0, backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
            <Feather name="check" size={16} color={p.onAccent} />
            <Text style={[t.bodyStrong, { color: p.onAccent }]}>{ahead ? trn(ahead, 'Apply here and to {n} month ahead', 'Apply here and to {n} months ahead') : tr('Apply')}</Text>
          </Pressable>
        )}
        {need && short && savings && (
          <Pressable onPress={() => raise(savings)} style={({ pressed }) => [styles.planButton, { flex: 1, marginTop: 0, backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
            <Text style={[t.bodyStrong, { color: p.onAccent, textAlign: 'center' }]} numberOfLines={2}>{tr('Take {amount} from {name}', { amount: money(need.by), name: savings.name })}</Text>
          </Pressable>
        )}
        {need && short && !savings && (
          <Pressable onPress={() => raise()} style={({ pressed }) => [styles.planButton, { flex: 1, marginTop: 0, backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
            <Text style={[t.bodyStrong, { color: p.onAccent }]}>{tr('Raise to {amount}', { amount: money(short.planned + need.by) })}</Text>
          </Pressable>
        )}
        <Pressable onPress={() => dismiss(key)} hitSlop={8} style={styles.notNow} accessibilityRole="button">
          <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Not now')}</Text>
        </Pressable>
      </View>
      {need && short && savings && (
        <Pressable onPress={() => raise()} hitSlop={8} accessibilityRole="button">
          <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Or raise {name} to {amount} and plan more than before', { name: short.name, amount: money(short.planned + need.by) })}</Text>
        </Pressable>
      )}
    </Card>
  );
}

/** A category that's hardly used, offered once to fold into a bigger one: fewer categories, clearer charts. */
function FoldCard({ fold, p }: { fold: Fold; p: Palette }) {
  const combine = () => {
    const before = useBudgetStore.getState().months;
    const { months: next } = combineInAllMonths(before, fold.into, fold.drop, '', 'sum');
    useBudgetStore.getState().updateState({ months: next });
    triggerHaptic('success');
    useToast.getState().show(tr('{from} is now part of {to}', { from: fold.drop.name, to: fold.into.name }), 'success', {
      label: tr('Undo'),
      run: () => useBudgetStore.getState().updateState({ months: before }),
    });
  };
  return (
    <Card p={p} icon="git-merge" title={tr('Fewer categories')}>
      <Text style={[t.body, { color: p.text }]}>
        {trn(fold.used, '{name} was only used in {n} month of the last 12. Fold it into {into}?', '{name} was only used in {n} months of the last 12. Fold it into {into}?', { name: fold.drop.name, into: fold.into.name })}
      </Text>
      <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Its payments, subcategories and budget move over, in every month.')}</Text>
      <View style={styles.actions}>
        <Pressable onPress={combine} style={({ pressed }) => [styles.planButton, { flex: 1, marginTop: 0, backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
          <Feather name="git-merge" size={16} color={p.onAccent} />
          <Text style={[t.bodyStrong, { color: p.onAccent }]}>{tr('Fold into {name}', { name: fold.into.name })}</Text>
        </Pressable>
        <Pressable onPress={() => dismiss(fold.key)} hitSlop={8} style={styles.notNow} accessibilityRole="button">
          <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Keep it')}</Text>
        </Pressable>
      </View>
    </Card>
  );
}

/** Line budgets last month had for a category this month plans as one sum (see logic/lineCarry). */
function useLineOffers(): LineOffer[] {
  const months = useBudgetStore((s) => s.months);
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  return useMemo(() => lineOffers(months, budgetMonthFor(), new Set(skip ?? [])), [months, skip]);
}

/** Each offer with its lines; nothing changes until "Use them", and "Not now" means it's never asked again. */
function LineOffersCard({ offers, p, money }: { offers: LineOffer[]; p: Palette; money: (n: number) => string }) {
  const use = (offer: LineOffer) => {
    const s = useBudgetStore.getState();
    const before = s.months;
    s.updateState({ months: before.map((m) => (m.id === offer.monthId ? applyLineOffer(m, offer) : m)) });
    triggerHaptic('success');
    useToast.getState().show(tr('{name} has its line budgets', { name: offer.category }), 'success', { label: tr('Undo'), run: () => useBudgetStore.getState().updateState({ months: before }) });
  };
  return (
    <Card p={p} icon="list" title={tr('Line budgets')}>
      <Text style={[t.caption, { color: p.textSecondary }]}>{tr('These categories have a plan but no lines. The month before split the same amount like this.')}</Text>
      {offers.map((offer) => (
        <View key={offer.key} style={{ gap: 4, marginTop: space.sm }}>
          <Text style={[t.bodyStrong, { color: p.text }]}>{`${offer.category} · ${getMonthLabel(offer.monthId, appLocale())}`}</Text>
          <Text style={[t.caption, { color: p.textSecondary }]}>{offer.lines.map(([line, amount]) => `${line} ${money(amount)}`).join(' · ')}</Text>
          <View style={styles.actions}>
            <Pressable onPress={() => use(offer)} style={({ pressed }) => [styles.planButton, { flex: 1, marginTop: 0, backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button" accessibilityLabel={`${tr('Use them')}: ${offer.category}`}>
              <Text style={[t.bodyStrong, { color: p.onAccent }]}>{tr('Use them')}</Text>
            </Pressable>
            <Pressable onPress={() => dismiss(offer.key)} hitSlop={8} style={styles.notNow} accessibilityRole="button" accessibilityLabel={`${tr('Not now')}: ${offer.category}`}>
              <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Not now')}</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </Card>
  );
}

type Cleanup = TidyItem & { monthId: string };

/** Changes the tidy-up only guesses at (alike categories, payments that look counted twice), waiting for a yes. */
function useCleanup(): Cleanup[] {
  const months = useBudgetStore((s) => s.months);
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  return useMemo(() => {
    const skipped = new Set(skip ?? []);
    return months.flatMap((m) => tidySuggestions(m, skipped).map((item) => ({ ...item, monthId: m.id })));
  }, [months, skip]);
}

function cleanupText(item: Cleanup, money: (n: number) => string): { title: string; detail: string } {
  const month = getMonthLabel(item.monthId, appLocale());
  if (item.kind === 'combine') return { title: tr('Join {drop} into {keep}', { drop: item.drop, keep: item.keep }), detail: month };
  if (item.kind === 'line') return { title: tr('Remove the unused line {line}', { line: item.line }), detail: `${item.category} · ${month}` };
  return {
    title: tr('Remove a copy of {payment}', { payment: `${item.label ? `${item.label} ` : ''}${money(item.amount)}` }),
    detail: `${item.category} · ${new Date(`${item.date}T12:00:00`).toLocaleDateString(appLocale(), { month: 'short', day: 'numeric', year: 'numeric' })}`,
  };
}

/** Each guess with what it would do; nothing changes until it's applied, and "Keep" means it's never asked again. */
function CleanupCard({ items, p, money }: { items: Cleanup[]; p: Palette; money: (n: number) => string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 4);
  const change = (run: (months: MonthRecord[], skip: Set<string>) => MonthRecord[], message: string) => {
    const s = useBudgetStore.getState();
    const before = s.months;
    s.updateState({ months: run(before, new Set(s.settings.tidySkip ?? [])) });
    triggerHaptic('success');
    useToast.getState().show(message, 'success', { label: tr('Undo'), run: () => useBudgetStore.getState().updateState({ months: before }) });
  };
  const applyOne = (item: Cleanup) =>
    change((months, skip) => months.map((m) => (m.id === item.monthId ? { ...applyTidyItem(m, item.key, skip), updatedAt: Date.now() } : m)), tr('Done'));
  const applyAll = () =>
    change((months, skip) => months.map((m) => {
      const next = tidyMonth(m, skip, 'all').month;
      return next === m ? m : { ...next, updatedAt: Date.now() };
    }), trn(items.length, '{n} change made', '{n} changes made'));
  return (
    <Card p={p} icon="check-circle" title={tr('Review clean-up')}>
      <Text style={[t.caption, { color: p.textSecondary }]}>{tr('These look like the same thing twice. Nothing changes until you choose.')}</Text>
      {shown.map((item) => {
        const text = cleanupText(item, money);
        return (
          <View key={`${item.monthId}-${item.key}`} style={styles.cleanupRow}>
            <View style={{ flex: 1 }}>
              <Text style={[t.body, { color: p.text }]}>{text.title}</Text>
              <Text style={[t.caption, { color: p.textTertiary }]}>{text.detail}</Text>
            </View>
            <Pressable onPress={() => dismiss(item.key)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${tr('Keep')}: ${text.title}`}>
              <Text style={[t.caption, { color: p.textSecondary, fontWeight: '600' }]}>{tr('Keep')}</Text>
            </Pressable>
            <Pressable onPress={() => applyOne(item)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${tr('Apply')}: ${text.title}`}>
              <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Apply')}</Text>
            </Pressable>
          </View>
        );
      })}
      {items.length > 4 && (
        <Pressable onPress={() => setAll(!all)} hitSlop={8} accessibilityRole="button">
          <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{all ? tr('Show less') : tr('Show all {n}', { n: items.length })}</Text>
        </Pressable>
      )}
      {items.length > 1 && (
        <Pressable onPress={applyAll} style={({ pressed }) => [styles.planButton, { backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]} accessibilityRole="button">
          <Text style={[t.bodyStrong, { color: p.onAccent }]}>{tr('Apply all')}</Text>
        </Pressable>
      )}
    </Card>
  );
}

function Group({ title, p }: { title: string; p: Palette }) {
  return <Text style={[t.overline, styles.group, { color: p.textSecondary }]}>{title}</Text>;
}

/** Goals still in progress: how far each is, and what it needs a month to arrive on time. */
function GoalsCard({ p, money }: { p: Palette; money: (n: number) => string }) {
  const goals = useBudgetStore((s) => s.goals);
  const ongoing = goals.filter((g) => g.saved < g.target).sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'));
  if (!ongoing.length) return null;
  const reached = goals.length - ongoing.length;
  return (
    <Card p={p} icon="target" title={tr('Goals')} right={reached > 0 ? trn(reached, '{n} reached', '{n} reached') : undefined}>
      {ongoing.map((g) => {
        const perMonth = monthlyNeeded(g);
        const late = !!g.targetDate && perMonth === null;
        const share = g.target > 0 ? g.saved / g.target : 0;
        return (
          <View key={g.id} style={{ gap: 4, marginBottom: space.sm }}>
            <View style={styles.row}>
              <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>{g.name}</Text>
              <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{spent} of {planned}', { spent: money(g.saved), planned: money(g.target) })}</Text>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: p.fill, overflow: 'hidden' }}>
              <View style={{ width: `${Math.min(1, share) * 100}%`, height: '100%', backgroundColor: p.accent, borderRadius: 3 }} />
            </View>
            {g.targetDate && (
              <Text style={[t.caption, { color: late ? p.warning : p.textTertiary }]}>
                {late ? tr('Target date passed') : `${tr('By {date}', { date: getMonthLabel(g.targetDate.slice(0, 7), appLocale()) })} · ${tr('{amount} a month', { amount: money(perMonth!) })}`}
              </Text>
            )}
          </View>
        );
      })}
    </Card>
  );
}

function Card({ p, icon, title, right, children }: { p: Palette; icon: keyof typeof Feather.glyphMap; title: string; right?: string; children: React.ReactNode }) {
  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <View style={styles.cardHead}>
        <Feather name={icon} size={16} color={p.accent} />
        <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{title}</Text>
        {right ? <Text style={[t.caption, { color: p.textSecondary }]}>{right}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Row({ p, left, sub, right, tone }: { p: Palette; left: string; sub?: string; right: string; tone?: 'warning' | 'positive' }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={[t.body, { color: p.text }]} numberOfLines={1}>{left}</Text>
        {sub ? <Text style={[t.caption, { color: p.textTertiary }]} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Text style={[t.bodyStrong, { color: tone === 'warning' ? p.warning : tone === 'positive' ? p.positive : p.text }]}>{right}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { paddingHorizontal: space.xl, marginTop: space.lg, marginBottom: space.xs },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, paddingVertical: space.lg },
  hint: { marginHorizontal: space.lg, marginTop: space.xl },
  card: { marginHorizontal: space.lg, marginTop: space.lg, padding: space.lg, borderRadius: 18, borderWidth: 1, gap: space.sm },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm },
  notNow: { paddingHorizontal: space.sm, minHeight: 44, justifyContent: 'center' },
  cleanupRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg, minHeight: 44 },
  choice: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  choiceButton: { flex: 1, borderWidth: 1, borderRadius: 12, padding: space.sm, gap: 2 },
  planButton: { marginTop: space.sm, minHeight: 46, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
});

/**
 * What Plan's "Needs attention" holds, as short lines for Home: so it's seen without opening Insights. Same rules
 * as Plan (three months of history, dismissed suggestions stay away).
 */
export function useAttention(monthId: string): string[] {
  const months = useBudgetStore((s) => s.months);
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  const cleanup = useCleanup().length;
  const offers = useLineOffers().length;
  return useMemo(() => {
    if (months.filter((m) => m.transactions.length > 0).length < 3) return [];
    const lines: string[] = [];
    if (cleanup) lines.push(trn(cleanup, '{n} possible duplicate to review', '{n} possible duplicates to review'));
    if (offers) lines.push(trn(offers, "{n} category can use last month's line budgets", "{n} categories can use last month's line budgets"));
    // The month's plan is the user's (often a sheet imported as is): Home doesn't second-guess it. Plan suggestions
    // stay in Insights › Plan.
    const fold = foldSuggestion(months, monthId, skip);
    if (fold) lines.push(tr('{from} is hardly used', { from: fold.drop.name }));
    const unusual = unusualPayments(months, addMonths(monthId, -2)).length;
    if (unusual) lines.push(trn(unusual, '{n} unusual payment', '{n} unusual payments'));
    const changed = recurringPayments(months, monthId).filter((r) => r.change !== 0).length;
    if (changed) lines.push(trn(changed, '{n} bill changed price', '{n} bills changed price'));
    return lines;
  }, [months, monthId, skip, cleanup, offers]);
}
