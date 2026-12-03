import type { MonthRecord } from '../../budgetModel';
import { sameLabel } from './sameCategory';
import { categoryIdentity } from './yearInsights';

/** The key remembering a line the user removed from a month, so it isn't carried back into it. */
export const lineKey = (monthId: string, identity: string, name: string) => `line:${monthId}:${identity}:${name.toLowerCase()}`;

/**
 * Keeps a category's lines (Rent, Insurance…) from one month to the next: from `fromMonthId` on, each month's
 * category gets the subcategories it had in each of the two months before, without a budget (a one-off line, like a
 * trip, stays behind). A month made from a file lists only
 * the lines it planned; this way the bills still show, ready for their payment. Lines the user removed (`skip`)
 * stay removed. Months that didn't change are returned as the same objects.
 */
export function carryLines(months: MonthRecord[], fromMonthId: string, skip: ReadonlySet<string> = new Set()): MonthRecord[] {
  const sorted = [...months].sort((a, b) => a.id.localeCompare(b.id));
  const next = new Map<string, MonthRecord>();
  let previous: MonthRecord | undefined;
  let older: MonthRecord | undefined;
  const has = (list: string[], s: string) => list.some((x) => x.toLowerCase() === s.toLowerCase() || sameLabel(x, s));
  for (const original of sorted) {
    let month = original;
    if (previous && older && month.id >= fromMonthId) {
      const [before, twoBack] = [previous, older];
      let changed = false;
      const categories = month.categories.map((c) => {
        const identity = categoryIdentity(c);
        const earlier = before.categories.find((x) => categoryIdentity(x) === identity);
        const earliest = twoBack.categories.find((x) => categoryIdentity(x) === identity);
        if (!earlier || !earliest) return c;
        const missing = earlier.subcategories.filter((s) => earliest.subcategories.some((x) => x.toLowerCase() === s.toLowerCase()) && !has(c.subcategories, s) && !skip.has(lineKey(month.id, identity, s)));
        if (!missing.length) return c;
        changed = true;
        return { ...c, subcategories: [...c.subcategories, ...missing] };
      });
      if (changed) month = { ...month, categories };
    }
    next.set(original.id, month);
    older = previous;
    previous = month;
  }
  return months.map((m) => next.get(m.id) ?? m);
}
