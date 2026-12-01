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

  // Spending that isn't a bill or saving: anything in an envelope or not in a category.
  const flexible = expenses.filter((tx) => !fixedIds.has(tx.categoryId));
  const flexibleBudget = envelopes.reduce((sum, e) => sum + e.category.planned, 0);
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
