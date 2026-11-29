import React, { useState } from 'react';
import { View, Text, SectionList, ScrollView, StyleSheet } from 'react-native';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { formatTripRange } from '../logic/period';
import { currency, sortTransactions, type Transaction } from '../../budgetModel';
import { usePalette, type as t, space } from '../ui/theme';
import { Screen, LargeTitle, Segmented, Divider, Chip } from '../ui/primitives';
import { MonthSwitcher } from '../ui/MonthSwitcher';
import { TransactionRow } from '../ui/TransactionRow';
import { SwipeToDelete } from '../ui/SwipeToDelete';
import { deleteWithUndo } from '../ui/deleteWithUndo';
import { withoutTransaction } from '../logic/goals';
import { BudgetPill } from '../ui/BudgetPill';
import { appLocale } from '../logic/locale';
import { tr } from '../i18n';

type Sort = 'recent' | 'highest';

export function SpendScreen({
  monthId,
  onMonthChange,
  onOpenBudgets,
  onOpenSwitcher,
  onEditTransaction,
}: {
  monthId: string;
  onMonthChange: (id: string) => void;
  onOpenBudgets: () => void;
  onOpenSwitcher: () => void;
  onEditTransaction: (tx: Transaction) => void;
}) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const [sort, setSort] = useState<Sort>('recent');
  const [filter, setFilter] = useState<string | null>(null);
  const month = months.find((m) => m.id === monthId);
  const book = useActiveBook();
  const trip = book?.kind === 'trip' ? book.trip : undefined;

  const categoryNames = new Map(month?.categories.map((c) => [c.id, c.name]) ?? []);
  const all = month ? sortTransactions(month.transactions, sort) : [];
  const transactions = filter
    ? all.filter((x) => (filter === 'income' ? x.kind === 'income' : x.kind !== 'income' && x.categoryId === filter))
    : all;
  const total = transactions.filter((x) => x.kind !== 'income').reduce((sum, x) => sum + x.amount, 0);

  const sections =
    sort === 'recent'
      ? groupByDay(transactions)
      : transactions.length
        ? [{ title: '', data: transactions }]
        : [];

  const changeMonth = (id: string) => {
    setFilter(null);
    onMonthChange(id);
  };

  return (
    <Screen>
      <LargeTitle right={<BudgetPill onPress={onOpenSwitcher} />}>{tr('Spending')}</LargeTitle>
      <View style={styles.controls}>
        <View style={styles.row}>
          {trip ? (
            <Text style={[t.bodyStrong, { color: p.text, paddingLeft: space.sm }]}>{formatTripRange(trip)}</Text>
          ) : (
            <MonthSwitcher monthId={monthId} onChange={changeMonth} onOpenList={onOpenBudgets} />
          )}
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{amount} spent', { amount: currency(total, currencyCode) })}</Text>
        </View>
        <Segmented
          value={sort}
          onChange={setSort}
          options={[
            { value: 'recent', label: tr('Recent') },
            { value: 'highest', label: tr('Highest') },
          ]}
        />
      </View>
      {month && month.transactions.length > 0 && (
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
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
        </View>
      )}

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: space.xxl, flexGrow: 1 }}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <Text style={[t.overline, styles.sectionHeader, { color: p.textSecondary }]}>{section.title}</Text>
          ) : null
        }
        ItemSeparatorComponent={() => <Divider inset={space.xl + 36 + space.md} />}
        renderItem={({ item }) => (
          <SwipeToDelete
            onDelete={() =>
              deleteWithUndo(item.note?.trim() || tr('Transaction'), (s) => withoutTransaction(s.months, s.goals, monthId, item))
            }
          >
            <TransactionRow
              transaction={item}
              categoryName={categoryNames.get(item.categoryId) ?? tr('Uncategorised')}
              currencyCode={currencyCode}
              showDate={sort === 'highest'}
              onPress={() => onEditTransaction(item)}
            />
          </SwipeToDelete>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={[t.bodyStrong, { color: p.text }]}>{tr('No transactions')}</Text>
            <Text style={[t.caption, { color: p.textSecondary, marginTop: space.xs, textAlign: 'center' }]}>
              {month ? tr('Tap + to add one. Tap a transaction to edit or delete it.') : tr("This month isn't set up yet.")}
            </Text>
          </View>
        }
      />
    </Screen>
  );
}

function groupByDay(transactions: Transaction[]) {
  const groups = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const label = new Date(tx.happenedAt).toLocaleDateString(appLocale(), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    groups.set(label, [...(groups.get(label) ?? []), tx]);
  }
  return Array.from(groups, ([title, data]) => ({ title, data }));
}

const styles = StyleSheet.create({
  controls: {
    paddingHorizontal: space.xl,
    gap: space.md,
    paddingBottom: space.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginLeft: -space.sm,
  },
  filters: {
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
  },
  sectionHeader: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.xs,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xxl,
  },
});
