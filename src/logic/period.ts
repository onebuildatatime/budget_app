import { getDaysInMonth, parseMonthId } from '../../budgetModel';
import type { TripDates } from './books';
import { appLocale } from './locale';

const DAY = 24 * 60 * 60 * 1000;

export const toDateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const fromDateKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

export const isoForDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).toISOString();

export const sameDay = (a: Date, b: Date) => toDateKey(a) === toDateKey(b);

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

export const daysBetween = (a: Date, b: Date) =>
  Math.round((fromDateKey(toDateKey(b)).getTime() - fromDateKey(toDateKey(a)).getTime()) / DAY);

/** The date span a budget period covers: a calendar month, or a trip's dates. */
export type Period = { start: Date; end: Date };

let startDay = 1;

/**
 * The day a budget month starts (payday). With 23, "December" runs from 23 November to 22 December. Set from the
 * settings when they load or change.
 */
export const setMonthStartDay = (day: number) => {
  startDay = Number.isInteger(day) && day >= 1 && day <= 28 ? day : 1;
};
export const getMonthStartDay = () => startDay;

/** The budget month a date belongs to: the next calendar month once the start day has passed. */
export function budgetMonthFor(date = new Date()): string {
  const shifted = startDay > 1 && date.getDate() >= startDay ? new Date(date.getFullYear(), date.getMonth() + 1, 1, 12) : date;
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`;
}

export function monthPeriod(monthId: string): Period {
  const first = parseMonthId(monthId);
  if (startDay > 1) {
    return {
      start: new Date(first.getFullYear(), first.getMonth() - 1, startDay, 12),
      end: new Date(first.getFullYear(), first.getMonth(), startDay - 1, 12),
    };
  }
  return {
    start: new Date(first.getFullYear(), first.getMonth(), 1, 12),
    end: new Date(first.getFullYear(), first.getMonth(), getDaysInMonth(monthId), 12),
  };
}

/**
 * The start day the history suggests: for recent months whose payments begin in the month before, the usual day
 * they begin. Null when months start on the 1st.
 */
export function suggestedStartDay(months: { id: string; transactions: { happenedAt: string }[] }[]): number | null {
  const days = [...months]
    .sort((a, b) => b.id.localeCompare(a.id))
    .slice(0, 6)
    .map((m) => {
      const first = m.transactions.map((t) => new Date(t.happenedAt)).filter((d) => budgetMonthKey(d) < m.id).map((d) => d.getDate());
      return first.length >= 2 ? Math.min(...first) : null;
    })
    .filter((d): d is number => d !== null && d >= 15 && d <= 28)
    .sort((a, b) => a - b);
  if (days.length < 2) return null;
  return days[Math.floor(days.length / 2)];
}
const budgetMonthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export const tripPeriod = (trip: TripDates): Period => ({ start: fromDateKey(trip.start), end: fromDateKey(trip.end) });

export const clampToPeriod = (d: Date, p: Period) =>
  d < p.start ? p.start : d > p.end ? p.end : d;

/** Days remaining including today, or null if today is outside the period. */
export function daysLeftInPeriod(p: Period, today = new Date()): number | null {
  const t = fromDateKey(toDateKey(today));
  if (t < p.start || t > p.end) return null;
  return daysBetween(t, p.end) + 1;
}

export function formatTripRange(trip: TripDates, locale = appLocale()) {
  const start = fromDateKey(trip.start);
  const end = fromDateKey(trip.end);
  const sameYear = start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const endLabel = end.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
  return `${startLabel} – ${endLabel}`;
}

export const tripLength = (trip: TripDates) => daysBetween(fromDateKey(trip.start), fromDateKey(trip.end)) + 1;
