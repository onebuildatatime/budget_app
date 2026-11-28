import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { daysBetween, daysLeftInPeriod, formatTripRange, monthPeriod, tripLength, tripPeriod } from '../logic/period';
import {
  currency,
  getCategorySummaries,
  getMonthLabel,
  getTotalPlanned,
  getTotalSpent,
  sortTransactions,
  type Transaction,
} from '../../budgetModel';
import { usePalette, type as t, space } from '../ui/theme';
import { Screen, Button } from '../ui/primitives';
import { MonthSwitcher } from '../ui/MonthSwitcher';
import { TransactionRow } from '../ui/TransactionRow';
import { BudgetPill } from '../ui/BudgetPill';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';
import { dailyPlan } from '../logic/daily';
import { TodayHome } from './TodayHome';
import { CategoryRows, HomeHero, type HeroData } from './HomeLayouts';
import { looks } from '../ui/looks';

export function HomeScreen({
  monthId,
  onMonthChange,
  onOpenBudgets,
  onOpenSwitcher,
  onCreateBudget,
  onEditBudget,
  onOpenCategory,
  onSeeAll,
  onEditTransaction,
  onOpenTrends,
  onImportCsv,
  onAddExpense,
}: {
  monthId: string;
  onMonthChange: (id: string) => void;
  onOpenBudgets: () => void;
  onOpenSwitcher: () => void;
  onCreateBudget: () => void;
  onEditBudget: () => void;
  onOpenCategory: (categoryId: string) => void;
  onSeeAll: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenTrends: () => void;
  onImportCsv: () => void;
  onAddExpense: () => void;
}) {
  const p = usePalette();
  const [showAllCategories, setShowAllCategories] = useState(false);
  const months = useBudgetStore((s) => s.months);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const month = months.find((m) => m.id === monthId);
  const book = useActiveBook();
  const trip = book?.kind === 'trip' ? book.trip : undefined;
  const look = useBudgetStore((s) => s.settings.look);

  const top = (
    <View style={styles.top}>
      <View style={styles.topHeading}>
        <Text style={[t.title, { color: p.text, flexShrink: 1 }]}>Budget Buddy</Text>
        <BudgetPill onPress={onOpenSwitcher} />
      </View>
      <View style={styles.period}>
        {trip ? (
          <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{formatTripRange(trip)}</Text>
        ) : (
          <MonthSwitcher monthId={monthId} onChange={onMonthChange} onOpenList={onOpenBudgets} />
        )}
      </View>
    </View>
  );

  if (!month || (month.categories.length === 0 && month.transactions.length === 0)) {
    return (
      <Screen>
        {top}
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: p.fill }]}>
            <Feather name="pie-chart" size={28} color={p.textSecondary} />
          </View>
          <Text style={[t.title, { color: p.text, textAlign: 'center' }]}>
            {month ? tr('No categories yet') : tr("{month} isn't set up yet", { month: getMonthLabel(monthId, appLocale()) })}
          </Text>
          <Text style={[t.body, { color: p.textSecondary, textAlign: 'center', marginTop: space.sm }]}>
            {month
              ? tr('Add categories to start tracking this month.')
              : tr('Copy a previous month, start from the 50/30/20 rule, or build one from scratch.')}
          </Text>
          <View style={{ alignSelf: 'stretch', marginTop: space.xl, gap: space.sm }}>
            {month ? (
              <Button label={tr('Set up categories')} onPress={onEditBudget} />
            ) : (
              <Button label={tr('Set up {month}', { month: getMonthLabel(monthId, appLocale()) })} onPress={onCreateBudget} />
            )}
            <Button label={tr('Import from file')} variant="secondary" onPress={onImportCsv} />
          </View>
        </View>
      </Screen>
    );
  }

  // Forest & Lime shows the Today layout while today is inside the budget's dates.
  const period = trip ? tripPeriod(trip) : monthPeriod(monthId);
  const layout = (looks[look] ?? looks.circle).home;
  if (layout.hero === 'today' && month.categories.length > 0 && dailyPlan(month, period)) {
    return (
      <TodayHome
        month={month}
        period={period}
        currencyCode={currencyCode}
        pill={<BudgetPill onPress={onOpenSwitcher} />}
        switcher={trip ? undefined : <MonthSwitcher monthId={monthId} onChange={onMonthChange} onOpenList={onOpenBudgets} />}
        tripName={trip ? book?.name : undefined}
        onOpenCategory={onOpenCategory}
        onEditBudget={onEditBudget}
        onSeeAll={onSeeAll}
        onEditTransaction={onEditTransaction}
      />
    );
  }

  const summaries = getCategorySummaries(month);
  const planned = getTotalPlanned(month);
  const spent = getTotalSpent(month);
  const left = planned - spent;
  const ratio = planned > 0 ? spent / planned : 0;
  const categoryNames = new Map(month.categories.map((c) => [c.id, c.name]));
  const recent = sortTransactions(month.transactions, 'recent').slice(0, 5);
  const uncategorised = month.transactions
    .filter((x) => x.kind !== 'income' && !categoryNames.has(x.categoryId))
    .reduce((sum, x) => sum + x.amount, 0);

  const daysLeft = daysLeftInPeriod(period);
  const tripNote = (() => {
    if (!trip || daysLeft !== null) return null;
    const today = new Date();
    const { start } = tripPeriod(trip);
    if (today < start) {
      const until = daysBetween(today, start);
      return trn(until, 'Starts in {n} day · about {amount} a day', 'Starts in {n} days · about {amount} a day', {
        amount: currency(left / tripLength(trip), currencyCode),
      });
    }
    return tr('This trip has ended');
  })();

  const totalDays = daysBetween(period.start, period.end) + 1;
  const income = trip ? undefined : parseFloat(month.monthlyLimit) || 0;
  const hero: HeroData = {
    label: planned <= 0 ? tr('Spent') : left < 0 ? tr('Over budget') : trip ? tr('Left for this trip') : tr('Left to spend'),
    amount: planned <= 0 ? spent : Math.abs(left),
    negative: planned > 0 && left < 0,
    spent,
    planned,
    ratio,
    income,
    unassigned: income === undefined ? undefined : income - planned,
    daysLeft,
    progress: daysLeft === null ? null : (totalDays - daysLeft + 1) / totalDays,
    notes: [
      ...(trip && book?.conversion && planned > 0 ? [`≈ ${currency(Math.abs(left) * book.conversion.rate, book.conversion.currencyCode)}`] : []),
      ...(planned > 0 && layout.hero === 'ring' ? [tr('Based on assigned categories')] : []),
      ...(planned > 0 && tripNote ? [tripNote] : []),
      ...(daysLeft !== null && left > 0 && layout.hero !== 'pace' ? [tr('About {amount} a day', { amount: currency(left / daysLeft, currencyCode) })] : []),
    ],
    currencyCode,
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }} showsVerticalScrollIndicator={false}>
        {top}

        <HomeHero layout={layout.hero === 'today' ? 'ring' : layout.hero} data={hero} />
        <Pressable onPress={onAddExpense} accessibilityRole="button" style={({ pressed }) => [styles.addExpense, { backgroundColor: p.accent, opacity: pressed ? 0.8 : 1 }]}>
          <Feather name="plus" size={20} color={p.onAccent} />
          <Text style={[t.bodyStrong, { color: p.onAccent }]}>{tr('Add expense')}</Text>
        </Pressable>

        <HomeSection title={tr('Categories')} right={<View style={{ flexDirection: 'row', gap: space.lg }}>{summaries.length > 4 && <Link label={showAllCategories ? tr('Show less') : tr('See all')} onPress={() => setShowAllCategories(!showAllCategories)} />}<Link label={tr('Edit')} onPress={onEditBudget} /></View>} />
        {summaries.length > 0 && (
          <CategoryRows
            summaries={showAllCategories ? summaries : summaries.slice(0, 4)}
            layout={layout}
            progress={hero.progress}
            currencyCode={currencyCode}
            onOpen={onOpenCategory}
          />
        )}
        {uncategorised > 0 && (
          <View style={styles.category}>
            <View style={styles.categoryLine}>
              <Text style={[t.body, { color: p.textSecondary, flex: 1 }]}>{tr('Uncategorised')}</Text>
              <Text style={[t.amount, { color: p.textSecondary }]}>{currency(uncategorised, currencyCode)}</Text>
            </View>
          </View>
        )}
        <HomeSection title={tr('Recent')} right={recent.length > 0 ? <Link label={tr('See all')} onPress={onSeeAll} /> : undefined} />
        {recent.length === 0 ? (
          <Text style={[t.body, { color: p.textSecondary, paddingHorizontal: space.xl }]}>
            {tr('Nothing yet. Tap + to log your first expense.')}
          </Text>
        ) : (
          <View style={[styles.activityGroup, { backgroundColor: p.elevated, borderColor: p.hairline }]}>{recent.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              categoryName={categoryNames.get(tx.categoryId) ?? tr('Uncategorised')}
              currencyCode={currencyCode}
              onPress={() => onEditTransaction(tx)}
            />
          ))}</View>
        )}
        <View style={styles.secondaryActions}>
          <Link label={tr('Trends')} onPress={onOpenTrends} />
          <Link label={tr('Import from file')} onPress={onImportCsv} />
        </View>
      </ScrollView>
    </Screen>
  );
}

function HomeSection({ title, right }: { title: string; right?: React.ReactNode }) {
  const p = usePalette();
  return <View style={styles.section}><Text style={[t.title, { color: p.text, fontSize: 20 }]}>{title}</Text>{right}</View>;
}

function Link({ label, onPress }: { label: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} hitSlop={10}>
      <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
  },
  topHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
  period: { alignSelf: 'flex-start', marginLeft: -space.sm, marginTop: space.sm },
  addExpense: { marginHorizontal: space.xl, marginTop: space.md, height: 54, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.md },
  activityGroup: { marginHorizontal: space.xl, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  category: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    gap: space.sm,
  },
  categoryLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  secondaryActions: { paddingHorizontal: space.xl, marginTop: space.xl, flexDirection: 'row', gap: space.xl },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xxl,
    paddingBottom: space.xxl,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.lg,
  },
});
