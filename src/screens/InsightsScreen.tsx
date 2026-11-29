import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { addMonths, currency, getMonthId, type MonthRecord, getMonthLabel, getTotalPlanned, getTotalSpent, sortTransactions, type Transaction } from '../../budgetModel';
import { formatTripRange, monthPeriod, tripPeriod } from '../logic/period';
import { categoryChanges, categoryShares, dailyTotals } from '../logic/trends';
import { categoryYears, monthRange, monthsByCategory, yearFlow, yearSpendGroups, aliasKey, patternsFor, planAhead, rangeMonths, yearMonths, yearPatterns, type YearMonth, type YearPatterns } from '../logic/yearInsights';
import { monthlyNeeded, withoutTransaction } from '../logic/goals';
import { appLocale } from '../logic/locale';
import { triggerHaptic } from '../utils/haptics';
import { usePalette, type as t, space, type Palette } from '../ui/theme';
import { Screen, LargeTitle, Segmented, Divider, Chip, SectionLabel, ProgressBar } from '../ui/primitives';
import { MonthSwitcher } from '../ui/MonthSwitcher';
import { TransactionRow } from '../ui/TransactionRow';
import { SwipeToDelete } from '../ui/SwipeToDelete';
import { deleteWithUndo } from '../ui/deleteWithUndo';
import { BudgetPill } from '../ui/BudgetPill';
import { useToast } from '../ui/Toast';
import { Sheet } from '../ui/Sheet';
import type { CategoryYear, YearFlow } from '../logic/yearInsights';
import { treemap } from '../logic/treemap';
import { tr, trn } from '../i18n';

type View_ = 'overview' | 'month' | 'year';
const CHART = 120;
/** Colours for categories in the year charts, the same category keeping its colour in each; the last is "other". */
const SERIES = ['#4E79A7', '#E15759', '#59A14F', '#F28E2B', '#B07AA1', '#76B7B2', '#EDC948', '#FF9DA7', '#9C755F'];
const OTHER = '#9AA0A6';

/**
 * Insights: how a month went (compared with the one before, by category and by day) with all its transactions,
 * and how the year is going: spent against planned, savings and goals, and patterns worth knowing.
 */
export function InsightsScreen({
  monthId,
  onMonthChange,
  onOpenBudgets,
  onOpenSwitcher,
  onOpenCategory,
  onEditTransaction,
}: {
  monthId: string;
  onMonthChange: (id: string) => void;
  onOpenBudgets: () => void;
  onOpenSwitcher: () => void;
  onOpenCategory: (categoryId: string) => void;
  onEditTransaction: (tx: Transaction) => void;
}) {
  const p = usePalette();
  const book = useActiveBook();
  const trip = book?.kind === 'trip' ? book.trip : undefined;
  const [view, setView] = useState<View_>('overview');
  const [year, setYear] = useState(() => Number(monthId.slice(0, 4)));
  const current = trip ? 'month' : view;

  return (
    <Screen>
      <LargeTitle right={<BudgetPill onPress={onOpenSwitcher} />}>{tr('Insights')}</LargeTitle>
      {!trip && (
        <View style={styles.controls}>
          <Segmented
            value={view}
            onChange={(v) => {
              if (v === 'year') setYear(Number(monthId.slice(0, 4)));
              setView(v);
            }}
            options={[
              { value: 'overview', label: tr('Overview') },
              { value: 'month', label: tr('Month') },
              { value: 'year', label: tr('Year') },
            ]}
          />
        </View>
      )}
      {current === 'overview' ? (
        <OverviewView
          monthId={monthId}
          p={p}
          onOpenMonth={(id) => {
            onMonthChange(id);
            setView('month');
          }}
        />
      ) : current === 'year' ? (
        <YearView
          year={year}
          monthId={monthId}
          onYear={setYear}
          p={p}
          onOpenMonth={(id) => {
            onMonthChange(id);
            setView('month');
          }}
        />
      ) : (
        <MonthView
          monthId={monthId}
          trip={trip}
          p={p}
          onMonthChange={onMonthChange}
          onOpenBudgets={onOpenBudgets}
          onOpenCategory={onOpenCategory}
          onEditTransaction={onEditTransaction}
        />
      )}
    </Screen>
  );
}

function MonthView({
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
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<'recent' | 'highest'>('recent');
  const month = months.find((m) => m.id === monthId);
  const previous = trip ? undefined : months.find((m) => m.id === addMonths(monthId, -1));
  const money = (n: number) => currency(n, currencyCode);

  if (!month) {
    return (
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
        {!trip && <View style={styles.switcher}><MonthSwitcher monthId={monthId} onChange={onMonthChange} onOpenList={onOpenBudgets} /></View>}
        <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{tr("This month isn't set up yet.")}</Text>
      </ScrollView>
    );
  }

  const spent = getTotalSpent(month);
  const planned = getTotalPlanned(month);
  const before = previous ? getTotalSpent(previous) : null;
  const change = previous ? categoryChanges(month, previous)[0] : undefined;
  const shares = categoryShares(month);
  const days = dailyTotals(month, trip ? tripPeriod(trip) : monthPeriod(monthId));
  const dayMax = Math.max(1, ...days.map((d) => d.spent));
  const categoryIds = new Map(month.categories.map((c) => [c.name, c.id]));
  const categoryNames = new Map(month.categories.map((c) => [c.id, c.name]));

  const query = search.trim().toLowerCase();
  const transactions = sortTransactions(month.transactions, sort).filter((x) => {
    if (filter === 'income' ? x.kind !== 'income' : filter && (x.kind === 'income' || x.categoryId !== filter)) return false;
    if (!query) return true;
    const text = [x.note, x.subcategory, categoryNames.get(x.categoryId), String(x.amount)].join(' ').toLowerCase();
    return text.includes(query);
  });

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

      <View style={[styles.card, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
        <Text style={[t.caption, { color: p.onHeroMuted }]}>{tr('Spent')}</Text>
        <Text style={[t.number, styles.big, { color: p.heroAmount }]} numberOfLines={1} adjustsFontSizeToFit>
          {money(spent)}
        </Text>
        {planned > 0 && (
          <Text style={[t.caption, { color: p.onHeroMuted }]}>{tr('of {amount} planned', { amount: money(planned) })}</Text>
        )}
        {before !== null && previous && (
          <View style={styles.insightLine}>
            <Feather name={spent <= before ? 'trending-down' : 'trending-up'} size={15} color={spent <= before ? p.heroPositive : p.heroNegative} />
            <Text style={[t.caption, { color: p.onHero, flex: 1 }]}>
              {spent <= before
                ? tr('{amount} less than {month}', { amount: money(before - spent), month: getMonthLabel(previous.id, appLocale()) })
                : tr('{amount} more than {month}', { amount: money(spent - before), month: getMonthLabel(previous.id, appLocale()) })}
            </Text>
          </View>
        )}
        {change && (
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

      {shares.length > 0 && (
        <>
          <SectionLabel>{tr('Where the money went')}</SectionLabel>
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
          <View style={[styles.dayChart, { height: 64 }]}>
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
        <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{query ? tr('Nothing matches.') : tr('No transactions')}</Text>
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
    </ScrollView>
  );
}

function YearView({ year, monthId, onYear, onOpenMonth, p }: { year: number; monthId: string; onYear: (y: number) => void; onOpenMonth: (id: string) => void; p: Palette }) {
  const allMonths = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const months = useMemo(() => yearMonths(allMonths, year), [allMonths, year]);
  const patterns = useMemo(() => yearPatterns(allMonths, year), [allMonths, year]);
  const money = (n: number) => currency(n, currencyCode);
  const short = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'narrow' });
  const max = Math.max(1, ...months.map((m) => Math.max(m.planned, m.spent)));
  const savedMax = Math.max(1, ...months.map((m) => m.saved));
  const totals = months.reduce((acc, m) => ({ spent: acc.spent + m.spent, saved: acc.saved + m.saved, goals: acc.goals + m.toGoals }), { spent: 0, saved: 0, goals: 0 });
  const years = [...new Set(allMonths.map((m) => Number(m.id.slice(0, 4))))];
  const today = getMonthId(new Date());
  const categories = useMemo(() => categoryYears(allMonths, year, today), [allMonths, year, today]);
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const selected = categories.find((c) => c.name === openCategory) ?? null;
  const flow = useMemo(() => yearFlow(allMonths, year), [allMonths, year]);
  const split = useMemo(() => monthsByCategory(allMonths, year, 7), [allMonths, year]);
  const spending = categories.filter((c) => c.spent > 0);

  // Plan the year from the month being viewed (or the latest planned month of this year).
  const source = allMonths.find((m) => m.id === monthId && m.id.startsWith(`${year}-`) && m.categories.length > 0) ??
    [...allMonths].filter((m) => m.id.startsWith(`${year}-`) && m.categories.length > 0).sort((a, b) => b.id.localeCompare(a.id))[0];

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
      <View style={styles.yearRow}>
        <Pressable onPress={() => onYear(year - 1)} disabled={!years.some((y) => y < year)} hitSlop={10}>
          <Feather name="chevron-left" size={22} color={years.some((y) => y < year) ? p.text : p.hairline} />
        </Pressable>
        <Text style={[t.title, { color: p.text }]}>{year}</Text>
        <Pressable onPress={() => onYear(year + 1)} disabled={!years.some((y) => y > year)} hitSlop={10}>
          <Feather name="chevron-right" size={22} color={years.some((y) => y > year) ? p.text : p.hairline} />
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
        <View style={styles.stats}>
          <Stat label={tr('Spent')} value={money(totals.spent)} p={p} />
          <Stat label={tr('Saved')} value={money(totals.saved)} p={p} />
          <Stat label={tr('To goals')} value={money(totals.goals)} p={p} />
        </View>
      </View>

      {flow.income > 0 && (
        <>
          <SectionLabel>{tr('Where the income went')}</SectionLabel>
          <MoneyFlow flow={flow} money={money} p={p} />
        </>
      )}

      {spending.length > 0 && (
        <>
          <SectionLabel>{tr('Money map')}</SectionLabel>
          <MoneyMap rows={spending} months={allMonths} year={year} money={money} p={p} onDetails={setOpenCategory} />
          {split.names.length > 0 && (
            <>
              <SectionLabel>{tr('Each month by category')}</SectionLabel>
              <MonthsByCategory split={split} money={money} p={p} />
            </>
          )}
        </>
      )}

      <SectionLabel>{tr('Spent vs planned')}</SectionLabel>
      <View style={styles.chart}>
        {months.map((m) => {
          const over = m.spent > m.planned + 0.005 && m.planned > 0;
          return (
            <Pressable key={m.monthId} style={styles.column} onPress={m.exists ? () => onOpenMonth(m.monthId) : undefined}>
              <View style={[styles.barArea, { height: CHART }]}>
                <View style={[styles.bar, { height: (m.planned / max) * CHART, backgroundColor: p.fill }]} />
                <View
                  style={[
                    styles.bar,
                    styles.front,
                    { height: Math.max(m.spent > 0 ? 2 : 0, (m.spent / max) * CHART), backgroundColor: over ? p.negative : m.monthId === monthId ? p.accent : p.textTertiary },
                  ]}
                />
              </View>
              <Text style={[t.caption, { color: m.monthId === monthId ? p.text : p.textSecondary, fontSize: 11, fontWeight: m.monthId === monthId ? '700' : '400' }]}>
                {short(m.monthId)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legend}>
        <Legend color={p.fill} label={tr('Planned')} p={p} />
        <Legend color={p.textTertiary} label={tr('Spent')} p={p} />
        <Legend color={p.negative} label={tr('Over budget')} p={p} />
      </View>

      {categories.length > 0 && (
        <>
          <SectionLabel>{tr('Categories')}</SectionLabel>
          {categories.map((c) => (
            <CategoryYearRow key={c.name} row={c} money={money} p={p} onPress={() => setOpenCategory(c.name)} />
          ))}
        </>
      )}

      {totals.saved > 0 && (
        <>
          <SectionLabel>{tr('Saved each month')}</SectionLabel>
          <View style={styles.chart}>
            {months.map((m) => (
              <View key={m.monthId} style={styles.column}>
                <View style={[styles.barArea, { height: 56 }]}>
                  <View style={[styles.bar, { height: Math.max(m.saved > 0 ? 2 : 0, (m.saved / savedMax) * 56), backgroundColor: p.positive }]} />
                </View>
                <Text style={[t.caption, { color: p.textSecondary, fontSize: 11 }]}>{short(m.monthId)}</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {goals.length > 0 && (
        <>
          <SectionLabel>{tr('Goals')}</SectionLabel>
          {goals.map((g) => {
            const perMonth = monthlyNeeded(g);
            return (
              <View key={g.id} style={styles.shareRow}>
                <View style={styles.line}>
                  <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>
                    {g.name}
                  </Text>
                  <Text style={[t.amount, { color: p.text }]}>
                    {money(g.saved)}
                    <Text style={{ color: p.textTertiary }}> / {money(g.target)}</Text>
                  </Text>
                </View>
                <ProgressBar ratio={g.target > 0 ? g.saved / g.target : 0} color={g.saved >= g.target ? p.positive : p.accent} />
                {perMonth !== null && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{amount} a month', { amount: money(perMonth) })}</Text>}
              </View>
            );
          })}
        </>
      )}

      <SectionLabel>{tr('Patterns')}</SectionLabel>
      <PatternList patterns={patterns} money={money} p={p} />

      {source && <PlanAheadCard sourceId={source.id} p={p} />}
      <CategoryYearSheet row={selected} year={year} money={money} p={p} onClose={() => setOpenCategory(null)} />
    </ScrollView>
  );
}

/** Overview: a bird's-eye view of what's ongoing, from six months back to the furthest planned month. */
function OverviewView({ monthId, p, onOpenMonth }: { monthId: string; p: Palette; onOpenMonth: (id: string) => void }) {
  const allMonths = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const money = (n: number) => currency(n, currencyCode);
  const thisMonth = getMonthId(new Date());
  const lastPlanned = [...allMonths].filter((m) => m.categories.length > 0).map((m) => m.id).sort().at(-1) ?? thisMonth;
  const end = lastPlanned > thisMonth ? (lastPlanned > addMonths(thisMonth, 18) ? addMonths(thisMonth, 18) : lastPlanned) : thisMonth;
  const timeline = useMemo(() => rangeMonths(allMonths, monthRange(addMonths(thisMonth, -5), end)), [allMonths, thisMonth, end]);
  // Patterns cover the twelve months up to the latest spending (an import can be ahead of today).
  const lastSpent = [...allMonths].filter((m) => getTotalSpent(m) > 0).map((m) => m.id).sort().at(-1) ?? thisMonth;
  const patternEnd = lastSpent > thisMonth ? lastSpent : thisMonth;
  const patterns = useMemo(() => patternsFor(allMonths, monthRange(addMonths(patternEnd, -11), patternEnd)), [allMonths, patternEnd]);
  const now = allMonths.find((m) => m.id === thisMonth);
  const ongoing = goals
    .filter((g) => g.saved < g.target)
    .sort((a, b) => (a.targetDate ?? '9999').localeCompare(b.targetDate ?? '9999'));
  const reached = goals.length - ongoing.length;
  const label = (id: string) => getMonthLabel(id, appLocale());
  const planned = now ? getTotalPlanned(now) : 0;
  const spent = now ? getTotalSpent(now) : 0;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
      <View style={[styles.card, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
        <Text style={[t.caption, { color: p.onHeroMuted }]}>{label(thisMonth)}</Text>
        {now ? (
          <>
            <Text style={[t.number, styles.big, { color: planned - spent < 0 ? p.heroNegative : p.heroAmount }]} numberOfLines={1} adjustsFontSizeToFit>
              {money(Math.abs(planned - spent))}
            </Text>
            <Text style={[t.caption, { color: p.onHeroMuted }]}>
              {planned - spent < 0 ? tr('Over budget') : tr('Left to spend')} · {tr('{spent} of {planned}', { spent: money(spent), planned: money(planned) })}
            </Text>
          </>
        ) : (
          <Text style={[t.body, { color: p.onHero }]}>{tr("This month isn't set up yet.")}</Text>
        )}
        <View style={styles.insightLine}>
          <Feather name="calendar" size={15} color={p.onHeroMuted} />
          <Text style={[t.caption, { color: p.onHero, flex: 1 }]}>
            {lastPlanned > thisMonth ? tr('Planned through {month}', { month: label(lastPlanned) }) : tr('No months planned ahead yet')}
          </Text>
        </View>
      </View>

      <SectionLabel>{tr('Timeline')}</SectionLabel>
      <Timeline months={timeline} current={thisMonth} selected={monthId} p={p} onOpen={onOpenMonth} />

      <SectionLabel right={reached > 0 ? <Text style={[t.caption, { color: p.textSecondary }]}>{trn(reached, '{n} reached', '{n} reached')}</Text> : undefined}>
        {tr('Ongoing goals')}
      </SectionLabel>
      {ongoing.length === 0 ? (
        <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{tr('No goals in progress.')}</Text>
      ) : (
        ongoing.map((g) => {
          const perMonth = monthlyNeeded(g);
          const late = !!g.targetDate && perMonth === null;
          return (
            <View key={g.id} style={styles.shareRow}>
              <View style={styles.line}>
                <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>
                  {g.name}
                </Text>
                <Text style={[t.amount, { color: p.text }]}>
                  {money(g.saved)}
                  <Text style={{ color: p.textTertiary }}> / {money(g.target)}</Text>
                </Text>
              </View>
              <ProgressBar ratio={g.target > 0 ? g.saved / g.target : 0} color={p.accent} />
              {g.targetDate && (
                <Text style={[t.caption, { color: late ? p.warning : p.textSecondary }]}>
                  {late
                    ? tr('Target date passed')
                    : `${tr('By {date}', { date: getMonthLabel(g.targetDate.slice(0, 7), appLocale()) })} · ${tr('{amount} a month', { amount: money(perMonth!) })}`}
                </Text>
              )}
            </View>
          );
        })
      )}

      <SectionLabel>{tr('Last 12 months')}</SectionLabel>
      <PatternList patterns={patterns} money={money} p={p} />

      {(now?.categories.length ?? 0) > 0 ? <PlanAheadCard sourceId={thisMonth} p={p} /> : lastPlanned !== thisMonth && allMonths.some((m) => m.id === lastPlanned) && <PlanAheadCard sourceId={lastPlanned} p={p} />}
    </ScrollView>
  );
}

/** Months side by side: spent where they've happened, planned for the months ahead. */
function Timeline({ months, current, selected, p, onOpen }: { months: YearMonth[]; current: string; selected: string; p: Palette; onOpen: (id: string) => void }) {
  const max = Math.max(1, ...months.map((m) => Math.max(m.planned, m.spent)));
  const short = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'narrow' });
  return (
    <>
      <View style={styles.chart}>
        {months.map((m) => {
          // Ahead of today, a month shows its plan as a dashed outline until money is spent in it.
          const future = m.monthId > current && m.spent === 0;
          const over = m.planned > 0 && m.spent > m.planned + 0.005;
          return (
            <Pressable key={m.monthId} style={styles.column} onPress={m.exists ? () => onOpen(m.monthId) : undefined}>
              <View style={[styles.barArea, { height: CHART }]}>
                <View
                  style={[
                    styles.bar,
                    { height: (m.planned / max) * CHART, backgroundColor: future ? 'transparent' : p.fill, borderWidth: future && m.planned > 0 ? 1.5 : 0, borderStyle: 'dashed', borderColor: p.textTertiary },
                  ]}
                />
                {!future && (
                  <View
                    style={[
                      styles.bar,
                      styles.front,
                      // Spending is the accent colour throughout; this month stands out by being solid.
                      { height: Math.max(m.spent > 0 ? 2 : 0, (m.spent / max) * CHART), backgroundColor: over ? p.negative : p.accent, opacity: m.monthId === current ? 1 : 0.6 },
                    ]}
                  />
                )}
              </View>
              <Text style={[t.caption, { fontSize: 11, color: m.monthId === current ? p.text : p.textSecondary, fontWeight: m.monthId === current || m.monthId === selected ? '700' : '400' }]}>
                {short(m.monthId)}
              </Text>
              <Text style={[t.caption, { fontSize: 9, color: p.textTertiary, height: 12 }]}>{m.monthId.endsWith('-01') ? `’${m.monthId.slice(2, 4)}` : ''}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legend}>
        <Legend color={p.accent} label={tr('Spent')} p={p} />
        <Legend color={p.fill} label={tr('Planned')} p={p} />
        <Legend color={p.textTertiary} label={tr('Planned ahead')} p={p} dashed />
      </View>
    </>
  );
}

function PatternList({ patterns, money, p }: { patterns: YearPatterns; money: (n: number) => string; p: Palette }) {
  const label = (id: string) => getMonthLabel(id, appLocale());
  const weekday = (day: number) => new Date(2023, 0, 1 + day).toLocaleDateString(appLocale(), { weekday: 'long' });
  return (
    <>
      {patterns.topCategories.length > 0 ? (
        <View style={{ gap: space.sm, paddingHorizontal: space.lg }}>
          {patterns.average !== undefined && <Pattern icon="activity" text={tr('You spend about {amount} a month.', { amount: money(patterns.average) })} p={p} />}
          {patterns.biggest && (
            <Pattern icon="arrow-up" text={tr('{month} was your biggest month: {amount}.', { month: label(patterns.biggest.monthId), amount: money(patterns.biggest.spent) })} p={p} />
          )}
          {patterns.busiestWeekday && (
            <Pattern
              icon="calendar"
              text={tr('{day} is your biggest spending day: {percent}% of your spending.', { day: weekday(patterns.busiestWeekday.day), percent: Math.round(patterns.busiestWeekday.share * 100) })}
              p={p}
            />
          )}
          {patterns.overBudgetMonths > 0 && (
            <Pattern icon="alert-triangle" text={trn(patterns.overBudgetMonths, 'You went over budget in {n} month.', 'You went over budget in {n} months.')} tone={p.warning} p={p} />
          )}
          {patterns.rising.map((r) => (
            <Pattern
              key={r.name}
              icon="trending-up"
              tone={p.warning}
              text={tr('{name} is up {percent}%: about {recent} a month lately, {before} before.', { name: r.name, percent: r.percent, recent: money(r.recent), before: money(r.before) })}
              p={p}
            />
          ))}
          {patterns.topCategories.length > 0 && (
            <Pattern icon="pie-chart" text={tr('Most of your money goes to {names}.', { names: patterns.topCategories.slice(0, 3).map((c) => c.name).join(', ') })} p={p} />
          )}
        </View>
      ) : (
        <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{tr('Patterns appear once you have some spending.')}</Text>
      )}
    </>
  );
}

/** Copies a month's plan to the next months; pick how many (up to two years). */
function PlanAheadCard({ sourceId, p }: { sourceId: string; p: Palette }) {
  const allMonths = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const updateState = useBudgetStore((s) => s.updateState);
  const [count, setCount] = useState(12);
  const toPlan = planAhead(allMonths, sourceId, count, goals).created.length;
  const label = (id: string) => getMonthLabel(id, appLocale());
  return (
    <View style={[styles.planCard, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Plan ahead')}</Text>
      <Text style={[t.caption, { color: p.textSecondary }]}>
        {tr("Copies {month}'s plan to the empty months up to {end}. Change any month afterwards.", { month: label(sourceId), end: label(addMonths(sourceId, count)) })}
      </Text>
      <View style={styles.stepper}>
        <Pressable onPress={() => setCount(Math.max(1, count - 1))} hitSlop={8} style={[styles.stepButton, { backgroundColor: p.fill }]} accessibilityLabel="−">
          <Feather name="minus" size={18} color={p.text} />
        </Pressable>
        <Text style={[t.bodyStrong, { color: p.text, minWidth: 110, textAlign: 'center' }]}>{trn(count, '{n} month', '{n} months')}</Text>
        <Pressable onPress={() => setCount(Math.min(24, count + 1))} hitSlop={8} style={[styles.stepButton, { backgroundColor: p.fill }]} accessibilityLabel="+">
          <Feather name="plus" size={18} color={p.text} />
        </Pressable>
      </View>
      <Pressable
        disabled={toPlan === 0}
        onPress={() => {
          const state = useBudgetStore.getState();
          const result = planAhead(state.months, sourceId, count, state.goals);
          updateState({ months: result.months });
          triggerHaptic('success');
          useToast.getState().show(trn(result.created.length, '{n} month planned', '{n} months planned'), 'success');
        }}
        style={({ pressed }) => [styles.planButton, { backgroundColor: toPlan === 0 ? p.fill : p.accent, opacity: pressed ? 0.85 : 1 }]}
        accessibilityRole="button"
      >
        <Feather name="copy" size={16} color={toPlan === 0 ? p.textTertiary : p.onAccent} />
        <Text style={[t.bodyStrong, { color: toPlan === 0 ? p.textTertiary : p.onAccent }]}>
          {toPlan === 0 ? tr('Already planned') : trn(toPlan, 'Plan {n} month', 'Plan {n} months')}
        </Text>
      </Pressable>
    </View>
  );
}

/** The year's income as one bar: what went to needs, wants and savings, outside categories, and what was left. */
function MoneyFlow({ flow, money, p }: { flow: YearFlow; money: (n: number) => string; p: Palette }) {
  const parts = [
    { key: 'needs', label: tr('Needs'), value: flow.needs, color: SERIES[0] },
    { key: 'wants', label: tr('Wants'), value: flow.wants, color: SERIES[3] },
    { key: 'savings', label: tr('Savings'), value: flow.savings, color: SERIES[2] },
    { key: 'other', label: tr('Uncategorised'), value: flow.other, color: OTHER },
    { key: 'left', label: tr('Not spent'), value: flow.left, color: p.fill },
  ].filter((x) => x.value > 0);
  const total = Math.max(flow.income, parts.reduce((s, x) => s + x.value, 0), 1);
  const spentAll = flow.needs + flow.wants + flow.savings + flow.other;
  return (
    <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
      <Text style={[t.caption, { color: spentAll > flow.income + 0.005 ? p.warning : p.textSecondary, paddingHorizontal: space.xs }]}>
        {spentAll > flow.income + 0.005
          ? tr('Spent {spent}: {amount} more than the income in your budgets ({income}).', { spent: money(spentAll), amount: money(spentAll - flow.income), income: money(flow.income) })
          : tr('Income {amount}', { amount: money(flow.income) })}
      </Text>
      <View style={[styles.flowBar, { backgroundColor: p.fill }]}>
        {parts.map((x) => (
          <View key={x.key} style={{ width: `${(x.value / total) * 100}%`, backgroundColor: x.color }} />
        ))}
      </View>
      <View style={styles.flowLegend}>
        {parts.map((x) => (
          <View key={x.key} style={styles.flowItem}>
            <View style={[styles.legendDot, { backgroundColor: x.color, borderWidth: x.key === 'left' ? 1 : 0, borderColor: p.textTertiary }]} />
            <View>
              <Text style={[t.caption, { color: p.textSecondary }]}>
                {x.label} · {Math.round((x.value / total) * 100)}%
              </Text>
              <Text style={[t.bodyStrong, { color: p.text }]}>{money(x.value)}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

type Zoom =
  | { level: 'all' }
  | { level: 'other' }
  | { level: 'category'; category: string }
  | { level: 'sub'; category: string; sub: string; grouped: boolean };
type MapItem = { key: string; label: string; spent: number; count?: number; next?: Zoom; members?: string[] };

/**
 * The year's spending as tiles sized by amount: the biggest blocks are where the money went. Tap to zoom in:
 * a category shows its subcategories and notes, a block the expenses behind it, and "Other" the smaller
 * categories inside it. In a category, press and hold blocks to put them together under one name.
 */
function MoneyMap({ rows, months, year, money, p, onDetails }: { rows: CategoryYear[]; months: MonthRecord[]; year: number; money: (n: number) => string; p: Palette; onDetails: (category: string) => void }) {
  const [width, setWidth] = useState(0);
  const [zoom, setZoomState] = useState<Zoom>({ level: 'all' });
  const aliases = useBudgetStore((s) => s.settings.spendGroups);
  const updateSettings = useBudgetStore((s) => s.updateSettings);
  // Blocks picked to put together, and the group's name.
  const [picked, setPicked] = useState<MapItem[] | null>(null);
  const [groupName, setGroupName] = useState('');
  const setZoom = (next: Zoom) => {
    setPicked(null);
    setZoomState(next);
  };
  const height = 260;
  const top = rows.length > 9 ? rows.slice(0, 8) : rows;
  const rest = rows.length > 9 ? rows.slice(8) : [];
  const toItem = (r: CategoryYear): MapItem => ({ key: r.name, label: r.name, spent: r.spent, next: { level: 'category', category: r.name } });

  let items: MapItem[];
  if (zoom.level === 'all') {
    items = [...top.map(toItem), ...(rest.length ? [{ key: '__other', label: tr('Other'), spent: rest.reduce((s, r) => s + r.spent, 0), next: { level: 'other' } as Zoom }] : [])];
  } else if (zoom.level === 'other') {
    items = rest.map(toItem);
  } else if (zoom.level === 'category') {
    items = yearSpendGroups(months, year, zoom.category, undefined, aliases).map((g) => ({
      key: g.name.toLowerCase() || '__none',
      label: g.name || tr('No note'),
      spent: g.spent,
      count: g.count,
      members: g.members,
      next: g.inner > 1 || g.grouped ? { level: 'sub', category: zoom.category, sub: g.name, grouped: g.grouped } : undefined,
    }));
  } else {
    items = yearSpendGroups(months, year, zoom.category, zoom.sub, aliases).map((g) => ({ key: g.name.toLowerCase() || '__none', label: g.name || tr('No note'), spent: g.spent, count: g.count }));
  }
  const picking = picked !== null && zoom.level === 'category';
  const isPicked = (item: MapItem) => !!picked?.some((x) => x.key === item.key);
  const pick = (item: MapItem) => {
    if (!picked) return;
    const next = isPicked(item) ? picked.filter((x) => x.key !== item.key) : [...picked, item];
    setPicked(next.length ? next : null);
  };
  const startPicking = (item: MapItem) => {
    if (zoom.level !== 'category' || item.key === '__none') return;
    triggerHaptic('selection');
    setPicked([item]);
    setGroupName(item.label);
  };
  const makeGroup = () => {
    if (!picked || zoom.level !== 'category' || !groupName.trim()) return;
    const name = groupName.trim();
    const next = { ...aliases };
    const prefix = aliasKey(zoom.category, '');
    for (const item of picked) {
      for (const member of item.members ?? []) next[aliasKey(zoom.category, member)] = name;
      // Regrouping a group moves everything that was in it.
      for (const [k, v] of Object.entries(aliases)) if (k.startsWith(prefix) && v.toLowerCase() === item.label.toLowerCase()) next[k] = name;
    }
    // A name that is already a block joins the group too, so it isn't left on its own.
    next[aliasKey(zoom.category, name)] = name;
    updateSettings({ spendGroups: next });
    triggerHaptic('success');
    setPicked(null);
  };
  const ungroup = () => {
    if (zoom.level !== 'sub') return;
    const prefix = aliasKey(zoom.category, '');
    const next = Object.fromEntries(Object.entries(aliases).filter(([k, v]) => !(k.startsWith(prefix) && v.toLowerCase() === zoom.sub.toLowerCase())));
    updateSettings({ spendGroups: next });
    setZoom({ level: 'category', category: zoom.category });
  };
  const total = items.reduce((s, x) => s + x.spent, 0);
  const tiles = width > 0 ? treemap(items, (x) => x.spent, width, height) : [];
  // Deeper levels keep the colour of the category they came from, so it's clear what you've zoomed into.
  const baseIndex = zoom.level === 'category' || zoom.level === 'sub' ? Math.max(0, rows.findIndex((r) => r.name === zoom.category)) : zoom.level === 'other' ? 8 : 0;

  const crumbs: { label: string; to: Zoom }[] = [{ label: tr('All'), to: { level: 'all' } }];
  if (zoom.level === 'other') crumbs.push({ label: tr('Other'), to: zoom });
  if (zoom.level === 'category' || zoom.level === 'sub') {
    if (rest.some((r) => r.name === zoom.category)) crumbs.push({ label: tr('Other'), to: { level: 'other' } });
    crumbs.push({ label: zoom.category, to: { level: 'category', category: zoom.category } });
  }
  if (zoom.level === 'sub') crumbs.push({ label: zoom.sub || tr('No note'), to: zoom });

  return (
    <View style={{ gap: space.sm }}>
      {zoom.level !== 'all' && (
        <View style={styles.crumbs}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.crumbRow}>
            {crumbs.map((c, i) => (
              <View key={i} style={styles.crumbRow}>
                {i > 0 && <Feather name="chevron-right" size={14} color={p.textTertiary} />}
                <Pressable onPress={() => setZoom(c.to)} hitSlop={8} disabled={i === crumbs.length - 1}>
                  <Text style={[t.caption, { color: i === crumbs.length - 1 ? p.text : p.accent, fontWeight: '600' }]} numberOfLines={1}>
                    {c.label}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
          {zoom.level === 'sub' && zoom.grouped ? (
            <Pressable onPress={ungroup} hitSlop={8}>
              <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Ungroup')}</Text>
            </Pressable>
          ) : (zoom.level === 'category' || zoom.level === 'sub') && (
            <Pressable onPress={() => onDetails(zoom.category)} hitSlop={8}>
              <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Details')}</Text>
            </Pressable>
          )}
        </View>
      )}
      <View style={{ marginHorizontal: space.lg, height, borderRadius: 16, overflow: 'hidden', backgroundColor: p.fill }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {tiles.length === 0 && width > 0 && (
          <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{tr('No spending logged yet.')}</Text>
        )}
        {tiles.map((tile, i) => {
          const item = tile.item;
          const showName = tile.width > 56 && tile.height > 30;
          const chosen = picking && isPicked(item);
          return (
            <Pressable
              key={item.key}
              onPress={picking ? () => pick(item) : item.next ? () => setZoom(item.next!) : undefined}
              onLongPress={zoom.level === 'category' && !picking ? () => startPicking(item) : undefined}
              accessibilityRole={item.next || picking ? 'button' : undefined}
              accessibilityState={picking ? { selected: chosen } : undefined}
              accessibilityLabel={`${item.label}: ${money(item.spent)}`}
              style={({ pressed }) => [
                styles.tile,
                {
                  left: tile.x,
                  top: tile.y,
                  width: tile.width,
                  height: tile.height,
                  backgroundColor: item.key === '__other' ? OTHER : SERIES[(baseIndex + i) % SERIES.length],
                  opacity: pressed ? 0.8 : picking && !chosen ? 0.45 : 1,
                },
                chosen && { borderWidth: 3, borderColor: '#FFFFFF' },
              ]}
            >
              {chosen && tile.width > 28 && tile.height > 28 && <Feather name="check-circle" size={16} color="#FFFFFF" style={styles.tileCheck} />}
              {showName && (
                <>
                  <Text style={[t.caption, styles.tileText, { fontWeight: '700' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {item.label}
                  </Text>
                  {tile.height > 52 && (
                    <Text style={[t.caption, styles.tileText]} numberOfLines={1}>
                      {money(item.spent)} · {Math.round((item.spent / Math.max(total, 1)) * 100)}%
                    </Text>
                  )}
                  {tile.height > 72 && item.count !== undefined && (
                    <Text style={[t.caption, styles.tileText, { opacity: 0.85 }]} numberOfLines={1}>
                      {trn(item.count, '{n} time', '{n} times')}
                    </Text>
                  )}
                </>
              )}
            </Pressable>
          );
        })}
      </View>
      {picking ? (
        <View style={[styles.groupBar, { backgroundColor: p.fill }]}>
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {trn(picked!.length, '{n} block picked: tap others to add them.', '{n} blocks picked: tap others to add them.')}
          </Text>
          <TextInput
            value={groupName}
            onChangeText={setGroupName}
            placeholder={tr('Group name')}
            placeholderTextColor={p.textTertiary}
            returnKeyType="done"
            onSubmitEditing={makeGroup}
            style={[t.body, styles.groupInput, { color: p.text, backgroundColor: p.elevated }]}
          />
          <View style={styles.groupActions}>
            <Pressable onPress={() => setPicked(null)} hitSlop={8}>
              <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Cancel')}</Text>
            </Pressable>
            <Pressable onPress={makeGroup} disabled={!groupName.trim()} hitSlop={8}>
              <Text style={[t.bodyStrong, { color: groupName.trim() ? p.accent : p.textTertiary }]}>{picked!.length > 1 ? tr('Group') : tr('Rename')}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <Text style={[t.caption, { color: p.textTertiary, paddingHorizontal: space.xl }]}>
          {zoom.level === 'sub'
            ? tr('Grouped by note: name the shop or app when you add an expense to see it here.')
            : zoom.level === 'category'
              ? tr('Tap a block to zoom in. Press and hold to put blocks together, like every massage of the year.')
              : tr('Tap a block to zoom in.')}
        </Text>
      )}
    </View>
  );
}

/** Each month's spending stacked by the year's top categories, to see how the spread changes over the year. */
function MonthsByCategory({ split, money, p }: { split: ReturnType<typeof monthsByCategory>; money: (n: number) => string; p: Palette }) {
  const max = Math.max(1, ...split.months.map((m) => m.values.reduce((a, b) => a + b, 0) + m.other));
  const short = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'narrow' });
  return (
    <>
      <View style={styles.chart}>
        {split.months.map((m) => {
          const sum = m.values.reduce((a, b) => a + b, 0) + m.other;
          return (
            <View key={m.monthId} style={styles.column} accessible accessibilityLabel={`${getMonthLabel(m.monthId, appLocale())}: ${money(sum)}`}>
              <View style={[styles.barArea, { height: CHART }]}>
                <View style={{ width: '80%', borderRadius: 4, overflow: 'hidden', height: (sum / max) * CHART, flexDirection: 'column-reverse' }}>
                  {m.values.map((v, i) => (v > 0 ? <View key={i} style={{ height: `${(v / sum) * 100}%`, backgroundColor: SERIES[i] }} /> : null))}
                  {m.other > 0 && <View style={{ height: `${(m.other / sum) * 100}%`, backgroundColor: OTHER }} />}
                </View>
              </View>
              <Text style={[t.caption, { color: p.textSecondary, fontSize: 11 }]}>{short(m.monthId)}</Text>
            </View>
          );
        })}
      </View>
      <View style={[styles.legend, { flexWrap: 'wrap', rowGap: space.sm }]}>
        {split.names.map((name, i) => (
          <Legend key={name} color={SERIES[i]} label={name} p={p} />
        ))}
        {split.months.some((m) => m.other > 0) && <Legend color={OTHER} label={tr('Other')} p={p} />}
      </View>
    </>
  );
}

/**
 * One category's year so far: spent against the year's plan, with a marker where spending should be by now.
 */
function CategoryYearRow({ row, money, p, onPress }: { row: CategoryYear; money: (n: number) => string; p: Palette; onPress: () => void }) {
  const scale = Math.max(row.planned, row.spent, 1);
  const diff = row.spent - row.plannedToDate;
  const over = row.plannedToDate > 0 && diff > 0.005;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.shareRow, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <View style={styles.line}>
        <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>
          {row.name}
        </Text>
        <Text style={[t.amount, { color: over ? p.negative : p.text }]}>
          {money(row.spent)}
          {row.planned > 0 && <Text style={{ color: p.textTertiary }}> / {money(row.planned)}</Text>}
        </Text>
      </View>
      <View>
        <ProgressBar ratio={row.spent / scale} color={over ? p.negative : p.accent} height={6} />
        {row.plannedToDate > 0 && row.plannedToDate < scale && (
          <View style={[styles.marker, { left: `${(row.plannedToDate / scale) * 100}%`, backgroundColor: p.text }]} />
        )}
      </View>
      {row.planned === 0 && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Not planned')}</Text>}
      {row.plannedToDate > 0 && (
        <Text style={[t.caption, { color: over ? p.negative : p.textSecondary, fontWeight: over ? '600' : '400' }]}>
          {over ? tr('{amount} over so far', { amount: money(diff) }) : diff > -0.005 ? tr('On plan so far') : tr('{amount} under so far', { amount: money(-diff) })}
        </Text>
      )}
    </Pressable>
  );
}

/** A category across the year: month by month, against last year, and by subcategory. */
function CategoryYearSheet({ row, year, money, p, onClose }: { row: CategoryYear | null; year: number; money: (n: number) => string; p: Palette; onClose: () => void }) {
  const max = row ? Math.max(1, ...row.months.map((m) => Math.max(m.planned, m.spent))) : 1;
  const short = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'narrow' });
  return (
    <Sheet visible={!!row} onClose={onClose}>
      {row && (
        <ScrollView contentContainerStyle={styles.sheet}>
          <View style={styles.line}>
            <Text style={[t.title, { color: p.text, flex: 1 }]} numberOfLines={1}>
              {row.name} · {year}
            </Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={tr('Close')}>
              <Feather name="x" size={22} color={p.textSecondary} />
            </Pressable>
          </View>
          <View style={[styles.card, { backgroundColor: p.hero, borderColor: p.heroBorder, marginHorizontal: 0 }]}>
            <View style={styles.stats}>
              <Stat label={tr('Spent')} value={money(row.spent)} p={p} />
              <Stat label={tr('Planned')} value={money(row.planned)} p={p} />
              <Stat label={tr('Last year')} value={row.lastYear.planned > 0 || row.lastYear.spent > 0 ? money(row.lastYear.spent) : '–'} p={p} />
            </View>
            {row.plannedToDate > 0 && (
              <Text style={[t.caption, { color: p.onHero, marginTop: space.sm }]}>
                {row.spent > row.plannedToDate + 0.005
                  ? tr('{amount} over so far', { amount: money(row.spent - row.plannedToDate) })
                  : row.spent > row.plannedToDate - 0.005
                    ? tr('On plan so far')
                    : tr('{amount} under so far', { amount: money(row.plannedToDate - row.spent) })}
                {row.lastYear.planned > 0 ? ` · ${tr('Last year')}: ${tr('{spent} of {planned} planned', { spent: money(row.lastYear.spent), planned: money(row.lastYear.planned) })}` : ''}
              </Text>
            )}
          </View>

          <Text style={[t.overline, { color: p.textSecondary, marginTop: space.lg }]}>{tr('By month')}</Text>
          <View style={[styles.chart, { paddingHorizontal: 0 }]}>
            {row.months.map((m) => {
              const over = m.planned > 0 && m.spent > m.planned + 0.005;
              return (
                <View key={m.monthId} style={styles.column}>
                  <Text style={[t.caption, { fontSize: 9, color: over ? p.negative : p.textTertiary }]} numberOfLines={1}>
                    {m.spent > 0 ? Math.round(m.spent) : ''}
                  </Text>
                  <View style={[styles.barArea, { height: 110 }]}>
                    <View style={[styles.bar, { height: (m.planned / max) * 110, backgroundColor: p.fill }]} />
                    <View style={[styles.bar, styles.front, { height: Math.max(m.spent > 0 ? 2 : 0, (m.spent / max) * 110), backgroundColor: over ? p.negative : p.accent }]} />
                  </View>
                  <Text style={[t.caption, { color: p.textSecondary, fontSize: 11 }]}>{short(m.monthId)}</Text>
                </View>
              );
            })}
          </View>

          {row.subcategories.length > 0 && (
            <>
              <Text style={[t.overline, { color: p.textSecondary, marginTop: space.lg }]}>{tr('Subcategories')}</Text>
              {row.subcategories.map((s) => {
                const scale = Math.max(s.planned, s.spent, 1);
                const over = s.planned > 0 && s.spent > s.planned + 0.005;
                return (
                  <View key={s.name || '__none'} style={{ gap: 6, paddingVertical: space.sm }}>
                    <View style={styles.line}>
                      <Text style={[t.body, { color: s.name ? p.text : p.textSecondary, flex: 1 }]} numberOfLines={1}>
                        {s.name || tr('No subcategory')}
                      </Text>
                      <Text style={[t.amount, { color: over ? p.negative : p.text }]}>
                        {money(s.spent)}
                        {s.planned > 0 && <Text style={{ color: p.textTertiary }}> / {money(s.planned)}</Text>}
                      </Text>
                    </View>
                    <ProgressBar ratio={s.spent / scale} color={over ? p.negative : p.accent} />
                  </View>
                );
              })}
            </>
          )}
        </ScrollView>
      )}
    </Sheet>
  );
}

function Stat({ label, value, p }: { label: string; value: string; p: Palette }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[t.caption, { color: p.onHeroMuted }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[t.number, { color: p.onHero, fontSize: 18 }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function Legend({ color, label, p, dashed = false }: { color: string; label: string; p: Palette; dashed?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, dashed ? { borderWidth: 1.5, borderStyle: 'dashed', borderColor: color } : { backgroundColor: color }]} />
      <Text style={[t.caption, { color: p.textSecondary }]}>{label}</Text>
    </View>
  );
}

function Pattern({ icon, text, tone, p }: { icon: keyof typeof Feather.glyphMap; text: string; tone?: string; p: Palette }) {
  return (
    <View style={[styles.pattern, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <Feather name={icon} size={16} color={tone ?? p.accent} />
      <Text style={[t.body, { color: p.text, flex: 1 }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { paddingHorizontal: space.xl, paddingBottom: space.sm },
  switcher: { alignSelf: 'flex-start', marginLeft: space.md, marginBottom: space.sm },
  card: { marginHorizontal: space.lg, padding: space.lg, borderRadius: 22, borderWidth: 1, gap: 4 },
  big: { fontSize: 36, letterSpacing: -1 },
  insightLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  shareRow: { paddingHorizontal: space.xl, paddingVertical: space.sm, gap: 6 },
  dayChart: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, paddingHorizontal: space.xl },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, paddingHorizontal: space.md, borderRadius: 12 },
  filters: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.md },
  hint: { paddingHorizontal: space.xl, paddingVertical: space.md },
  yearRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingVertical: space.sm },
  stats: { flexDirection: 'row', gap: space.md },
  chart: { flexDirection: 'row', paddingHorizontal: space.lg, gap: 4, alignItems: 'flex-end' },
  column: { flex: 1, alignItems: 'center', gap: 4 },
  barArea: { width: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '80%', borderRadius: 4 },
  front: { position: 'absolute', bottom: 0 },
  legend: { flexDirection: 'row', gap: space.lg, paddingHorizontal: space.xl, paddingTop: space.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  groupBar: { marginHorizontal: space.lg, borderRadius: 14, padding: space.md, gap: space.sm },
  groupInput: { borderRadius: 10, paddingHorizontal: space.md, paddingVertical: space.sm },
  groupActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.xl },
  tileCheck: { position: 'absolute', right: 6, bottom: 6 },
  crumbs: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl },
  crumbRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  flowBar: { height: 22, borderRadius: 11, overflow: 'hidden', flexDirection: 'row' },
  flowLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  flowItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, minWidth: '28%' },
  tile: { position: 'absolute', padding: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)', justifyContent: 'flex-start', gap: 2 },
  tileText: { color: '#FFFFFF' },
  marker: { position: 'absolute', top: -3, width: 2, height: 12, borderRadius: 1, marginLeft: -1 },
  sheet: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.sm },
  pattern: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  planCard: { marginHorizontal: space.lg, marginTop: space.xl, padding: space.lg, borderRadius: 18, borderWidth: 1, gap: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.lg, marginTop: space.sm },
  stepButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  planButton: { marginTop: space.sm, height: 46, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
});
