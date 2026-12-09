import { getTotalPlanned, getTotalSpent, transactionLabel, type Category, type MonthRecord } from '../../budgetModel';
import { isBillsCategory } from './bills';
import { isOver, isSavingsCategory } from './over';

const r2 = (n: number) => Math.round(n * 100) / 100;
const key = (s: string) => s.trim().toLowerCase();
const identity = (c: Category) => (c.key ? `#${c.key}` : key(c.name));
const spentIn = (m: MonthRecord, c: Category, line?: string) =>
  m.transactions
    .filter((x) => x.kind !== 'income' && x.categoryId === c.id && (line === undefined || key(x.subcategory ?? '') === key(line)))
    .reduce((s, x) => s + x.amount, 0);

// ---------------------------------------------------------------------------------------------------------------
// Bills still to come

export type BillToCome = { category: string; categoryId: string; line: string; amount: number };

/**
 * The bills paid last month that have no payment yet this month, in bills categories: what's still to come off the
 * month. Each is this month's budget for the bill when it has one, else what was paid last month.
 */
export function billsToCome(month: MonthRecord, previous: MonthRecord | undefined): BillToCome[] {
  if (!previous) return [];
  const out: BillToCome[] = [];
  for (const c of month.categories) {
    if (!isBillsCategory(c)) continue;
    const was = previous.categories.find((x) => identity(x) === identity(c)) ?? previous.categories.find((x) => key(x.name) === key(c.name));
    if (!was) continue;
    for (const line of was.subcategories) {
      const paidBefore = spentIn(previous, was, line);
      if (paidBefore <= 0) continue;
      if (spentIn(month, c, line) > 0) continue;
      const own = Object.entries(c.subcategoryBudgets ?? {}).find(([k]) => key(k) === key(line))?.[1];
      out.push({ category: c.name, categoryId: c.id, line, amount: r2(own && own > 0 ? own : paidBefore) });
    }
  }
  return out.sort((a, b) => b.amount - a.amount);
}

// ---------------------------------------------------------------------------------------------------------------
// Month wrap-up

export type MonthWrap = {
  spent: number;
  planned: number;
  /** Categories that went clearly over, most over first (savings above plan aren't over). */
  over: { name: string; by: number }[];
  /** Categories with a good part of their budget left, most left first. */
  under: { name: string; by: number }[];
  /** Put into savings categories. */
  saved: number;
};

/** A finished month in a few numbers: spent against plan, what went over or under, and what was saved. */
export function monthWrap(month: MonthRecord): MonthWrap {
  const rows = month.categories.map((c) => ({ c, spent: spentIn(month, c) }));
  return {
    spent: r2(getTotalSpent(month)),
    planned: r2(getTotalPlanned(month)),
    over: rows
      .filter((r) => r.c.planned > 0 && isOver(r.spent, r.c.planned) && !isSavingsCategory(r.c))
      .map((r) => ({ name: r.c.name, by: r2(r.spent - r.c.planned) }))
      .sort((a, b) => b.by - a.by),
    under: rows
      .filter((r) => r.c.planned > 0 && !isSavingsCategory(r.c) && r.c.planned - r.spent >= Math.max(10, r.c.planned * 0.2))
      .map((r) => ({ name: r.c.name, by: r2(r.c.planned - r.spent) }))
      .sort((a, b) => b.by - a.by),
    saved: r2(rows.filter((r) => isSavingsCategory(r.c)).reduce((s, r) => s + r.spent, 0)),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Trips

export type TripInsights = {
  days: number;
  /** Paid before the trip started (flights, visa, stays booked ahead), during it, and after it. */
  before: number;
  during: number;
  after: number;
  /** What a day of the trip cost, on average (only what was paid during it). */
  perDay: number;
  /** The budget per day, for the whole trip. */
  budgetPerDay: number;
  biggestDay: { date: string; amount: number } | null;
  biggestPayment: { label: string; amount: number } | null;
  /** Categories by what they cost, with their share of the trip. */
  categories: { name: string; spent: number; share: number }[];
  total: number;
  budget: number;
};

/** What a trip cost and how: before, during and after it, per day, its biggest day, payment and categories. */
export function tripInsights(months: MonthRecord[], dates: { start: string; end: string }, budget: number): TripInsights {
  const days = Math.round((Date.parse(dates.end) - Date.parse(dates.start)) / 86400000) + 1;
  const payments = months.flatMap((m) => m.transactions.filter((x) => x.kind !== 'income').map((x) => ({ x, m })));
  let before = 0;
  let during = 0;
  let after = 0;
  const byDay = new Map<string, number>();
  for (const { x } of payments) {
    const day = x.happenedAt.slice(0, 10);
    if (day < dates.start) before += x.amount;
    else if (day > dates.end) after += x.amount;
    else {
      during += x.amount;
      byDay.set(day, (byDay.get(day) ?? 0) + x.amount);
    }
  }
  const total = before + during + after;
  const top = [...byDay].sort((a, b) => b[1] - a[1])[0];
  const big = [...payments].sort((a, b) => b.x.amount - a.x.amount)[0];
  const byCategory = new Map<string, number>();
  for (const { x, m } of payments) {
    const name = m.categories.find((c) => c.id === x.categoryId)?.name ?? '';
    if (name) byCategory.set(name, (byCategory.get(name) ?? 0) + x.amount);
  }
  return {
    days,
    before: r2(before),
    during: r2(during),
    after: r2(after),
    perDay: r2(days > 0 ? during / days : 0),
    budgetPerDay: r2(days > 0 ? budget / days : 0),
    biggestDay: top ? { date: top[0], amount: r2(top[1]) } : null,
    biggestPayment: big && big.x.amount > 0 ? { label: transactionLabel(big.x) || big.x.subcategory || '', amount: r2(big.x.amount) } : null,
    categories: [...byCategory]
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([name, spent]) => ({ name, spent: r2(spent), share: total > 0 ? spent / total : 0 })),
    total: r2(total),
    budget: r2(budget),
  };
}
