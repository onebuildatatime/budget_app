import type { Goal, MonthRecord } from '../../budgetModel';
import { isOver, isSavingsCategory } from './over';
import { lineTrips, type TripSummary } from './trips';
import { yearMonths } from './yearInsights';
import { categoryGroups } from './sameCategory';

const r2 = (n: number) => Math.round(n * 100) / 100;
const TRAVEL = /\b(trips?|travel|getaways?|holidays?|vacations?|escapes?)\b/i;

export type YearReview = {
  year: number;
  months: number;
  spent: number;
  planned: number;
  saved: number;
  /** The month with the most left, and the one most over its plan. */
  bestMonth: { monthId: string; by: number } | null;
  hardestMonth: { monthId: string; by: number } | null;
  /** Where the money went, biggest first (savings left out). */
  biggest: { name: string; spent: number }[];
  /** Categories that went over most often, with how many months. */
  oftenOver: { name: string; months: number }[];
  trips: { count: number; spent: number; putAside: number };
  goals: { name: string; saved: number; target: number; done: boolean }[];
};

/**
 * Money put aside for trips in the monthly budget during `year`: payments in travel lines or categories ("Travel
 * Fund", "India trip fund", "Future Getaways") that aren't part of a trip kept in the month.
 */
export function putAsideForTrips(months: MonthRecord[], year: number, choices: Record<string, boolean> = {}): number {
  const onTrips = new Set(lineTrips(months, choices).flatMap((x) => x.paymentIds ?? []));
  let sum = 0;
  for (const m of months) {
    if (Number(m.id.slice(0, 4)) !== year) continue;
    for (const x of m.transactions) {
      if (x.kind === 'income' || onTrips.has(x.id)) continue;
      const c = m.categories.find((c) => c.id === x.categoryId);
      if (c && (TRAVEL.test(x.subcategory ?? '') || TRAVEL.test(c.name))) sum += x.amount;
    }
  }
  return r2(sum);
}

/** A year in a few plain facts: spent and saved, best and hardest month, where it went, trips and goals. */
export function yearReview(months: MonthRecord[], year: number, trips: TripSummary[], goals: Goal[], choices: Record<string, boolean> = {}): YearReview {
  const ym = yearMonths(months, year).filter((m) => m.exists && (m.spent > 0 || m.planned > 0));
  const inYear = months.filter((m) => Number(m.id.slice(0, 4)) === year);
  const diffs = ym.filter((m) => m.planned > 0).map((m) => ({ monthId: m.monthId, by: r2(m.planned - m.spent) }));
  const best = [...diffs].sort((a, b) => b.by - a.by)[0];
  const hardest = [...diffs].sort((a, b) => a.by - b.by)[0];
  const byName = new Map<string, { name: string; spent: number; over: number }>();
  // A category renamed along the year is counted as one, under its latest name.
  const groups = categoryGroups(inYear);
  for (const m of [...inYear].sort((a, b) => a.id.localeCompare(b.id))) {
    for (const c of m.categories) {
      if (isSavingsCategory(c)) continue;
      const spent = m.transactions.filter((x) => x.kind !== 'income' && x.categoryId === c.id).reduce((s, x) => s + x.amount, 0);
      const k = groups.get(c.id) ?? c.id;
      const row = byName.get(k) ?? { name: c.name, spent: 0, over: 0 };
      row.name = c.name;
      row.spent += spent;
      if (c.planned > 0 && isOver(spent, c.planned)) row.over += 1;
      byName.set(k, row);
    }
  }
  const rows = [...byName.values()];
  const yearTrips = trips.filter((x) => Number(x.start.slice(0, 4)) === year);
  return {
    year,
    months: ym.length,
    spent: r2(ym.reduce((s, m) => s + m.spent, 0)),
    planned: r2(ym.reduce((s, m) => s + m.planned, 0)),
    saved: r2(ym.reduce((s, m) => s + m.saved, 0)),
    bestMonth: best && best.by > 0 ? best : null,
    hardestMonth: hardest && hardest.by < 0 ? { monthId: hardest.monthId, by: -hardest.by } : null,
    biggest: rows.filter((r) => r.spent > 0).sort((a, b) => b.spent - a.spent).slice(0, 5).map((r) => ({ name: r.name, spent: r2(r.spent) })),
    oftenOver: rows.filter((r) => r.over >= 2).sort((a, b) => b.over - a.over).slice(0, 3).map((r) => ({ name: r.name, months: r.over })),
    trips: { count: yearTrips.length, spent: r2(yearTrips.reduce((s, x) => s + x.total, 0)), putAside: putAsideForTrips(months, year, choices) },
    goals: goals.map((g) => ({ name: g.name, saved: g.saved, target: g.target, done: g.target > 0 && g.saved >= g.target })),
  };
}
