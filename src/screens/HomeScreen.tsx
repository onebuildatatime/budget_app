import React from 'react';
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
import { usePalette, type as t, space, toneColor } from '../ui/theme';
import { Screen, SectionLabel, ProgressBar, Button } from '../ui/primitives';
import { MonthSwitcher } from '../ui/MonthSwitcher';
import { TransactionRow } from '../ui/TransactionRow';
import { BudgetPill } from '../ui/BudgetPill';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';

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
}) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const month = months.find((m) => m.id === monthId);
  const book = useActiveBook();
  const trip = book?.kind === 'trip' ? book.trip : undefined;

  const top = (
    <View style={styles.top}>
      {trip ? (
        <Text style={[t.bodyStrong, { color: p.text, paddingLeft: space.sm }]}>{formatTripRange(trip)}</Text>
      ) : (
        <MonthSwitcher monthId={monthId} onChange={onMonthChange} onOpenList={onOpenBudgets} />
      )}
      <BudgetPill onPress={onOpenSwitcher} />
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

  const daysLeft = daysLeftInPeriod(trip ? tripPeriod(trip) : monthPeriod(monthId));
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

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }} showsVerticalScrollIndicator={false}>
        {top}

        <View style={styles.hero}>
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {planned <= 0 ? tr('Spent') : left < 0 ? tr('Over budget') : trip ? tr('Left for this trip') : tr('Left to spend')}
          </Text>
          <Text style={[t.display, { color: planned <= 0 || left >= 0 ? p.text : p.negative, marginVertical: space.xs }]}>
            {currency(planned <= 0 ? spent : Math.abs(left), currencyCode)}
          </Text>
          {trip && book?.conversion && planned > 0 && (
            <Text style={[t.body, { color: p.textSecondary }]}>
              ≈ {currency(Math.abs(left) * book.conversion.rate, book.conversion.currencyCode)}
            </Text>
          )}
          {planned > 0 && <View style={{ marginTop: space.md }}>
            <ProgressBar ratio={ratio} color={toneColor(p, ratio)} height={6} />
          </View>}
          <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>
            {planned <= 0 ? tr('No budget set yet') : tr('{spent} of {planned}', { spent: currency(spent, currencyCode), planned: currency(planned, currencyCode) })}
            {planned > 0 && daysLeft !== null ? ` · ${trn(daysLeft, '{n} day left', '{n} days left')}` : ''}
          </Text>
          {planned > 0 && tripNote && <Text style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{tripNote}</Text>}
          {daysLeft !== null && left > 0 && (
            <Text style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>
              {tr('About {amount} a day', { amount: currency(left / daysLeft, currencyCode) })}
            </Text>
          )}
          <Pressable onPress={onOpenTrends} hitSlop={8} style={styles.trendsLink}>
            <Feather name="bar-chart-2" size={16} color={p.accent} />
            <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Trends')}</Text>
          </Pressable>
          <Pressable onPress={onImportCsv} hitSlop={8} style={styles.trendsLink} accessibilityRole="button">
            <Feather name="download" size={16} color={p.accent} />
            <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Import from file')}</Text>
          </Pressable>
        </View>

        <SectionLabel right={<Link label={tr('Edit')} onPress={onEditBudget} />}>{tr('Categories')}</SectionLabel>
        {summaries.map((s) => (
          <Pressable
            key={s.category.id}
            onPress={() => onOpenCategory(s.category.id)}
            style={({ pressed }) => [styles.category, pressed && { backgroundColor: p.fill }]}
          >
            <View style={styles.categoryLine}>
              <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>
                {s.category.name}
              </Text>
              <Text style={[t.amount, { color: s.ratio > 1 ? p.negative : p.text }]}>
                {currency(s.spent, currencyCode)}
                <Text style={{ color: p.textTertiary }}> / {currency(s.category.planned, currencyCode)}</Text>
              </Text>
              <Feather name="chevron-right" size={16} color={p.textTertiary} />
            </View>
            <ProgressBar ratio={s.ratio} color={toneColor(p, s.ratio)} />
          </Pressable>
        ))}
        {uncategorised > 0 && (
          <View style={styles.category}>
            <View style={styles.categoryLine}>
              <Text style={[t.body, { color: p.textSecondary, flex: 1 }]}>{tr('Uncategorised')}</Text>
              <Text style={[t.amount, { color: p.textSecondary }]}>{currency(uncategorised, currencyCode)}</Text>
            </View>
          </View>
        )}

        <SectionLabel right={recent.length > 0 ? <Link label={tr('See all')} onPress={onSeeAll} /> : undefined}>
          {tr('Recent')}
        </SectionLabel>
        {recent.length === 0 ? (
          <Text style={[t.body, { color: p.textSecondary, paddingHorizontal: space.xl }]}>
            {tr('Nothing yet. Tap + to log your first expense.')}
          </Text>
        ) : (
          recent.map((tx) => (
            <TransactionRow
              key={tx.id}
              transaction={tx}
              categoryName={categoryNames.get(tx.categoryId) ?? tr('Uncategorised')}
              currencyCode={currencyCode}
              onPress={() => onEditTransaction(tx)}
            />
          ))
        )}
      </ScrollView>
    </Screen>
  );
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: space.lg,
    paddingRight: space.xl,
    paddingTop: space.md,
  },
  hero: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.sm,
  },
  category: {
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    gap: space.sm,
  },
  categoryLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  trendsLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: space.md },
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
