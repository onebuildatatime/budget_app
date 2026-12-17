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
  /** A trip kept as a line of a monthly budget: that line's category. */
  from?: string;
  /** For a trip kept in a month: its payments. */
  paymentIds?: string[];
};

/**
 * Every trip that has spending, newest first, in the home currency: trip budgets, and, with `lineChoices`, trips
 * kept as lines of the monthly budget (see `lineTrips`).
 */
export function tripSummaries(books: BudgetBook[], lineChoices?: Record<string, boolean>): TripSummary[] {
  const lines = lineChoices ? books.filter((b) => b.kind !== 'trip').flatMap((b) => lineTrips(b.months, lineChoices)) : [];
  return [...lines, ...books
    .filter((b): b is BudgetBook & { trip: NonNullable<BudgetBook['trip']> } => b.kind === 'trip' && !!b.trip)
    .map((b) => {
      const days = Math.max(1, dayCount(b.trip.start, b.trip.end));
      const total = tripSpentHome(b, b.months);
      const ownBudget = b.months.reduce((s, m) => s + tripTotal(m), 0);
      const budget = r2(b.conversion ? ownBudget * b.conversion.rate : ownBudget);
      return { id: b.id, name: b.name, start: b.trip.start, end: b.trip.end, days, total, budget, perDay: r2(total / days) };
    })
    .filter((x) => x.total > 0)]
    .sort((a, b) => b.start.localeCompare(a.start));
}

// ---------------------------------------------------------------------------------------------------------------
// Trips kept as lines of a monthly budget ("SPA Getaway" in Planned Expenses)

const TRIP_LINE = /\b(trips?|getaways?|escapes?|vacations?|holidays?|weekend away)\b/i;
/** A line saving for trips ("India trip fund", "Travel Fund") is not a trip. */
const FUND_LINE = /\b(funds?|savings?|pot)\b/i;
/** Money moved aside ("Moved to pocket for next getaway") isn't spent on the trip. */
const MOVED = /\bmoved to\b|\bto (my |the )?pocket\b|\btransfer(red)? to\b/i;

export const lineKey = (line: string) => line.trim().toLowerCase();
/** Whether a monthly line is a trip: its name says so, unless you chose otherwise in `choices`. */
export const isTripLine = (line: string, choices: Record<string, boolean> = {}) =>
  choices[lineKey(line)] ?? (TRIP_LINE.test(line) && !FUND_LINE.test(line));

/** Something only bought away from home: getting there, staying, seeing. */
const OUTING = /\b(trains?|tickets?|sncb|nmbs|flixbus|bus|tram|metro|taxi|uber|bolt|parking|fuel|petrol|hotel|airbnb|hostel|booking|vacations?|trips?|souvenirs?|museum|entrance|tour|excursion)\b/i;
/** A day out kept under a place's name ("Monschau Christmas Market"): several payments in a day or two, one of them for getting there or a souvenir. */
const isOuting = (run: { x: Transaction }[]) =>
  run.length >= 4 &&
  gapDays(run[0].x.happenedAt.slice(0, 10), run.at(-1)!.x.happenedAt.slice(0, 10)) <= 2 &&
  run.some((p) => OUTING.test(p.x.note ?? ''));

const firstWord = (s: string) => lineKey(s).split(/[\s:,-]+/)[0] ?? '';
const day = (x: Transaction) => x.happenedAt.slice(0, 10);
const gapDays = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/**
 * Trips kept as lines of a monthly budget. A line is one when `isTripLine` says so; lines of the same category
 * starting with the same word, paid within a few days of it ("Bulskampveld" beside "Bulskampveld Trip …"), join
 * it. Its days are the last run of payments close together; what was paid earlier was booked ahead.
 */
export function lineTrips(months: MonthRecord[], choices: Record<string, boolean> = {}): TripSummary[] {
  type Pay = { x: Transaction; category: string; line: string; month: MonthRecord };
  const pays: Pay[] = months.flatMap((m) =>
    m.transactions
      .filter((x) => x.kind !== 'income' && x.subcategory && x.amount !== 0 && !MOVED.test(x.note ?? ''))
      .map((x) => ({ x, category: m.categories.find((c) => c.id === x.categoryId)?.name ?? '', line: x.subcategory!, month: m })),
  );
  const groups = new Map<string, Pay[]>();
  for (const pay of pays) {
    // Every line you haven't taken out of Trips: one not named like a trip can still be a day out (`isOuting`).
    if (choices[lineKey(pay.line)] === false || (!isTripLine(pay.line, choices) && FUND_LINE.test(pay.line))) continue;
    const k = `${lineKey(pay.category)}/${lineKey(pay.line)}`;
    groups.set(k, [...(groups.get(k) ?? []), pay]);
  }
  const out: TripSummary[] = [];
  const used = new Set<Transaction>();
  for (const [k, group] of groups) {
    // The same line in far-apart months is a new trip each time.
    const sorted = [...group].sort((a, b) => day(a.x).localeCompare(day(b.x)));
    const runs: Pay[][] = [];
    for (const pay of sorted) {
      const run = runs.at(-1);
      if (run && gapDays(day(run.at(-1)!.x), day(pay.x)) <= 20) run.push(pay);
      else runs.push([pay]);
    }
    const named = isTripLine(group[0].line, choices);
    for (const run of runs) {
      // Only paid on the 1st: money put aside for trips ("Future Getaways" €50 a month), not a trip.
      if (run.every((p) => day(p.x).endsWith('-01'))) continue;
      if (!named && !isOuting(run)) continue;
      const days = run.map((p) => day(p.x));
      let end = days.at(-1)!;
      let start = end;
      for (let i = days.length - 2; i >= 0 && gapDays(days[i], start) <= 2; i--) start = days[i];
      // Kin lines: same category, same first word, paid around the trip.
      const head = firstWord(run[0].line);
      const kin = head.length >= 4
        ? pays.filter((p) => !run.includes(p) && !isTripLine(p.line, choices) && choices[lineKey(p.line)] !== false && lineKey(p.category) === lineKey(run[0].category) && firstWord(p.line) === head && gapDays(day(p.x), start) <= 3 && gapDays(end, day(p.x)) <= 3)
        : [];
      const all = [...run, ...kin].filter((p) => !used.has(p.x));
      all.forEach((p) => used.add(p.x));
      for (const p of kin) {
        if (day(p.x) < start) start = day(p.x);
        if (day(p.x) > end) end = day(p.x);
      }
      const total = r2(all.reduce((s, p) => s + p.x.amount, 0));
      if (total <= 0) continue;
      const budgetMonths = new Set(all.map((p) => p.month));
      const budget = r2([...budgetMonths].reduce((s, m) => {
        const c = m.categories.find((c) => lineKey(c.name) === lineKey(run[0].category));
        const own = Object.entries(c?.subcategoryBudgets ?? {}).find(([n]) => lineKey(n) === lineKey(run[0].line))?.[1];
        return s + (own ?? 0);
      }, 0));
      const n = Math.max(1, gapDays(start, end) + 1);
      out.push({ id: `line:${k}:${start}`, name: run[0].line, start, end, days: n, total, budget, perDay: r2(total / n), from: run[0].category, paymentIds: all.map((p) => p.x.id) });
    }
  }
  return out;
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
export const isRepayCategory = (c: Pick<Category, 'name' | 'repay'>) => c.repay ?? /\b(spent by others|to repay|pay(ing)? back|owed?|i owe)\b/i.test(c.name);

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

// ---------------------------------------------------------------------------------------------------------------
// Where a trip's money went

export type TripPart = 'food' | 'travel' | 'stay' | 'do' | 'bought' | 'papers' | 'other';
export type TripPayment = { id: string; label: string; amount: number; day: string };

/** Read from what each payment was for: its note first, then its line, then its category; food is checked first ("coffee during train change"). */
const PARTS: [Exclude<TripPart, 'other'>, RegExp][] = [
  ['food', /\b(lunch|dinner|breakfast|brunch|coffee|espresso|caf[eé]|sushi|sausages?|gl[uü]e?h?wein|gluewine|wine|beers?|drinks?|food|restaurants?|snacks?|eat(ing)?|pizza|burgers?|ice cream|groceries|bakery|waffles?|fries|tea|soup|sandwich(es)?|oranges?|fruits?|bread|sweets?|dessert|chocolate|meal|kebab|noodles|pasta|rice|wok)\b/i],
  ['travel', /\b(trains?|sncb|nmbs|eurostar|flixbus|bus|tram|metro|taxi|uber|bolt|parking|fuel|petrol|diesel|flights?|plane|airline|ryanair|transport|car rent(al)?|tolls?|vacations?|tours?|excursions?|ferry)\b/i],
  ['stay', /\b(hotels?|airbnb|hostel|booking|accommodation|lodge|home\/rent)\b/i],
  ['do', /\b(thermes?|spa|sauna|massage|wellness|museums?|entrance|zoo|park|concert|show|cinema|activit(y|ies))\b/i],
  ['papers', /\b(visas?|insurance|vaccin(e|ation)s?|passport|esta|etias)\b/i],
  ['bought', /\b(souvenirs?|socks|cups?|gifts?|shopping|clothes|jeans|shop|presents?|decathlon|slippers|sandals?|sandles|raincoat)\b/i],
];

export function tripPart(note: string, line?: string, category?: string): TripPart {
  for (const text of [note, line ?? '', category ?? '']) {
    const hit = PARTS.find(([, re]) => re.test(text));
    if (hit) return hit[0];
  }
  return 'other';
}

/** A trip's payments, in the home currency: its own budget's, or, for one kept in a month, its line's. */
export function tripPayments(trip: TripSummary, books: BudgetBook[]): (TripPayment & { part: TripPart })[] {
  const out: (TripPayment & { part: TripPart })[] = [];
  const add = (x: Transaction, m: MonthRecord, rate: number) => {
    const category = m.categories.find((c) => c.id === x.categoryId)?.name;
    out.push({ id: x.id, label: x.note?.trim() || x.subcategory || category || '', amount: r2(x.amount * rate), day: day(x), part: tripPart(x.note ?? '', x.subcategory, category) });
  };
  if (trip.paymentIds) {
    const ids = new Set(trip.paymentIds);
    for (const b of books) if (b.kind !== 'trip') for (const m of b.months) for (const x of m.transactions) if (ids.has(x.id)) add(x, m, 1);
  } else {
    const book = books.find((b) => b.id === trip.id);
    const rate = book?.conversion?.rate ?? 1;
    for (const m of book?.months ?? []) for (const x of m.transactions) if (x.kind !== 'income' && x.amount > 0) add(x, m, rate);
  }
  return out.sort((a, b) => b.amount - a.amount);
}

/** The payments by part, biggest part first. */
export function tripParts(payments: (TripPayment & { part: TripPart })[]): { part: TripPart; total: number; payments: TripPayment[] }[] {
  const by = new Map<TripPart, TripPayment[]>();
  for (const x of payments) by.set(x.part, [...(by.get(x.part) ?? []), x]);
  return [...by].map(([part, list]) => ({ part, total: r2(list.reduce((s, x) => s + x.amount, 0)), payments: list })).sort((a, b) => b.total - a.total);
}

/** Lines putting money aside for day trips ("Montly Day trips"), or for longer ones ("Future Getaways/Long trips"). */
const DAY_POT = /\bday[\s-]*trips?\b|\bdays? out\b/i;
const LONG_POT = /\b(getaways?|long trips?|holidays?|vacations?|travel fund)\b/i;

/**
 * What the trip's month put aside for trips like it: a day trip against the month's day-trip line, a longer one
 * against its getaways line. Null when the month has no such line.
 */
export function setAsideFor(trip: TripSummary, books: BudgetBook[]): { line: string; amount: number } | null {
  if (!trip.from) return null;
  const month = books.find((b) => b.kind !== 'trip')?.months.find((m) => m.id === trip.start.slice(0, 7));
  if (!month) return null;
  const pot = trip.days <= 1 ? DAY_POT : LONG_POT;
  const onTrip = new Set(trip.paymentIds ?? []);
  const paid = month.transactions.filter((x) => x.kind !== 'income' && x.subcategory && pot.test(x.subcategory) && !onTrip.has(x.id));
  if (!paid.length) return null;
  return { line: paid[0].subcategory!, amount: r2(paid.reduce((s, x) => s + x.amount, 0)) };
}
