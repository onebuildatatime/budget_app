import type { MonthRecord } from '../../budgetModel';
import type { CategoryYear } from './yearInsights';
import { daysLeftInPeriod, monthPeriod } from './period';
import { isOver, isSavingsCategory } from './over';

/** The facts behind a month's one-line story: what's left, what's over, and how it compares with last month. */
export function monthStory(month: MonthRecord, previous: MonthRecord | undefined, today = new Date()) {
  const expenses = (m: MonthRecord) => m.transactions.filter((x) => x.kind !== 'income');
  const spent = expenses(month).reduce((s, x) => s + x.amount, 0);
  const planned = month.categories.reduce((s, c) => s + c.planned, 0);
  const period = monthPeriod(month.id);
  const daysLeft = daysLeftInPeriod(period, today);
  const over = month.categories
    .filter((c) => !isSavingsCategory(c))
    .map((c) => ({ name: c.name, by: expenses(month).filter((x) => x.categoryId === c.id).reduce((s, x) => s + x.amount, 0) - c.planned, planned: c.planned }))
    .filter((c) => isOver(c.by + c.planned, c.planned))
    .sort((a, b) => b.by - a.by)
    .map(({ name, by }) => ({ name, by }));
  // Last month by the same day of its period, while this month is under way.
  let vsLast: number | null = null;
  if (previous && daysLeft !== null) {
    const day = Math.floor((today.getTime() - period.start.getTime()) / 86400000);
    const start = monthPeriod(previous.id).start.getTime();
    const before = expenses(previous)
      .filter((x) => Math.floor((new Date(x.happenedAt).getTime() - start) / 86400000) <= day)
      .reduce((s, x) => s + x.amount, 0);
    vsLast = spent - before;
  }
  return { spent, planned, left: planned - spent, daysLeft, over, vsLast };
}

/** The facts behind a year's one-line story: over or under budget so far, and the categories that made it so. */
export function yearStory(categories: CategoryYear[]) {
  const gap = categories.reduce((s, c) => s + c.spentPlanned - c.plannedToDate, 0);
  const drivers = categories
    .map((c) => ({ name: c.name, by: c.spentPlanned - c.plannedToDate, over: isOver(c.spentPlanned, c.plannedToDate) }))
    .filter((c) => (gap > 0 ? c.over : c.by < 0))
    .sort((a, b) => (gap > 0 ? b.by - a.by : a.by - b.by))
    .slice(0, 2)
    .map(({ name, by }) => ({ name, by }));
  return { gap, drivers };
}
