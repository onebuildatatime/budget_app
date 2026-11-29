import { addMonths, compareMonthIds, getTotalPlanned, getTotalSpent, type Goal, type MonthRecord } from '../../budgetModel';
import { goalIdFor } from './goals';
import { copyMonth } from './rollover';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type YearMonth = {
  monthId: string;
  /** Whether the month has a plan or spending; months without one are shown as gaps. */
  exists: boolean;
  planned: number;
  spent: number;
  /** Money put aside: spending in savings categories, or anything paying into a goal. */
  saved: number;
  /** What linked categories and subcategories paid into goals. */
  toGoals: number;
};

/** Month ids from `from` to `to`, both included. */
export const monthRange = (from: string, to: string): string[] => {
  const ids: string[] = [];
  for (let id = from; compareMonthIds(id, to) <= 0 && ids.length < 600; id = addMonths(id, 1)) ids.push(id);
  return ids;
};

/** The twelve months of a year, January first. */
export const yearMonths = (months: MonthRecord[], year: number): YearMonth[] => rangeMonths(months, monthRange(`${year}-01`, `${year}-12`));

/** Totals for each of the given months, in order; months without a plan or spending are gaps. */
export function rangeMonths(months: MonthRecord[], ids: string[]): YearMonth[] {
  return ids.map((monthId) => {
    const month = months.find((m) => m.id === monthId);
    if (!month) return { monthId, exists: false, planned: 0, spent: 0, saved: 0, toGoals: 0 };
    const savings = new Set(month.categories.filter((c) => c.bucket === 'savings').map((c) => c.id));
    let saved = 0;
    let toGoals = 0;
    for (const tx of month.transactions) {
      if (tx.kind === 'income') continue;
      const toGoal = !!goalIdFor(month.categories.find((c) => c.id === tx.categoryId), tx);
      if (savings.has(tx.categoryId) || toGoal) saved += tx.amount;
      if (toGoal) toGoals += tx.amount;
    }
    return {
      monthId,
      exists: month.categories.length > 0 || month.transactions.length > 0,
      planned: round2(getTotalPlanned(month)),
      spent: round2(getTotalSpent(month)),
      saved: round2(saved),
      toGoals: round2(toGoals),
    };
  });
}

export type YearPatterns = {
  /** Average spending over months that have any; only with two months or more. */
  average?: number;
  biggest?: { monthId: string; spent: number };
  /** Day of the week with the most spending (0 = Sunday) and its share of all spending. */
  busiestWeekday?: { day: number; share: number };
  overBudgetMonths: number;
  topCategories: { name: string; spent: number }[];
  /** Categories spending noticeably more in the last three months than before. */
  rising: { name: string; recent: number; before: number; percent: number }[];
};

/** Things worth noticing about a year: averages, peaks, the busiest weekday and categories on the rise. */
export const yearPatterns = (months: MonthRecord[], year: number): YearPatterns => patternsFor(months, monthRange(`${year}-01`, `${year}-12`));

/** The same patterns over any run of months, such as the last twelve. */
export function patternsFor(months: MonthRecord[], ids: string[]): YearPatterns {
  const wanted = new Set(ids);
  const inYear = months.filter((m) => wanted.has(m.id)).sort((a, b) => compareMonthIds(a.id, b.id));
  const withSpending = inYear.filter((m) => getTotalSpent(m) > 0);
  const totals = withSpending.map((m) => ({ monthId: m.id, spent: round2(getTotalSpent(m)) }));
  const weekdays = Array(7).fill(0) as number[];
  const spendingDays = new Set<string>();
  const byCategory = new Map<string, number[]>();
  withSpending.forEach((m, index) => {
    const names = new Map(m.categories.map((c) => [c.id, c.name]));
    for (const tx of m.transactions) {
      if (tx.kind === 'income') continue;
      weekdays[new Date(tx.happenedAt).getDay()] += tx.amount;
      spendingDays.add(tx.happenedAt.slice(0, 10));
      const name = names.get(tx.categoryId);
      if (!name) continue;
      const row = byCategory.get(name) ?? Array(withSpending.length).fill(0);
      row[index] += tx.amount;
      byCategory.set(name, row);
    }
  });
  const all = weekdays.reduce((a, b) => a + b, 0);
  const busiest = weekdays.indexOf(Math.max(...weekdays));
  const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
  const rising =
    withSpending.length >= 4
      ? [...byCategory]
          .map(([name, row]) => ({ name, recent: round2(avg(row.slice(-3))), before: round2(avg(row.slice(0, -3))) }))
          .filter((r) => r.before > 0 && r.recent > r.before * 1.2 && r.recent - r.before >= 10)
          .map((r) => ({ ...r, percent: Math.round(((r.recent - r.before) / r.before) * 100) }))
          .sort((a, b) => b.percent - a.percent)
          .slice(0, 3)
      : [];
  return {
    average: totals.length >= 2 ? round2(avg(totals.map((t) => t.spent))) : undefined,
    biggest: totals.length >= 2 ? totals.reduce((a, b) => (b.spent > a.spent ? b : a)) : undefined,
    // Imports often date a whole month's lines on one day, so a weekday only counts with spending spread out.
    busiestWeekday: all > 0 && spendingDays.size >= 14 ? { day: busiest, share: weekdays[busiest] / all } : undefined,
    overBudgetMonths: inYear.filter((m) => getTotalPlanned(m) > 0 && getTotalSpent(m) > getTotalPlanned(m) + 0.005).length,
    topCategories: [...byCategory]
      .map(([name, row]) => ({ name, spent: round2(row.reduce((a, b) => a + b, 0)) }))
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 5),
    rising,
  };
}

/**
 * Plans ahead from one month: each of the next `count` months that doesn't exist yet, or is still empty, gets
 * a copy of its plan (categories, subcategories, budgets, goal links). Months already in use are left alone.
 * Repeating payments are added when each month begins, not now.
 */
export function planAhead(months: MonthRecord[], sourceId: string, count: number, goals: Goal[]): { months: MonthRecord[]; created: string[] } {
  const source = months.find((m) => m.id === sourceId);
  if (!source || source.categories.length === 0) return { months, created: [] };
  const created: string[] = [];
  let next = months;
  for (const id of monthRange(addMonths(sourceId, 1), addMonths(sourceId, count))) {
    const existing = next.find((m) => m.id === id);
    if (existing && (existing.categories.length > 0 || existing.transactions.length > 0)) continue;
    const copy = { ...copyMonth(source, id, false, goals), recurringPending: true };
    next = [...next.filter((m) => m.id !== id), copy];
    created.push(id);
  }
  return { months: [...next].sort((a, b) => compareMonthIds(a.id, b.id)), created };
}
