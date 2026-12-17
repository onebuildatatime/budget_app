import { currency, getMonthLabel, getTotalPlanned, getTotalSpent } from '../../budgetModel';
import type { BudgetBook } from './books';
import { budgetMonthFor, daysLeftInPeriod, monthPeriod } from './period';

/** What the Home Screen widget shows, ready to display: the widget only lays it out. */
export type WidgetSnapshot = {
  title: string;
  left: string;
  /** "of €3,297", or how much over. */
  detail: string;
  /** "14 days left". */
  caption: string;
  /** Spent against the plan, 0 to 1. */
  ratio: number;
  over: boolean;
  updatedAt: string;
};

export const WIDGET_GROUP = 'group.com.rahulkumar.budgetbuddy';
export const WIDGET_FILE = 'widget.json';

/** This month of the monthly budget, in words the widget shows. Null when the month has no plan. */
export function widgetSnapshot(
  books: BudgetBook[],
  words: { left: (amount: string) => string; over: (amount: string) => string; of: (amount: string) => string; days: (n: number) => string; lastDay: string },
  locale: string,
  today = new Date(),
): WidgetSnapshot | null {
  const book = books.find((b) => b.kind !== 'trip');
  const id = budgetMonthFor(today);
  const month = book?.months.find((m) => m.id === id);
  if (!book || !month) return null;
  const planned = getTotalPlanned(month);
  if (planned <= 0) return null;
  const spent = getTotalSpent(month);
  const left = planned - spent;
  const code = month.currencyCode || book.currencyCode;
  const money = (n: number) => currency(Math.round(n), code);
  const days = daysLeftInPeriod(monthPeriod(id), today);
  return {
    title: getMonthLabel(id, locale).replace(/\s+\d{4}$/, ''),
    left: left >= 0 ? words.left(money(left)) : words.over(money(-left)),
    detail: words.of(money(planned)),
    caption: days === null || days <= 1 ? words.lastDay : words.days(days),
    ratio: Math.min(1, Math.max(0, spent / planned)),
    over: left < 0,
    updatedAt: today.toISOString(),
  };
}
