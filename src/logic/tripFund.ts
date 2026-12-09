import { getTotalPlanned, type Goal, type MonthRecord } from '../../budgetModel';
import type { BudgetBook } from './books';
import { fundLeft } from './goals';

const r2 = (n: number) => Math.round(n * 100) / 100;

/** What a trip spent, in its own currency: every payment in it (refunds taken off), not income. */
export const tripSpentOwn = (months: MonthRecord[]) =>
  r2(months.reduce((sum, m) => sum + m.transactions.filter((x) => x.kind !== 'income').reduce((s, x) => s + x.amount, 0), 0));

/**
 * A trip's spending in the goal's money. Goals are kept in the home currency; a trip abroad with a conversion
 * (1 trip unit = `rate` home units) is converted, one in the home currency is taken as it is.
 */
export const tripSpentHome = (book: Pick<BudgetBook, 'conversion'>, months: MonthRecord[]) => {
  const own = tripSpentOwn(months);
  return book.conversion ? r2(own * book.conversion.rate) : own;
};

export type GoalTrip = { id: string; name: string; spent: number };

/** The trips paid from `goalId`, with what each spent (in the goal's money). `books` with their real months. */
export const tripsPaidFrom = (goalId: string, books: BudgetBook[]): GoalTrip[] =>
  books
    .filter((b) => b.kind === 'trip' && b.goalId === goalId)
    .map((b) => ({ id: b.id, name: b.name, spent: tripSpentHome(b, b.months) }));

/** What's left in a goal: saved, less what was paid from it directly and what its trips spent. */
export const goalLeft = (goal: Goal, books: BudgetBook[]) =>
  r2(fundLeft(goal) - tripsPaidFrom(goal.id, books).reduce((s, x) => s + x.spent, 0));

/**
 * A trip's whole budget: its total (a trip sheet's "Trip Budget", the wizard's total), or what its categories plan
 * when that's more. A trip sheet often plans only some categories of a bigger total.
 */
export const tripTotal = (month: MonthRecord) => Math.max(Number(month.monthlyLimit) || 0, getTotalPlanned(month));
