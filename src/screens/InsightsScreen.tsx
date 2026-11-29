import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { addMonths, currency, getMonthLabel, getTotalPlanned, getTotalSpent, sortTransactions, type Transaction } from '../../budgetModel';
import { formatTripRange, monthPeriod, tripPeriod } from '../logic/period';
import { categoryChanges, categoryShares, dailyTotals } from '../logic/trends';
import { planYear, yearMonths, yearPatterns } from '../logic/yearInsights';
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
import { tr, trn } from '../i18n';

type View_ = 'month' | 'year';
const CHART = 120;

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
  const [view, setView] = useState<View_>('month');
  const [year, setYear] = useState(() => Number(monthId.slice(0, 4)));
  const showYear = view === 'year' && !trip;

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
              { value: 'month', label: tr('Month') },
              { value: 'year', label: tr('Year') },
            ]}
          />
        </View>
      )}
      {showYear ? (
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
  const updateState = useBudgetStore((s) => s.updateState);
  const months = useMemo(() => yearMonths(allMonths, year), [allMonths, year]);
  const patterns = useMemo(() => yearPatterns(allMonths, year), [allMonths, year]);
  const money = (n: number) => currency(n, currencyCode);
  const label = (id: string) => getMonthLabel(id, appLocale());
  const short = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'narrow' });
  const max = Math.max(1, ...months.map((m) => Math.max(m.planned, m.spent)));
  const savedMax = Math.max(1, ...months.map((m) => m.saved));
  const totals = months.reduce((acc, m) => ({ spent: acc.spent + m.spent, saved: acc.saved + m.saved, goals: acc.goals + m.toGoals }), { spent: 0, saved: 0, goals: 0 });
  const years = [...new Set(allMonths.map((m) => Number(m.id.slice(0, 4))))];

  // Plan the year from the month being viewed (or the latest planned month of this year).
  const source = allMonths.find((m) => m.id === monthId && m.id.startsWith(`${year}-`) && m.categories.length > 0) ??
    [...allMonths].filter((m) => m.id.startsWith(`${year}-`) && m.categories.length > 0).sort((a, b) => b.id.localeCompare(a.id))[0];
  const toPlan = source ? planYear(allMonths, source.id, goals).created.length : 0;
  const weekday = (day: number) => new Date(2023, 0, 1 + day).toLocaleDateString(appLocale(), { weekday: 'long' });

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
        <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{tr('Patterns appear once you have spending this year.')}</Text>
      )}

      {source && toPlan > 0 && (
        <View style={[styles.planCard, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
          <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Plan the rest of {year}', { year })}</Text>
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {trn(toPlan, "Copies {month}'s plan to the next {n} month. Change any month afterwards.", "Copies {month}'s plan to the next {n} months. Change any month afterwards.", { month: label(source.id) })}
          </Text>
          <Pressable
            onPress={() => {
              const state = useBudgetStore.getState();
              const result = planYear(state.months, source.id, state.goals);
              updateState({ months: result.months });
              triggerHaptic('success');
              useToast.getState().show(trn(result.created.length, '{n} month planned', '{n} months planned'), 'success');
            }}
            style={({ pressed }) => [styles.planButton, { backgroundColor: p.accent, opacity: pressed ? 0.85 : 1 }]}
            accessibilityRole="button"
          >
            <Feather name="copy" size={16} color={p.onAccent} />
            <Text style={[t.bodyStrong, { color: p.onAccent }]}>{tr('Plan the year')}</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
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

function Legend({ color, label, p }: { color: string; label: string; p: Palette }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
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
  pattern: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  planCard: { marginHorizontal: space.lg, marginTop: space.xl, padding: space.lg, borderRadius: 18, borderWidth: 1, gap: space.sm },
  planButton: { marginTop: space.sm, height: 46, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
});
