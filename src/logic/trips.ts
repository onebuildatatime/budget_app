import { createId, type Category, type MonthRecord, type Transaction } from '../../budgetModel';
import type { BudgetBook } from './books';
import { tripSpentHome, tripTotal } from './tripFund';

const r2 = (n: number) => Math.round(n * 100) / 100;
const dayCount = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;

// ---------------------------------------------------------------------------------------------------------------
// All trips, side by side

export type TripSummary = {
  id: string;
  name: string;
  start: string;
  end: string;
  days: number;
  /** What it cost, in the home currency. */
  total: number;
  /** Its budget, in the home currency. */
  budget: number;
  /** What a day of it cost, all in (tickets and stays booked ahead included). */
  perDay: number;
};

/** Every trip that has spending, newest first, in the home currency. */
export function tripSummaries(books: BudgetBook[]): TripSummary[] {
  return books
    .filter((b): b is BudgetBook & { trip: NonNullable<BudgetBook['trip']> } => b.kind === 'trip' && !!b.trip)
    .map((b) => {
      const days = Math.max(1, dayCount(b.trip.start, b.trip.end));
      const total = tripSpentHome(b, b.months);
      const ownBudget = b.months.reduce((s, m) => s + tripTotal(m), 0);
      const budget = r2(b.conversion ? ownBudget * b.conversion.rate : ownBudget);
      return { id: b.id, name: b.name, start: b.trip.start, end: b.trip.end, days, total, budget, perDay: r2(total / days) };
    })
    .filter((x) => x.total > 0)
    .sort((a, b) => b.start.localeCompare(a.start));
}

/** The trips that started in `year`. */
export const tripsInYear = (trips: TripSummary[], year: number) => trips.filter((x) => Number(x.start.slice(0, 4)) === year);

export type DayCost = { average: number; low: number; high: number; trips: number };

/**
 * What a day of your past trips cost: the average over all their days, and the cheapest and dearest trip's day.
 * Null without a finished trip.
 */
export function usualDayCost(trips: TripSummary[], today: string): DayCost | null {
  const past = trips.filter((x) => x.end < today);
  if (!past.length) return null;
  const days = past.reduce((s, x) => s + x.days, 0);
  const total = past.reduce((s, x) => s + x.total, 0);
  const perDay = past.map((x) => x.perDay);
  return { average: r2(total / days), low: Math.min(...perDay), high: Math.max(...perDay), trips: past.length };
}

// ---------------------------------------------------------------------------------------------------------------
// Paying back what others paid for you

/** A category of what others paid for you, to pay back ("Spent by others – to repay"). */
export const isRepayCategory = (c: Pick<Category, 'name'>) => /\b(spent by others|to repay|pay(ing)? back|owed?|i owe)\b/i.test(c.name);

export type Repayments = {
  category: Category;
  open: Transaction[];
  repaid: Transaction[];
  /** Still to pay back. */
  openTotal: number;
};

/** What others paid for you in these months, split into still to pay back and paid back. */
export function repayments(months: MonthRecord[]): Repayments[] {
  const out: Repayments[] = [];
  for (const m of months) {
    for (const c of m.categories) {
      if (!isRepayCategory(c)) continue;
      const payments = m.transactions.filter((x) => x.kind !== 'income' && x.categoryId === c.id && x.amount > 0);
      if (!payments.length) continue;
      const open = payments.filter((x) => !x.repaidAt);
      out.push({ category: c, open, repaid: payments.filter((x) => !!x.repaidAt), openTotal: r2(open.reduce((s, x) => s + x.amount, 0)) });
    }
  }
  return out;
}

/** Marks a payment paid back on `day` (YYYY-MM-DD), or not paid back with `day` null. */
export const markRepaid = (months: MonthRecord[], transactionId: string, day: string | null): MonthRecord[] =>
  months.map((m) =>
    m.transactions.some((x) => x.id === transactionId)
      ? {
          ...m,
          transactions: m.transactions.map((x) => {
            if (x.id !== transactionId) return x;
            const next = { ...x };
            if (day) next.repaidAt = day;
            else delete next.repaidAt;
            return next;
          }),
          updatedAt: Date.now(),
        }
      : m,
  );

// ---------------------------------------------------------------------------------------------------------------
// A trip that cost more than its goal held

const TRAVEL = /\b(trips?|travel|holidays?|vacations?|getaways?)\b/i;

/**
 * Records what a trip spent beyond its goal as a payment in the monthly budget's month: in its travel category
 * ("Africa Trip", "Travel Fund") when it has one, else in a new "Trips" category. The month then shows what the
 * trip really cost it. Null when the month isn't there.
 */
export function addTripExtra(
  months: MonthRecord[],
  monthId: string,
  extra: { amount: number; tripName: string; day: string; label: string; newCategory: string },
): MonthRecord[] | null {
  const month = months.find((m) => m.id === monthId);
  if (!month || extra.amount <= 0) return null;
  let category = month.categories.find((c) => TRAVEL.test(c.name));
  let categories = month.categories;
  if (!category) {
    category = { id: createId('cat'), name: extra.newCategory, planned: 0, subcategories: [], bucket: 'wants', themeId: month.categories[0]?.themeId ?? 'citrus', recurring: false } as Category;
    categories = [...categories, category];
  }
  const payment: Transaction = {
    id: createId('txn'),
    kind: 'expense',
    categoryId: category.id,
    amount: r2(extra.amount),
    note: extra.label,
    happenedAt: `${extra.day}T12:00:00.000Z`,
    recurring: false,
  };
  return months.map((m) => (m.id === monthId ? { ...m, categories, transactions: [...m.transactions, payment], updatedAt: Date.now() } : m));
}
