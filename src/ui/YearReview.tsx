import React, { useMemo } from 'react';
import { withSkips } from '../logic/skips';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { currency, getMonthLabel } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { yearReview } from '../logic/yearReview';
import { applyGoalLinks, goalLineMatches } from '../logic/goalLinks';
import { budgetMonthFor, toDateKey } from '../logic/period';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';
import { usePalette, type as t, space, type Palette } from './theme';
import { Chip, ProgressBar } from './primitives';
import { savingsCandidates, setCategoryKind } from '../logic/categoryKind';
import { isSavingsCategory } from '../logic/over';
import { useToast } from './Toast';
import { buildBackup } from '../logic/backup';
import { exportYearFile } from '../logic/yearFile';
import { shareTextFile, writeYearBackup } from '../logic/files';
import { useBooks, useTripSummaries } from './useGoalMoney';

const monthName = (id: string) => getMonthLabel(id, appLocale()).replace(/\s+\d{4}$/, '');

/**
 * A year in plain words, top of the Year view: spent against plan, the best and hardest month, where the money
 * went, what went over most often, trips, and goals. No chart to read: a sentence and a bar per fact.
 */
export function YearReviewCard({ year, p }: { year: number; p: Palette }) {
  const books = useBooks();
  const trips = useTripSummaries();
  const goals = useBudgetStore((s) => s.goals);
  const choices = useBudgetStore((s) => s.settings.tripLines);
  const monthly = books.find((b) => b.kind !== 'trip');
  const code = monthly?.currencyCode ?? 'EUR';
  const r = useMemo(() => (monthly ? yearReview(monthly.months, year, trips, goals, choices ?? {}) : null), [monthly, year, trips, goals, choices]);
  if (!r || r.months < 2) return null;
  const fmt = (n: number) => currency(n, code);
  const diff = r.planned - r.spent;
  const top = r.biggest[0]?.spent ?? 0;
  return (
    <View style={[styles.card, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <View style={styles.head}>
        <Feather name="award" size={18} color={p.accent} />
        <Text style={[t.title, { color: p.text, fontSize: 20, flex: 1 }]}>{tr('Your {year} in review', { year })}</Text>
      </View>

      <Text style={[t.body, { color: p.text }]}>
        {trn(r.months, 'You spent {spent} of {planned} in {n} month.', 'You spent {spent} of {planned} in {n} months.', { spent: fmt(r.spent), planned: fmt(r.planned) })}{' '}
        {Math.abs(diff) >= 1 ? (diff > 0 ? tr('{amount} under budget.', { amount: fmt(diff) }) : tr('{amount} over budget.', { amount: fmt(-diff) })) : tr('Right on budget.')}
      </Text>
      {r.saved > 0 && <Text style={[t.body, { color: p.positive }]}>{tr('Saved: {amount}', { amount: fmt(r.saved) })}</Text>}
      {monthly && <SavingsQuestion year={year} bookId={monthly.id} p={p} />}

      {(r.bestMonth || r.hardestMonth) && (
        <View style={styles.pair}>
          {r.bestMonth && (
            <Fact icon="sun" label={tr('Best month')} value={monthName(r.bestMonth.monthId)} detail={tr('{amount} left', { amount: fmt(r.bestMonth.by) })} tone={p.positive} p={p} />
          )}
          {r.hardestMonth && (
            <Fact icon="cloud-rain" label={tr('Hardest month')} value={monthName(r.hardestMonth.monthId)} detail={tr('{amount} over', { amount: fmt(r.hardestMonth.by) })} tone={p.negative} p={p} />
          )}
        </View>
      )}

      {r.biggest.length > 0 && (
        <View style={styles.section}>
          <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Where most of it went')}</Text>
          {r.biggest.map((c) => (
            <View key={c.name} style={{ gap: 4 }}>
              <View style={styles.row}>
                <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>{c.name}</Text>
                <Text style={[t.body, { color: p.textSecondary }]}>{fmt(c.spent)}</Text>
              </View>
              <ProgressBar ratio={top > 0 ? c.spent / top : 0} color={p.accent} height={6} />
            </View>
          ))}
        </View>
      )}

      {r.oftenOver.length > 0 && (
        <View style={styles.section}>
          <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Went over most often')}</Text>
          {r.oftenOver.map((c) => (
            <View key={c.name} style={styles.row}>
              <Feather name="alert-circle" size={14} color={p.warning} />
              <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>{c.name}</Text>
              <Text style={[t.caption, { color: p.textSecondary }]}>{trn(c.months, '{n} month', '{n} months')}</Text>
            </View>
          ))}
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('A bigger budget for these may be closer to real life.')}</Text>
        </View>
      )}

      {(r.trips.count > 0 || r.trips.putAside > 0) && (
        <View style={styles.section}>
          <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Trips')}</Text>
          <SaveSpend putAside={r.trips.putAside} spent={r.trips.spent} count={r.trips.count} fmt={fmt} p={p} />
        </View>
      )}

      {r.goals.length > 0 && (
        <View style={styles.section}>
          <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Goals')}</Text>
          {r.goals.map((g) => (
            <View key={g.name} style={{ gap: 4 }}>
              <View style={styles.row}>
                {g.done && <Feather name="check-circle" size={14} color={p.positive} />}
                <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>{g.name}</Text>
                <Text style={[t.caption, { color: g.done ? p.positive : p.textSecondary }]}>
                  {g.done ? tr('Reached') : tr('{saved} of {target}', { saved: fmt(g.saved), target: fmt(g.target) })}
                </Text>
              </View>
              <ProgressBar ratio={g.target > 0 ? Math.min(1, g.saved / g.target) : 0} color={p.positive} height={6} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function Fact({ icon, label, value, detail, tone, p }: { icon: React.ComponentProps<typeof Feather>['name']; label: string; value: string; detail: string; tone: string; p: Palette }) {
  return (
    <View style={[styles.fact, { backgroundColor: p.fill }]}>
      <View style={styles.row}>
        <Feather name={icon} size={14} color={tone} />
        <Text style={[t.caption, { color: p.textSecondary }]}>{label}</Text>
      </View>
      <Text style={[t.bodyStrong, { color: p.text }]}>{value}</Text>
      <Text style={[t.caption, { color: tone }]}>{detail}</Text>
    </View>
  );
}

/** Put aside for trips against spent on them: two bars on one scale, each with its amount written. */
export function SaveSpend({ putAside, spent, count, fmt, p }: { putAside: number; spent: number; count: number; fmt: (n: number) => string; p: Palette }) {
  const max = Math.max(putAside, spent, 1);
  const short = spent - putAside;
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ gap: 4 }}>
        <View style={styles.row}>
          <Text style={[t.body, { color: p.text, flex: 1 }]}>{tr('Put aside for trips')}</Text>
          <Text style={[t.bodyStrong, { color: p.text }]}>{fmt(putAside)}</Text>
        </View>
        <ProgressBar ratio={putAside / max} color={p.positive} height={8} />
      </View>
      <View style={{ gap: 4 }}>
        <View style={styles.row}>
          <Text style={[t.body, { color: p.text, flex: 1 }]}>{trn(count, 'Spent on {n} trip', 'Spent on {n} trips')}</Text>
          <Text style={[t.bodyStrong, { color: p.text }]}>{fmt(spent)}</Text>
        </View>
        <ProgressBar ratio={spent / max} color={p.accent} height={8} />
      </View>
      <Text style={[t.caption, { color: short > 1 ? p.negative : p.positive }]}>
        {short > 1 ? tr('Trips cost {amount} more than you put aside.', { amount: fmt(short) }) : tr('What you put aside covered your trips.')}
      </Text>
    </View>
  );
}

/**
 * "Saved" counts only money marked as put aside. Categories that look like transfers (MeDirect: one round amount a
 * month, no lines) are asked about, never assumed: tap the ones that were saving; "None of these" stops asking.
 */
function SavingsQuestion({ year, bookId, p }: { year: number; bookId: string; p: Palette }) {
  const books = useBooks();
  const months = books.find((b) => b.id === bookId)?.months ?? [];
  const names = useMemo(() => savingsCandidates(months, year, isSavingsCategory), [months, year]);
  if (!names.length) return null;
  const mark = (picked: string[], saving: boolean) => {
    const s = useBudgetStore.getState();
    let next = months;
    for (const name of picked) {
      const c = next.flatMap((m) => m.categories).find((x) => x.name === name);
      if (c) next = setCategoryKind(next, c, { saving });
    }
    s.setBudgetMonths(bookId, next);
    if (saving) useToast.getState().show(tr('{name} now counts as saved', { name: picked[0] }), 'success');
  };
  return (
    <View style={[styles.fact, { backgroundColor: p.fill, gap: space.sm }]}>
      <Text style={[t.body, { color: p.text }]}>{tr('Saved counts only money put aside. Did any of these go to savings?')}</Text>
      <View style={styles.chips}>
        {names.map((name) => (
          <Chip key={name} variant="subtle" selected={false} label={name} onPress={() => mark([name], true)} />
        ))}
      </View>
      <Pressable onPress={() => mark(names, false)} hitSlop={8} accessibilityRole="button" style={styles.action}>
        <Text style={[t.caption, { color: p.textSecondary, fontWeight: '600' }]}>{tr('None of these')}</Text>
      </Pressable>
    </View>
  );
}

/** On Home from mid-December to mid-January: the year's review, one tap away. */
export function YearReviewNotice({ onOpen }: { onOpen: (year: number) => void }) {
  const p = usePalette();
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  const today = toDateKey(new Date());
  const [y, m, d] = today.split('-').map(Number);
  // From mid-December through January; in January the year is done and can be kept.
  const year = m === 12 && d >= 15 ? y : m === 1 ? y - 1 : null;
  const closed = m === 1;
  const key = `review:${year}`;
  const books = useBooks();
  const goals = useBudgetStore((s) => s.goals);
  const monthly = books.find((b) => b.kind !== 'trip');
  const totals = useMemo(() => (closed && monthly && year !== null ? yearReview(monthly.months, year, [], goals) : null), [closed, monthly, year, goals]);
  if (year === null || skip?.includes(key)) return null;
  const keep = async () => {
    const s = useBudgetStore.getState();
    try {
      writeYearBackup(JSON.stringify(buildBackup(s), null, 2), year);
      const months = (monthly?.months ?? []).filter((x) => x.id.startsWith(`${year}-`));
      await shareTextFile(`budget-buddy-${year}.csv`, exportYearFile(months, s.goals, s.accounts, monthly?.currencyCode ?? s.preferences.currencyCode), 'text/csv');
      useToast.getState().show(tr('A copy of {year} is kept on this phone.', { year }), 'success');
    } catch {
      useToast.getState().show(tr('The copy couldn’t be saved. Try again, or use Menu › Data › Backups.'), 'warning');
    }
  };
  const hide = () => {
    const s = useBudgetStore.getState();
    s.updateSettings({ tidySkip: withSkips(s.settings.tidySkip, [key], budgetMonthFor()) });
  };
  return (
    <View style={[styles.notice, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <Feather name="award" size={18} color={p.accent} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[t.bodyStrong, { color: p.text }]}>{closed ? tr('{year} is done', { year }) : tr('Your {year} in review', { year })}</Text>
        <Text style={[t.caption, { color: p.textSecondary }]}>
          {totals && totals.months > 0
            ? tr('You spent {spent} of {planned} and put {saved} aside. Keep a copy of the year, as it stands.', { spent: currency(totals.spent, monthly?.currencyCode ?? 'EUR'), planned: currency(totals.planned, monthly?.currencyCode ?? 'EUR'), saved: currency(totals.saved, monthly?.currencyCode ?? 'EUR') })
            : tr('What you spent and saved, your best month, your trips and goals.')}
        </Text>
        <View style={styles.actions}>
          <Pressable onPress={() => onOpen(year)} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('See your year')}</Text>
          </Pressable>
          {closed && (
            <Pressable onPress={keep} hitSlop={8} accessibilityRole="button" style={styles.action}>
              <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Keep a copy')}</Text>
            </Pressable>
          )}
          <Pressable onPress={hide} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Later')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/**
 * Goals with a line of the same name that isn't linked to them: one tap links them all, from this month on, so
 * each month's saving reaches its goal. What's in the goals already stays as it is.
 */
export function GoalLinksCard() {
  const p = usePalette();
  const books = useBooks();
  const goals = useBudgetStore((s) => s.goals);
  const skip = useBudgetStore((s) => s.settings.tidySkip);
  const monthly = books.find((b) => b.kind !== 'trip');
  const now = budgetMonthFor();
  const month = monthly?.months.find((m) => m.id === now) ?? monthly?.months.filter((m) => m.id <= now).sort((a, b) => b.id.localeCompare(a.id))[0];
  const matches = goalLineMatches(month, goals).filter((x) => !skip?.includes(`goal-link:${x.goalId}`));
  if (!monthly || !month || !matches.length) return null;
  const link = () => {
    const s = useBudgetStore.getState();
    s.setBudgetMonths(monthly.id, applyGoalLinks(monthly.months, month.id, matches));
    useToast.getState().show(trn(matches.length, '{n} goal linked', '{n} goals linked'), 'success');
  };
  const notNow = () => {
    const s = useBudgetStore.getState();
    s.updateSettings({ tidySkip: withSkips(s.settings.tidySkip, matches.map((x) => `goal-link:${x.goalId}`), budgetMonthFor()) });
  };
  return (
    <View style={[styles.notice, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <Feather name="link" size={18} color={p.accent} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[t.bodyStrong, { color: p.text }]}>{trn(matches.length, '{n} line of your budget has a goal’s name', '{n} lines of your budget have a goal’s name')}</Text>
        {matches.map((x) => (
          <Text key={`${x.categoryId}/${x.line}`} style={[t.caption, { color: p.textSecondary }]} numberOfLines={1}>
            {x.line ? `${x.category} › ${x.line}` : x.category} → {x.goal}
          </Text>
        ))}
        <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Linked, what you put in each line adds to its goal from now on. What the goals hold now stays as it is.')}</Text>
        <View style={styles.actions}>
          <Pressable onPress={link} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Link them')}</Text>
          </Pressable>
          <Pressable onPress={notNow} hitSlop={8} accessibilityRole="button" style={styles.action}>
            <Text style={[t.bodyStrong, { color: p.textSecondary }]}>{tr('Not now')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: space.lg, marginTop: space.lg, padding: space.lg, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, gap: space.md },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg, marginTop: space.lg, marginHorizontal: space.lg, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  pair: { flexDirection: 'row', gap: space.sm },
  fact: { flex: 1, borderRadius: 12, padding: space.md, gap: 2 },
  section: { gap: space.sm, paddingTop: space.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, marginTop: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { minHeight: 44, justifyContent: 'center' },
});
