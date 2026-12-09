import { addMonths, getTotalPlanned, type MonthRecord } from '../../budgetModel';

/** Days before the month's end when Home starts offering to import the next month. */
export const IMPORT_NEXT_DAYS = 5;

export const importNextKey = (monthId: string) => `import-next:${monthId}`;

/**
 * The month to import next, near the end of the month under way (`current`, with `daysLeft` days to go): the one
 * after it, while it has no plan yet. Null otherwise, or once "Not now" was chosen for it (its key in `skip`).
 */
export function importNextDue(months: MonthRecord[], current: string, daysLeft: number | null, skip: Set<string>): string | null {
  if (daysLeft === null || daysLeft > IMPORT_NEXT_DAYS) return null;
  const next = addMonths(current, 1);
  const month = months.find((m) => m.id === next);
  if (month && getTotalPlanned(month) > 0) return null;
  return skip.has(importNextKey(next)) ? null : next;
}
