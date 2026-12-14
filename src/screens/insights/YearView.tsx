import React, { useCallback, useMemo, useState } from 'react';
import { isOver } from '../../logic/over';
import { yearStory } from '../../logic/story';
import { YearSignature, categoryColors } from '../LookCharts';
import { View, Text, ScrollView, Pressable, TextInput } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore } from '../../store/useBudgetStore';
import { compareMonthIds, currency, transactionLabel, type MonthRecord, getMonthLabel } from '../../../budgetModel';
import { budgetMonthFor } from '../../logic/period';
import { categoryYears, yearFlow, yearMonths, yearPatterns, type YearPatterns } from '../../logic/yearInsights';
import { appLocale } from '../../logic/locale';
import { type as t, space, type Palette } from '../../ui/theme';
import { SectionLabel, ProgressBar } from '../../ui/primitives';
import { Sheet } from '../../ui/Sheet';
import type { CategoryYear, YearFlow } from '../../logic/yearInsights';
import { tr, trn } from '../../i18n';
import { TripsCard } from '../../ui/TripCards';
import { YearReviewCard } from '../../ui/YearReview';
import { styles } from './styles';
import { Story, yearLine, Stat, Pattern } from './shared';

export function YearView({ year, onYear, onOpenMonth, p }: { year: number; onYear: (y: number) => void; onOpenMonth: (id: string) => void; p: Palette }) {
  const allMonths = useBudgetStore((s) => s.months);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const showBuckets = useBudgetStore((s) => !!s.settings.showBuckets);
  const months = useMemo(() => yearMonths(allMonths, year), [allMonths, year]);
  const patterns = useMemo(() => yearPatterns(allMonths, year), [allMonths, year]);
  const money = useCallback((n: number) => currency(n, currencyCode), [currencyCode]);
  const totals = months.reduce((acc, m) => ({ spent: acc.spent + m.spent, saved: acc.saved + m.saved, goals: acc.goals + m.toGoals }), { spent: 0, saved: 0, goals: 0 });
  const years = [...new Set(allMonths.map((m) => Number(m.id.slice(0, 4))))];
  const today = budgetMonthFor();
  const categories = useMemo(() => categoryYears(allMonths, year, today), [allMonths, year, today]);
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const selected = categories.find((c) => c.id === openCategory) ?? null;
  const flow = useMemo(() => yearFlow(allMonths, year), [allMonths, year]);
  const storyLine = useMemo(() => yearLine(yearStory(categories), year, money), [categories, year, money]);
  // One colour per category for good, shared with the look's own charts.
  const colors = useMemo(() => categoryColors(allMonths, p.series), [allMonths, p.series]);
  const budgeted = categories.reduce((sum, c) => sum + c.planned, 0);
  const left = budgeted - totals.spent;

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

      <Story text={storyLine} p={p} />
      <YearReviewCard year={year} p={p} />

      <YearSearch months={allMonths} year={year} money={money} p={p} />

      <View style={[styles.card, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
        <View style={styles.stats}>
          <Stat label={tr('Spent')} value={money(totals.spent)} p={p} />
          <Stat label={tr('Budgeted')} value={budgeted > 0 ? money(budgeted) : '–'} p={p} />
          <Stat label={budgeted > 0 && left < 0 ? tr('Over') : tr('Left')} value={budgeted > 0 ? money(Math.abs(left)) : '–'} color={budgeted > 0 && left < 0 ? p.heroNegative : undefined} p={p} />
        </View>
        {showBuckets && <SpendSplit flow={flow} p={p} />}
        <Text style={[t.caption, { color: p.onHeroMuted, marginTop: space.sm }]}>
          {tr('Saved')} {money(totals.saved)}{totals.goals > 0 ? ` · ${tr('To goals')} ${money(totals.goals)}` : ''}
        </Text>
      </View>

      <YearSignature year={year} months={months} categories={categories} allMonths={allMonths} p={p} money={money} onMonth={onOpenMonth} />
      <TripsCard year={year} p={p} />

      {categories.length > 0 && (
        <>
          <SectionLabel>{tr('Where the money went')}</SectionLabel>
          {categories.map((c) => (
            <CategoryYearRow key={c.id} row={c} color={colors.get(c.name) ?? p.seriesOther} money={money} p={p} onPress={() => setOpenCategory(c.id)} />
          ))}
        </>
      )}

      <SectionLabel>{tr('Patterns')}</SectionLabel>
      <PatternList patterns={patterns} money={money} p={p} limit={3} />
      <CategoryYearSheet row={selected} year={year} money={money} p={p} onClose={() => setOpenCategory(null)} />
    </ScrollView>
  );
}



function PatternList({ patterns, money, p, limit }: { patterns: YearPatterns; money: (n: number) => string; p: Palette; limit?: number }) {
  const label = (id: string) => getMonthLabel(id, appLocale());
  const weekday = (day: number) => new Date(2023, 0, 1 + day).toLocaleDateString(appLocale(), { weekday: 'long' });
  return (
    <>
      {patterns.topCategories.length > 0 ? (
        <View style={{ gap: space.sm, paddingHorizontal: space.lg }}>
          {limitChildren(limit, <>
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
          </>)}
        </View>
      ) : (
        <Text style={[t.body, styles.hint, { color: p.textSecondary }]}>{tr('Patterns appear once you have some spending.')}</Text>
      )}
    </>
  );
}


/** The year's income as one bar: what went to needs, wants and savings, outside categories, and what was left. */
/** Each month's spending stacked by the year's top categories, to see how the spread changes over the year. */
/** Keeps the first `limit` items of a fragment (patterns are written as a list of optional lines). */
function limitChildren(limit: number | undefined, fragment: React.ReactElement<{ children?: React.ReactNode }>) {
  const items = React.Children.toArray(fragment.props.children).filter(Boolean);
  return limit === undefined ? items : items.slice(0, limit);
}

/** The year's spending split into needs, wants and savings, as one slim bar with a legend. */
function SpendSplit({ flow, p }: { flow: YearFlow; p: Palette }) {
  const parts = [
    { key: 'needs', label: tr('Needs'), value: flow.needs, color: p.series[0] },
    { key: 'wants', label: tr('Wants'), value: flow.wants, color: p.series[1] },
    { key: 'savings', label: tr('Savings'), value: flow.savings, color: p.series[2] },
  ].filter((x) => x.value > 0);
  const total = parts.reduce((sum, x) => sum + x.value, 0);
  if (!total) return null;
  return (
    <View style={{ gap: 6, marginTop: space.md }}>
      <View style={[styles.stackBar, { width: '100%', height: 8, borderRadius: 4 }]}>
        {parts.map((x) => <View key={x.key} style={{ flex: x.value, backgroundColor: x.color }} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: space.md, flexWrap: 'wrap' }}>
        {parts.map((x) => (
          <View key={x.key} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: x.color }]} />
            <Text style={[t.caption, { color: p.onHeroMuted }]}>{x.label} {Math.round((x.value / total) * 100)}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
}


/**
 * One category's year so far: spent against the year's plan, with a marker where spending should be by now.
 */
function CategoryYearRow({ row, color, money, p, onPress }: { row: CategoryYear; color: string; money: (n: number) => string; p: Palette; onPress: () => void }) {
  // One line per category: its colour, name, a bar for the year's budget, and spent against it. Details on tap.
  const over = isOver(row.spentPlanned, row.plannedToDate);
  const ratio = row.planned > 0 ? row.spent / row.planned : 0;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.compactRow, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <View style={styles.line}>
        <View style={[styles.legendDot, { backgroundColor: color }]} />
        <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>{row.name}</Text>
        <Text style={[t.caption, { color: over ? p.negative : p.textSecondary, fontWeight: over ? '600' : '400' }]}>
          {row.planned > 0 ? tr('{spent} of {planned}', { spent: money(row.spent), planned: money(row.planned) }) : money(row.spent)}
        </Text>
        <Feather name="chevron-right" size={16} color={p.textTertiary} />
      </View>
      <View style={[styles.compactTrack, { backgroundColor: p.fill }]}>
        <View style={{ width: `${Math.min(1, ratio) * 100}%`, height: '100%', borderRadius: 3, backgroundColor: over ? p.negative : color }} />
      </View>
      {over && <Text style={[t.caption, { color: p.negative, marginLeft: 17 }]}>{tr('{amount} over so far', { amount: money(row.spentPlanned - row.plannedToDate) })}</Text>}
    </Pressable>
  );
}


/**
 * Find anything in the year: "uber", "office", "swimming"… Matches the description, original details, subcategory,
 * category and detail of every payment, and shows the total, where it was filed and each payment.
 */
function YearSearch({ months, year, money, p }: { months: MonthRecord[]; year: number; money: (n: number) => string; p: Palette }) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const q = query.trim().toLowerCase();
  const found = useMemo(() => {
    if (q.length < 2) return null;
    const hits: { id: string; date: string; note: string; where: string; amount: number }[] = [];
    for (const month of months) {
      if (!month.id.startsWith(`${year}-`)) continue;
      const names = new Map(month.categories.map((c) => [c.id, c.name]));
      for (const tx of month.transactions) {
        if (tx.kind === 'income') continue;
        const category = names.get(tx.categoryId) ?? '';
        const text = [transactionLabel(tx), tx.note, tx.subcategory, category, tx.raw?.detail, tx.raw?.original_description, tx.raw?.original_subcategory, tx.raw?.original_category].filter(Boolean).join(' ').toLowerCase();
        if (!text.includes(q)) continue;
        const where = [category, tx.subcategory, tx.raw?.detail].filter(Boolean).join(' › ');
        hits.push({ id: tx.id, date: tx.happenedAt, note: transactionLabel(tx) || category, where, amount: tx.amount });
      }
    }
    hits.sort((a, b) => b.date.localeCompare(a.date));
    const byWhere = new Map<string, { total: number; count: number }>();
    for (const h of hits) {
      const w = byWhere.get(h.where) ?? { total: 0, count: 0 };
      w.total += h.amount;
      w.count += 1;
      byWhere.set(h.where, w);
    }
    return { hits, total: hits.reduce((sum, h) => sum + h.amount, 0), places: [...byWhere].sort((a, b) => b[1].total - a[1].total) };
  }, [months, year, q]);
  const date = (iso: string) => new Date(iso).toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' });
  return (
    <View style={{ gap: space.sm, marginTop: space.md, marginBottom: space.md }}>
      <View style={[styles.search, { backgroundColor: p.fill }]}>
        <Feather name="search" size={15} color={p.textTertiary} />
        <TextInput
          value={query}
          onChangeText={(v) => { setQuery(v); setAll(false); }}
          placeholder={tr('Find in {year}, like uber or swimming', { year })}
          placeholderTextColor={p.textTertiary}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={[t.body, { flex: 1, color: p.text, paddingVertical: 8 }]}
        />
        {!!query && (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel={tr('Clear')}>
            <Feather name="x-circle" size={16} color={p.textTertiary} />
          </Pressable>
        )}
      </View>
      {found && (
        <View style={[styles.yearCard, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
          {found.hits.length === 0 ? (
            <Text style={[t.body, { color: p.textSecondary }]}>{tr('Nothing matches.')}</Text>
          ) : (
            <>
              <View style={styles.line}>
                <Text style={[t.title, { color: p.text, flex: 1 }]}>{money(found.total)}</Text>
                <Text style={[t.caption, { color: p.textSecondary }]}>{trn(found.hits.length, '{n} time', '{n} times')}</Text>
              </View>
              {found.places.map(([where, w]) => (
                <View key={where} style={styles.line}>
                  <Text style={[t.caption, { color: p.text, flex: 1 }]} numberOfLines={1}>{where || tr('Uncategorized')}</Text>
                  <Text style={[t.caption, { color: p.textSecondary }]}>{money(w.total)} · {w.count}</Text>
                </View>
              ))}
              <View style={[styles.expenses, { backgroundColor: p.fill }]}>
                {(all ? found.hits : found.hits.slice(0, 12)).map((h) => (
                  <View key={h.id} style={styles.line}>
                    <Text style={[t.caption, { color: p.textSecondary, width: 56 }]}>{date(h.date)}</Text>
                    <Text style={[t.caption, { color: p.text, flex: 1 }]} numberOfLines={1}>{h.note}</Text>
                    <Text style={[t.caption, { color: p.text, fontWeight: '600' }]}>{money(h.amount)}</Text>
                  </View>
                ))}
                {!all && found.hits.length > 12 && (
                  <Pressable onPress={() => setAll(true)} hitSlop={8}>
                    <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Show all {n}', { n: found.hits.length })}</Text>
                  </Pressable>
                )}
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

/** A category across the year: month by month, against last year, and by subcategory. */
function CategoryYearSheet({ row, year, money, p, onClose }: { row: CategoryYear | null; year: number; money: (n: number) => string; p: Palette; onClose: () => void }) {
  const max = row ? Math.max(1, ...row.months.map((m) => Math.max(m.planned, m.spent))) : 1;
  const short = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 1).toLocaleDateString(appLocale(), { month: 'narrow' });
  const [picked, setPicked] = useState<string | null>(null);
  // How the months went: over in how many, and by how much usually (the median overshoot).
  const planned = row ? row.months.filter((m) => m.planned > 0 && (m.spent > 0 || compareMonthIds(m.monthId, budgetMonthFor()) <= 0)) : [];
  const overs = planned.filter((m) => isOver(m.spent, m.planned)).map((m) => m.spent - m.planned).sort((a, b) => a - b);
  const usualOver = overs.length ? overs[Math.floor(overs.length / 2)] : 0;
  const pickedMonth = row?.months.find((m) => m.monthId === picked);
  return (
    <Sheet visible={!!row} onClose={() => { setPicked(null); onClose(); }}>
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
                {row.spentPlanned > row.plannedToDate + 0.005
                  ? tr('{amount} over so far', { amount: money(row.spentPlanned - row.plannedToDate) })
                  : row.spentPlanned > row.plannedToDate - 0.005
                    ? tr('On plan so far')
                    : tr('{amount} under so far', { amount: money(row.plannedToDate - row.spentPlanned) })}
                {row.unknownSpent > 0 ? ` · ${tr('{amount} in months without a recorded budget', { amount: money(row.unknownSpent) })}` : ''}
                {row.lastYear.planned > 0 ? ` · ${tr('Last year')}: ${tr('{spent} of {planned} planned', { spent: money(row.lastYear.spent), planned: money(row.lastYear.planned) })}` : ''}
              </Text>
            )}
          </View>

          <Text style={[t.overline, { color: p.textSecondary, marginTop: space.lg }]}>{tr('By month')}</Text>
          {planned.length > 1 && (
            <Text style={[t.bodyStrong, { color: overs.length ? p.text : p.positive, marginTop: space.xs }]}>
              {overs.length
                ? tr('Over in {n} of {total} months, usually by {amount}', { n: overs.length, total: planned.length, amount: money(usualOver) })
                : tr('Within budget every month')}
            </Text>
          )}
          <View style={[styles.chart, { paddingHorizontal: 0 }]}>
            {row.months.map((m) => {
              const over = isOver(m.spent, m.planned);
              return (
                <Pressable key={m.monthId} style={[styles.column, picked === m.monthId && { opacity: 1 }, picked && picked !== m.monthId && { opacity: 0.45 }]} onPress={() => setPicked(picked === m.monthId ? null : m.monthId)} accessibilityRole="button" accessibilityLabel={getMonthLabel(m.monthId, appLocale())}>
                  <Text style={[t.caption, { fontSize: 9, color: over ? p.negative : p.textTertiary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
                    {m.spent > 0 ? m.spent.toFixed(2) : ''}
                  </Text>
                  <View style={[styles.barArea, { height: 110 }]}>
                    <View style={[styles.bar, { height: (m.planned / max) * 110, backgroundColor: p.fill }]} />
                    {m.planned > 0 && <View style={[styles.monthBudget, { bottom: (m.planned / max) * 110, backgroundColor: p.text }]} />}
                    <View style={[styles.bar, styles.front, { height: Math.max(m.spent > 0 ? 2 : 0, (m.spent / max) * 110), backgroundColor: over ? p.negative : p.accent }]} />
                  </View>
                  <Text style={[t.caption, { color: p.textSecondary, fontSize: 11 }]}>{short(m.monthId)}</Text>
                </Pressable>
              );
            })}
          </View>
          {pickedMonth && (
            <View style={[styles.picked, { backgroundColor: p.fill }]}>
              <Text style={[t.bodyStrong, { color: p.text }]}>{getMonthLabel(pickedMonth.monthId, appLocale())}</Text>
              <Text style={[t.caption, { color: p.textSecondary }]}>
                {pickedMonth.planned > 0
                  ? tr('{spent} of {planned}', { spent: money(pickedMonth.spent), planned: money(pickedMonth.planned) })
                  : tr('{amount} spent', { amount: money(pickedMonth.spent) })}
                {pickedMonth.planned > 0 && pickedMonth.spent > pickedMonth.planned + 0.005 ? ` · ${tr('{amount} over', { amount: money(pickedMonth.spent - pickedMonth.planned) })}` : ''}
              </Text>
            </View>
          )}

          {row.subcategories.length > 0 && (
            <>
              <Text style={[t.overline, { color: p.textSecondary, marginTop: space.lg }]}>{tr('Subcategories')}</Text>
              {row.subcategories.map((s) => (
                <YearItem key={s.name || '__none'} item={s} total={row.spent} money={money} p={p} />
              ))}
            </>
          )}
        </ScrollView>
      )}
    </Sheet>
  );
}

/** An item's year: what it took (of its budget, when one was set), and its payments when opened. */
function YearItem({ item, total, money, p }: { item: CategoryYear['subcategories'][number]; total: number; money: (n: number) => string; p: Palette }) {
  const [open, setOpen] = useState(false);
  // A plan only counts when every month with spending had one (a single month's plan isn't a year's budget).
  const planned = item.unplannedSpent < 0.005 ? item.planned : 0;
  const over = isOver(item.spent, planned);
  const date = (iso: string) => new Date(iso).toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' });
  // A third level when the lines carry one (a trip's Transport, Stay, Food…), biggest first.
  const details = useMemo(() => {
    const groups = new Map<string, { name: string; total: number; payments: typeof item.payments }>();
    for (const x of item.payments) {
      const name = x.detail ?? '';
      const g = groups.get(name) ?? { name: name || tr('Other'), total: 0, payments: [] };
      g.total += x.amount;
      g.payments.push(x);
      groups.set(name, g);
    }
    return [...groups.values()].sort((a, b) => b.total - a.total);
  }, [item.payments]);
  return (
    <View style={[styles.itemRow, { borderBottomColor: p.hairline }]}>
      <Pressable onPress={() => setOpen(!open)} style={({ pressed }) => [{ gap: 6, opacity: pressed ? 0.6 : 1 }]} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={styles.line}>
          <Feather name={open ? 'chevron-up' : 'chevron-down'} size={16} color={p.accent} />
          <Text style={[t.body, { color: item.name ? p.text : p.textSecondary, flex: 1 }]} numberOfLines={1}>
            {item.name || tr('No subcategory')}
          </Text>
          <Text style={[t.caption, { color: p.textSecondary }]}>{trn(item.payments.length, '{n} time', '{n} times')}</Text>
        </View>
        <View style={styles.line}>
          <Text style={[t.caption, { color: over ? p.negative : p.accent, flex: 1, fontWeight: '600' }]}>
            {planned > 0 ? tr('{spent} of {planned} spent', { spent: money(item.spent), planned: money(planned) }) : tr('{amount} spent', { amount: money(item.spent) })}
          </Text>
          {planned === 0 && total > 0 && (
            <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{percent} of the category', { percent: `${Math.round((item.spent / total) * 100)}%` })}</Text>
          )}
          {planned > 0 && (
            <Text style={[t.caption, { color: over ? p.negative : p.accent, fontWeight: '600' }]}>
              {over ? tr('{amount} over', { amount: money(item.spent - planned) }) : tr('{amount} remaining', { amount: money(planned - item.spent) })}
            </Text>
          )}
        </View>
        <ProgressBar ratio={planned > 0 ? Math.min(1, item.spent / planned) : total > 0 ? item.spent / total : 0} color={over ? p.negative : p.accent} height={6} />
      </Pressable>
      {!open && details.length > 1 && (
        <Text style={[t.caption, { color: p.textSecondary, marginTop: 4 }]} numberOfLines={2}>
          {details.map((d) => `${d.name} ${money(d.total)}`).join(' · ')}
        </Text>
      )}
      {open && (
        <View style={[styles.expenses, { backgroundColor: p.fill, marginTop: space.sm }]}>
          {details.map((d) => (
            <View key={d.name} style={{ gap: 6 }}>
              {details.length > 1 && (
                <View style={[styles.line, { marginTop: 4 }]}>
                  <Text style={[t.caption, { color: p.text, fontWeight: '700', flex: 1 }]}>{d.name}</Text>
                  <Text style={[t.caption, { color: p.text, fontWeight: '700' }]}>{money(d.total)}</Text>
                </View>
              )}
              {d.payments.map((x) => (
                <View key={x.id} style={styles.line}>
                  <Text style={[t.caption, { color: p.textSecondary, width: 56 }]}>{date(x.date)}</Text>
                  <Text style={[t.caption, { color: p.text, flex: 1 }]} numberOfLines={1}>{x.note || item.name}</Text>
                  <Text style={[t.caption, { color: p.text, fontWeight: '600' }]}>{money(x.amount)}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

