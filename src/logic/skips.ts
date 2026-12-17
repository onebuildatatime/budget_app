import { addMonths } from '../../budgetModel';

/** Far more than ever needed; only guards against a list growing without end. */
const MAX = 5000;

/**
 * Your "Not now" and "Keep" choices with new ones added. Choices about a month (a key with its YYYY-MM) more than
 * a year before `current` are dropped, since nothing asks about those months any more; every other choice stays,
 * so a card you dismissed never comes back because the list filled up.
 */
export function withSkips(skip: string[] | undefined, keys: string[], current: string): string[] {
  const oldest = addMonths(current, -13);
  const kept = [...(skip ?? []), ...keys].filter((k, i, all) => {
    if (all.indexOf(k) !== i) return false;
    const month = k.match(/\b(\d{4}-\d{2})\b/)?.[1];
    return !month || month >= oldest;
  });
  return kept.slice(-MAX);
}
