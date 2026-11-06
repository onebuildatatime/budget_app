import {
  addMonths,
  buildIsoDateForMonth,
  compareMonthIds,
  createId,
  type MonthRecord,
} from '../../budgetModel';

/** Copies a month's income and categories (new ids) and, optionally, its recurring transactions. */
export function copyMonth(source: MonthRecord, targetId: string, withRecurring = true): MonthRecord {
  const idMap = new Map<string, string>();
  const categories = source.categories.map((c) => {
    const id = createId('cat');
    idMap.set(c.id, id);
    return { ...c, id };
  });
  const transactions = withRecurring
    ? source.transactions
        .filter((t) => t.recurring)
        .map((t) => ({
          ...t,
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
 * Creates the current month only when the immediately preceding month has a plan.
 */
export function rollForward(
  months: MonthRecord[],
  currentMonthId: string,
): { months: MonthRecord[]; created: MonthRecord[] } | null {
  if (months.some((m) => m.id === currentMonthId)) return null;
  const earlier = months
    .filter((m) => compareMonthIds(m.id, currentMonthId) < 0 && m.categories.length > 0)
    .sort((a, b) => compareMonthIds(a.id, b.id));
  const previous = earlier[earlier.length - 1];
  if (!previous) return null;
  if (addMonths(previous.id, 1) !== currentMonthId) return null;
  const created = [copyMonth(previous, currentMonthId)];
  return { months: [...months, ...created].sort((a, b) => compareMonthIds(a.id, b.id)), created };
}
