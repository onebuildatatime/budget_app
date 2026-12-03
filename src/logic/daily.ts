import type { Category, MonthRecord } from '../../budgetModel';
import { addDays, daysBetween, daysLeftInPeriod, toDateKey, type Period } from './period';

export type Envelope = { category: Category; spent: number; left: number };

export type DailyPlan = {
  /** What can still be spent today without eating into later days. */
  safeToday: number;
  /** Today's share of the day-to-day money, before today's spending. */
  allowanceToday: number;
  spentToday: number;
  /** The even daily share at the start of the period, for the chart's line. */
  baseAllowance: number;
  /** Day-to-day spending for each day of the period; null for days still to come. */
  days: (number | null)[];
  todayIndex: number;
  daysLeft: number;
  /** Past days that stayed within the even daily share. */
  daysUnder: number;
  /** Day-to-day money left after bills and saving are set aside. */
  flexibleLeft: number;
  /** Money still to come off for bills and saving. */
  setAside: number;
  /** Day-to-day money expected to be left at the end, at the pace so far. */
  forecast: number;
  envelopes: Envelope[];
  bills: Envelope[];
};

/**
 * Whether a payment of `month` was planned rather than day-to-day spending: a quarter or more of its category's
 * budget, or exactly its subcategory's planned amount (rent, a transfer home, the month's big shop).
 */
export function plannedPayment(month: MonthRecord) {
  const byId = new Map(month.categories.map((c) => [c.id, c]));
  return (tx: MonthRecord['transactions'][number]) => {
    const c = byId.get(tx.categoryId);
    if (!c || c.planned <= 0) return false;
    const line = tx.subcategory ? c.subcategoryBudgets?.[tx.subcategory] : undefined;
    return tx.amount >= c.planned * 0.25 || (line !== undefined && line > 0 && Math.abs(tx.amount - line) < 0.005);
  };
}

/** Day-to-day spending for each day of `period`: what's left after bills, saving and planned payments. */
export function everydaySpending(month: MonthRecord, period: Period): { date: Date; spent: number }[] {
  const planned = plannedPayment(month);
  const fixed = new Set(month.categories.filter((c) => c.recurring || c.bucket === 'savings').map((c) => c.id));
  const total = daysBetween(period.start, period.end) + 1;
  const days = Array.from({ length: total }, (_, i) => ({ date: addDays(period.start, i), spent: 0 }));
  const index = new Map(days.map((d, i) => [toDateKey(d.date), i]));
  for (const tx of month.transactions) {
    if (tx.kind === 'income' || fixed.has(tx.categoryId) || planned(tx)) continue;
    const i = index.get(toDateKey(new Date(tx.happenedAt)));
    if (i !== undefined) days[i].spent = Math.round((days[i].spent + tx.amount) * 100) / 100;
  }
  return days;
}

/**
 * Splits a budget into fixed bills, saving and day-to-day money, and spreads what's left of the day-to-day money
 * over the remaining days. Returns null when today is outside the period.
 */
export function dailyPlan(month: MonthRecord, period: Period, today = new Date()): DailyPlan | null {
  const daysLeft = daysLeftInPeriod(period, today);
  if (daysLeft === null) return null;
  const totalDays = daysBetween(period.start, period.end) + 1;
  const todayIndex = totalDays - daysLeft;
  const todayKey = toDateKey(today);

  const expenses = month.transactions.filter((tx) => tx.kind !== 'income');
  const spentIn = (id: string) => expenses.filter((tx) => tx.categoryId === id).reduce((sum, tx) => sum + tx.amount, 0);
  const summary = (category: Category): Envelope => {
    const spent = spentIn(category.id);
    return { category, spent, left: category.planned - spent };
  };
  const isFixed = (c: Category) => c.recurring || c.bucket === 'savings';
  const bills = month.categories.filter(isFixed).map(summary);
  const envelopes = month.categories.filter((c) => !isFixed(c)).map(summary);
  const fixedIds = new Set(bills.map((b) => b.category.id));

  // A planned payment isn't day-to-day spending: a quarter or more of its envelope, or exactly its subcategory's
  // plan (rent, a transfer home, the month's big shop). It comes off the envelope money like a bill, and stays out
  // of the daily chart, so a month that starts with planned payments doesn't look like a spree.
  const planned = plannedPayment(month);
  const inEnvelopes = expenses.filter((tx) => !fixedIds.has(tx.categoryId));
  const plannedPaid = inEnvelopes.filter(planned).reduce((sum, tx) => sum + tx.amount, 0);
  // Spending that isn't a bill, saving or planned payment: anything else in an envelope or not in a category.
  const flexible = inEnvelopes.filter((tx) => !planned(tx));
  const flexibleBudget = Math.max(0, envelopes.reduce((sum, e) => sum + e.category.planned, 0) - plannedPaid);
  const flexibleSpent = flexible.reduce((sum, tx) => sum + tx.amount, 0);
  const spentOn = (key: string) => flexible.filter((tx) => toDateKey(new Date(tx.happenedAt)) === key).reduce((sum, tx) => sum + tx.amount, 0);

  const spentToday = spentOn(todayKey);
  const flexibleLeft = flexibleBudget - flexibleSpent;
  const allowanceToday = (flexibleLeft + spentToday) / daysLeft;
  const baseAllowance = flexibleBudget / totalDays;
  const days = Array.from({ length: totalDays }, (_, i) => (i <= todayIndex ? spentOn(toDateKey(addDays(period.start, i))) : null));
  const past = days.slice(0, todayIndex) as number[];
  const pace = todayIndex > 0 ? past.reduce((sum, v) => sum + v, 0) / todayIndex : baseAllowance;

  return {
    safeToday: allowanceToday - spentToday,
    allowanceToday,
    spentToday,
    baseAllowance,
    days,
    todayIndex,
    daysLeft,
    daysUnder: past.filter((v) => v <= baseAllowance).length,
    flexibleLeft,
    setAside: bills.reduce((sum, b) => sum + Math.max(b.left, 0), 0),
    forecast: flexibleLeft + spentToday - pace * daysLeft,
    envelopes,
    bills,
  };
}

/**
 * Pace on day-to-day money only. Bills, saving and planned payments (rent, a fund contribution, Christmas paid on
 * the 1st) are paid in one go, so counting them makes a month look ahead of pace when it isn't. Each category's
 * `ratio` is its day-to-day share spent, or null when it has no day-to-day money (a bill or saving category, or one
 * whose plan is all planned payments).
 */
export function everydayPace(month: MonthRecord): { spent: number; planned: number; ratio: Map<string, number | null> } {
  const planned = plannedPayment(month);
  const ratio = new Map<string, number | null>();
  let totalSpent = 0;
  let totalPlanned = 0;
  for (const c of month.categories) {
    const payments = month.transactions.filter((tx) => tx.kind !== 'income' && tx.categoryId === c.id);
    const lumps = payments.filter(planned).reduce((sum, tx) => sum + tx.amount, 0);
    const spent = payments.reduce((sum, tx) => sum + tx.amount, 0) - lumps;
    const plan = c.planned - lumps;
    // Bills by flag or by name, and a category spent exactly to plan (all paid, nothing day-to-day left), aren't pace.
    const bills = c.recurring || c.bucket === 'savings' || /recurring|fixed|bills?\b|rent\b|subscriptions?/i.test(c.name);
    const done = Math.abs(spent + lumps - c.planned) < 0.005;
    if (bills || done || plan <= 0.005) {
      ratio.set(c.id, null);
      continue;
    }
    ratio.set(c.id, spent / plan);
    totalSpent += spent;
    totalPlanned += plan;
  }
  return { spent: Math.round(totalSpent * 100) / 100, planned: Math.round(totalPlanned * 100) / 100, ratio };
}
