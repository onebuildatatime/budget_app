import type { Goal, MonthRecord, Transaction } from '../../budgetModel';
import { applyGoalContribution } from './goals';

/**
 * Takes back one saved change to a payment in `monthId`: `before` is how it was (none for a new payment), `after`
 * how it was saved (none for a deleted one). Only that payment changes back, with what it added to or took from a
 * goal; anything else done since stays.
 */
export function revertPayment(months: MonthRecord[], goals: Goal[], monthId: string, before?: Transaction, after?: Transaction) {
  const month = months.find((m) => m.id === monthId);
  if (!month || (!before && !after)) return { months, goals };
  const has = (id: string) => month.transactions.some((x) => x.id === id);
  let transactions = month.transactions;
  if (after && before) transactions = transactions.map((x) => (x.id === after.id ? before : x));
  else if (after) transactions = transactions.filter((x) => x.id !== after.id);
  else if (before && !has(before.id)) transactions = [...transactions, before];
  if (transactions === month.transactions) return { months, goals };
  return {
    months: months.map((m) => (m.id === monthId ? { ...m, transactions, updatedAt: Date.now() } : m)),
    goals: applyGoalContribution(goals, month.categories, after, before),
  };
}
