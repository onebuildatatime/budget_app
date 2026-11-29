import {
  addMonths,
  buildIsoDateForMonth,
  compareMonthIds,
  copiedCategory,
  copiedTransaction,
  createId,
  type Goal,
  type MonthRecord,
} from '../../budgetModel';
import { keepOpenGoalLinks } from './goals';

/**
 * Copies a month's income and categories (new ids) and, optionally, its recurring transactions. With `goals`,
 * links to goals that are reached or deleted are dropped.
 */
export function copyMonth(source: MonthRecord, targetId: string, withRecurring = true, goals?: Goal[]): MonthRecord {
  const idMap = new Map<string, string>();
  const categories = source.categories.map((c) => {
    const id = createId('cat');
    idMap.set(c.id, id);
    return { ...copiedCategory(goals ? keepOpenGoalLinks(c, goals) : c), id };
  });
  const transactions = withRecurring
    ? source.transactions
        .filter((t) => t.recurring)
        .map((t) => ({
          ...copiedTransaction(t),
          id: createId('txn'),
          categoryId: idMap.get(t.categoryId) ?? t.categoryId,
          happenedAt: buildIsoDateForMonth(targetId, new Date(t.happenedAt).getDate()),
        }))
    : [];
  return {
    id: targetId,
    currencyCode: source.currencyCode,
    monthlyLimit: source.monthlyLimit,
    categories,
    transactions,
    updatedAt: Date.now(),
  };
}

/**
 * Creates the current month only when the immediately preceding month has a plan. A month planned ahead gets
 * the previous month's repeating payments once it begins; they're matched to its categories by name.
 */
export function rollForward(
  months: MonthRecord[],
  currentMonthId: string,
  goals?: Goal[],
): { months: MonthRecord[]; created: MonthRecord[] } | null {
  const planned = months.find((m) => m.id === currentMonthId);
  if (planned?.recurringPending) {
    const previous = months.find((m) => m.id === addMonths(currentMonthId, -1));
    const byName = new Map(planned.categories.map((c) => [c.name.toLowerCase(), c.id]));
    const names = new Map(previous?.categories.map((c) => [c.id, c.name.toLowerCase()]) ?? []);
    const repeats = (previous?.transactions ?? [])
      .filter((t) => t.recurring && (t.kind === 'income' || byName.has(names.get(t.categoryId) ?? '')))
      .map((t) => ({
        ...copiedTransaction(t),
        id: createId('txn'),
        categoryId: t.kind === 'income' ? t.categoryId : byName.get(names.get(t.categoryId)!)!,
        happenedAt: buildIsoDateForMonth(currentMonthId, new Date(t.happenedAt).getDate()),
      }));
    const { recurringPending: _done, ...rest } = planned;
    const updated = { ...rest, transactions: [...planned.transactions, ...repeats], updatedAt: Date.now() };
    return { months: months.map((m) => (m.id === currentMonthId ? updated : m)), created: [{ ...updated, transactions: repeats }] };
  }
  if (planned) return null;
  const earlier = months
    .filter((m) => compareMonthIds(m.id, currentMonthId) < 0 && m.categories.length > 0)
    .sort((a, b) => compareMonthIds(a.id, b.id));
  const previous = earlier[earlier.length - 1];
  if (!previous) return null;
  if (addMonths(previous.id, 1) !== currentMonthId) return null;
  const created = [copyMonth(previous, currentMonthId, true, goals)];
  return { months: [...months, ...created].sort((a, b) => compareMonthIds(a.id, b.id)), created };
}
