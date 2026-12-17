import React, { useCallback, useMemo, useState } from 'react';
import { monthStory } from '../../logic/story';
import { MonthSignature } from '../LookCharts';
import { TripInsightsCard, TripsCard, useTripHomeTotal } from '../../ui/TripCards';
import { View, Text, ScrollView, Pressable, TextInput } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useActiveBook, useBudgetStore } from '../../store/useBudgetStore';
import { addMonths, currency, getMonthLabel, getTotalPlanned, getTotalSpent, sortTransactions, type Transaction } from '../../../budgetModel';
import { formatTripRange, monthPeriod, tripPeriod } from '../../logic/period';
import { categoryChanges, categoryShares, dailyTotals } from '../../logic/trends';
import { withoutTransaction } from '../../logic/goals';
import { appLocale } from '../../logic/locale';
import { type as t, space, type Palette } from '../../ui/theme';
import { Divider, Chip, SectionLabel, ProgressBar } from '../../ui/primitives';
import { MonthSwitcher } from '../../ui/MonthSwitcher';
import { TransactionRow } from '../../ui/TransactionRow';
import { SwipeToDelete } from '../../ui/SwipeToDelete';
import { deleteWithUndo } from '../../ui/deleteWithUndo';
import { tr, trn } from '../../i18n';
import { hitTotals, paymentText, searchPayments } from '../../logic/search';
import { styles } from './styles';
import { Story, monthLine } from './shared';

export function MonthView({
  monthId,
  trip,
  p,
  onMonthChange,
  onOpenBudgets,
  onOpenCategory,
  onEditTransaction,
}: {
  monthId: string;
  trip?: { start: string; end: string };
  p: Palette;
  onMonthChange: (id: string) => void;
  onOpenBudgets: () => void;
  onOpenCategory: (categoryId: string) => void;
  onEditTransaction: (tx: Transaction) => void;
}) {
  const months = useBudgetStore((s) => s.months);
  const homeTotal = useTripHomeTotal();
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<'recent' | 'highest'>('recent');
  const month = months.find((m) => m.id === monthId);
  const activeBook = useActiveBook();
  const previous = trip ? undefined : months.find((m) => m.id === addMonths(monthId, -1));
  const money = useCallback((n: number) => currency(n, currencyCode), [currencyCode]);
  // The month's figures, worked out once per change of data rather than on every keystroke in search.
  const figures = useMemo(() => {
    if (!month) return null;
    const days = dailyTotals(month, trip ? tripPeriod(trip) : monthPeriod(monthId));
    return {
      spent: getTotalSpent(month),
      planned: getTotalPlanned(month),
      before: previous ? getTotalSpent(previous) : null,
      change: previous ? categoryChanges(month, previous)[0] : undefined,
      shares: categoryShares(month),
      days,
      dayMax: Math.max(1, ...days.map((d) => d.spent)),
      story: trip ? null : monthStory(month, previous),
    };
  }, [month, previous, trip, monthId]);

  if (!month || !figures) {
    return (
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
        {!trip && <View style={styles.switcher}><MonthSwitcher monthId={monthId} onChange={onMonthChange} onOpenList={onOpenBudgets} /></View>}
        <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{tr("This month isn't set up yet.")}</Text>
      </ScrollView>
    );
  }

  const { spent, planned, before, change, shares, days, dayMax, story } = figures;
  const categoryIds = new Map(month.categories.map((c) => [c.name, c.id]));
  const categoryNames = new Map(month.categories.map((c) => [c.id, c.name]));

  const query = search.trim().toLowerCase();
  const words = query.split(/\s+/).filter(Boolean);
  const transactions = sortTransactions(month.transactions, sort).filter((x) => {
    if (filter === 'income' ? x.kind !== 'income' : filter && (x.kind === 'income' || x.categoryId !== filter)) return false;
    if (!words.length) return true;
    const text = paymentText(x, x.kind === 'income' ? tr('Income').toLowerCase() : categoryNames.get(x.categoryId));
    return words.every((w) => text.includes(w));
  });
  // The same search in every other month, so one past payment can be found without paging through months.
  const elsewhere = query && !trip ? searchPayments(months, query, monthId, tr('Income').toLowerCase()) : [];
  const elsewhereTotals = hitTotals(elsewhere);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <View style={styles.switcher}>
        {trip ? (
          <Text style={[t.bodyStrong, { color: p.text, paddingLeft: space.sm }]}>{formatTripRange(trip)}</Text>
        ) : (
          <MonthSwitcher
            monthId={monthId}
            onChange={(id) => {
              setFilter(null);
              onMonthChange(id);
            }}
            onOpenList={onOpenBudgets}
          />
        )}
      </View>

      {story && <Story text={monthLine(story, money, previous)} p={p} />}

      <View style={[styles.card, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
        <Text style={[t.caption, { color: p.onHeroMuted }]}>{tr('Spent')}</Text>
        <Text style={[t.number, styles.big, { color: p.heroAmount }]} numberOfLines={1} adjustsFontSizeToFit>
          {money(spent)}
        </Text>
        {planned > 0 && (
          <Text style={[t.caption, { color: p.onHeroMuted }]}>{tr('of {amount} planned', { amount: money(planned) })}</Text>
        )}
        {/* Against the whole of last month only once this one is over: early on, unpaid bills look like savings. */}
        {before !== null && previous && story?.daysLeft == null && (
          <View style={styles.insightLine}>
            <Feather name={spent <= before ? 'trending-down' : 'trending-up'} size={15} color={spent <= before ? p.heroPositive : p.heroNegative} />
            <Text style={[t.caption, { color: p.onHero, flex: 1 }]}>
              {spent <= before
                ? tr('{amount} less than {month}', { amount: money(before - spent), month: getMonthLabel(previous.id, appLocale()) })
                : tr('{amount} more than {month}', { amount: money(spent - before), month: getMonthLabel(previous.id, appLocale()) })}
            </Text>
          </View>
        )}
        {change && story?.daysLeft == null && (
          <View style={styles.insightLine}>
            <Feather name="zap" size={15} color={p.onHeroMuted} />
            <Text style={[t.caption, { color: p.onHero, flex: 1 }]}>
              {change.change > 0
                ? tr('Biggest change: {name} up {amount}', { name: change.name, amount: money(change.change) })
                : tr('Biggest change: {name} down {amount}', { name: change.name, amount: money(-change.change) })}
            </Text>
          </View>
        )}
      </View>

      {!trip && <MonthSignature month={month} months={months} p={p} money={money} />}
      {trip && <TripInsightsCard months={months} dates={trip} p={p} homeTotal={homeTotal} />}
      {trip ? <TripsCard current={activeBook?.id} p={p} /> : <TripsCard month={monthId} p={p} />}

      {shares.length > 0 && (
        <>
          <SectionLabel>{tr('Where the money went')}</SectionLabel>
          <Text style={[t.caption, styles.sectionNote, { color: p.textTertiary }]}>{tr('Percent of everything spent this month')}</Text>
          {shares.slice(0, 8).map((s) => {
            const id = categoryIds.get(s.name);
            return (
              <Pressable key={s.name} onPress={id ? () => onOpenCategory(id) : undefined} style={({ pressed }) => [styles.shareRow, pressed && { opacity: 0.6 }]}>
                <View style={styles.line}>
                  <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>
                    {s.name}
                  </Text>
                  <Text style={[t.amount, { color: p.text }]}>{money(s.spent)}</Text>
                  <Text style={[t.caption, { color: p.textSecondary, width: 40, textAlign: 'right' }]}>{Math.round(s.share * 100)}%</Text>
                </View>
                <ProgressBar ratio={s.share} color={p.accent} />
              </Pressable>
            );
          })}

          <SectionLabel>{tr('Spending by day')}</SectionLabel>
          {(() => {
            const top = days.reduce((a, b) => (b.spent > a.spent ? b : a), days[0]);
            if (!top || top.spent <= 0) return null;
            const quiet = days.filter((d) => d.spent <= 0 && d.date.getTime() <= Date.now()).length;
            const when = top.date.toLocaleDateString(appLocale(), { weekday: 'long', day: 'numeric', month: 'long' });
            return (
              <Text style={[t.body, styles.sectionNote, { color: p.text }]}>
                {[tr('The biggest day was {date}: {amount}.', { date: when, amount: money(top.spent) }), quiet ? trn(quiet, '{n} day without spending.', '{n} days without spending.') : ''].filter(Boolean).join(' ')}
              </Text>
            );
          })()}
          <View style={[styles.dayChart, { height: 64 }]} accessible={false} importantForAccessibility="no-hide-descendants">
            {days.map((d, i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: Math.max(2, (d.spent / dayMax) * 64),
                  borderRadius: 2,
                  backgroundColor: d.spent > 0 ? p.accent : p.fill,
                }}
              />
            ))}
          </View>
        </>
      )}

      <SectionLabel>{tr('Transactions')}</SectionLabel>
      <View style={[styles.search, { backgroundColor: p.fill }]}>
        <Feather name="search" size={16} color={p.textTertiary} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={tr('Search')}
          placeholderTextColor={p.textTertiary}
          autoCorrect={false}
          clearButtonMode="while-editing"
          style={[t.body, { color: p.text, flex: 1, paddingVertical: 10 }]}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        <Chip label={sort === 'recent' ? tr('Recent') : tr('Highest')} selected onPress={() => setSort(sort === 'recent' ? 'highest' : 'recent')} />
        <Chip label={tr('All')} selected={filter === null} onPress={() => setFilter(null)} />
        {month.categories
          .filter((c) => month.transactions.some((x) => x.categoryId === c.id))
          .map((c) => (
            <Chip key={c.id} label={c.name} selected={filter === c.id} onPress={() => setFilter(c.id)} />
          ))}
        {month.transactions.some((x) => x.kind === 'income') && (
          <Chip label={tr('Income')} selected={filter === 'income'} onPress={() => setFilter('income')} />
        )}
      </ScrollView>
      {transactions.length === 0 ? (
        <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{query ? (elsewhere.length ? tr('Nothing matches this month.') : tr('Nothing matches.')) : tr('No transactions')}</Text>
      ) : (
        transactions.map((tx, i) => (
          <View key={tx.id}>
            <SwipeToDelete onDelete={() => deleteWithUndo(tx.note?.trim() || tr('Transaction'), (s) => withoutTransaction(s.months, s.goals, monthId, tx))}>
              <TransactionRow
                transaction={tx}
                categoryName={categoryNames.get(tx.categoryId) ?? tr('Uncategorised')}
                currencyCode={currencyCode}
                onPress={() => onEditTransaction(tx)}
              />
            </SwipeToDelete>
            {i < transactions.length - 1 && <Divider inset={space.xl + 36 + space.md} />}
          </View>
        ))
      )}
      {elsewhere.length > 0 && (
        <>
          <SectionLabel>{tr('Other months')}</SectionLabel>
          <Text style={[t.caption, styles.hint, { color: p.textSecondary }]}>
            {[trn(elsewhere.length, '{n} payment', '{n} payments'), elsewhereTotals.spent ? tr('{amount} spent', { amount: money(elsewhereTotals.spent) }) : '', elsewhereTotals.income ? tr('{amount} received', { amount: money(elsewhereTotals.income) }) : ''].filter(Boolean).join(' · ')}
          </Text>
          {elsewhere.slice(0, 50).map((hit, i) => (
            <View key={hit.tx.id}>
              <TransactionRow
                transaction={hit.tx}
                categoryName={hit.categoryName || tr('Uncategorised')}
                currencyCode={currencyCode}
                withYear
                onPress={() => {
                  // Opened in its own month, so a change is saved there.
                  onMonthChange(hit.monthId);
                  onEditTransaction(hit.tx);
                }}
              />
              {i < Math.min(elsewhere.length, 50) - 1 && <Divider inset={space.xl + 36 + space.md} />}
            </View>
          ))}
          {elsewhere.length > 50 && <Text style={[t.caption, styles.hint, { color: p.textTertiary }]}>{tr('Showing the newest 50. Add a word to narrow it down.')}</Text>}
        </>
      )}
    </ScrollView>
  );
}

