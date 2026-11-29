import { compareMonthIds, transactionLabel, type Category, type MonthRecord } from '../../budgetModel';
import { categoryIdentity } from './yearInsights';

/**
 * Smart help learned from the budget's own history: which category a note usually goes to, what a category usually
 * takes in a month, and where this month's spending is heading.
 */

/** A note as a lookup key: lower case, letters only ("Emirdag!" and "emirdag" are the same). */
export const noteKey = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export type Learned = Map<string, { identity: string; subcategory?: string; count: number; share: number }>;

/** For every note seen before, the category (and subcategory) it went to most often. */
export function learnCategories(months: MonthRecord[]): Learned {
  const seen = new Map<string, Map<string, { identity: string; subcategory?: string; count: number }>>();
  for (const month of months) {
    const byId = new Map(month.categories.map((c) => [c.id, c]));
    for (const tx of month.transactions) {
      if (tx.kind === 'income') continue;
      const category = byId.get(tx.categoryId);
      if (!category) continue;
      for (const text of new Set([tx.note, transactionLabel(tx)])) {
        const key = noteKey(text ?? '');
        if (key.length < 2) continue;
        const identity = categoryIdentity(category);
        const slot = `${identity}|${(tx.subcategory ?? '').toLowerCase()}`;
        const options = seen.get(key) ?? new Map();
        const option = options.get(slot) ?? { identity, ...(tx.subcategory ? { subcategory: tx.subcategory } : {}), count: 0 };
        option.count += 1;
        options.set(slot, option);
        seen.set(key, options);
      }
    }
  }
  const learned: Learned = new Map();
  for (const [key, options] of seen) {
    const all = [...options.values()];
    const total = all.reduce((sum, o) => sum + o.count, 0);
    const best = all.sort((a, b) => b.count - a.count)[0];
    learned.set(key, { ...best, share: best.count / total });
  }
  return learned;
}

export type Suggestion = { categoryId: string; subcategory?: string; count: number; sure: boolean };

/**
 * The category a note probably belongs to in this month: an exact match first, else the most used note that starts
 * with what was typed. "Sure" when it went there at least twice and most of the time.
 */
export function suggestCategory(note: string, month: MonthRecord, learned: Learned): Suggestion | null {
  const key = noteKey(note);
  if (key.length < 3) return null;
  let found = learned.get(key);
  if (!found) {
    let best: { identity: string; subcategory?: string; count: number; share: number } | undefined;
    for (const [k, v] of learned) if (k.startsWith(key) && (!best || v.count > best.count)) best = v;
    found = best;
  }
  if (!found) return null;
  const category = month.categories.find((c) => categoryIdentity(c) === found!.identity);
  if (!category) return null;
  const subcategory = found.subcategory && category.subcategories.find((s) => s.toLowerCase() === found!.subcategory!.toLowerCase());
  return { categoryId: category.id, ...(subcategory ? { subcategory } : {}), count: found.count, sure: found.count >= 2 && found.share >= 0.7 };
}

const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const round = (n: number) => Math.round(n);

export type Usual = { typical: number; months: number; over: number; under: number };

/**
 * What a category usually takes in a month: the median of its last `count` months before `beforeMonthId` that had it,
 * with how often it went over or stayed well under its budget.
 */
export function usualSpending(months: MonthRecord[], category: Pick<Category, 'name'> & Partial<Pick<Category, 'key'>>, beforeMonthId: string, count = 6): Usual | null {
  const identity = categoryIdentity(category as Category);
  const history = [...months]
    .filter((m) => compareMonthIds(m.id, beforeMonthId) < 0)
    .sort((a, b) => compareMonthIds(b.id, a.id))
    .map((m) => {
      const c = m.categories.find((x) => categoryIdentity(x) === identity);
      if (!c) return null;
      const spent = m.transactions.filter((tx) => tx.kind !== 'income' && tx.categoryId === c.id).reduce((sum, tx) => sum + tx.amount, 0);
      return { spent, planned: c.planned };
    })
    .filter((x): x is { spent: number; planned: number } => x !== null)
    .slice(0, count);
  if (history.length < 2) return null;
  return {
    typical: round(median(history.map((h) => h.spent))),
    months: history.length,
    over: history.filter((h) => h.planned > 0 && h.spent > h.planned * 1.05).length,
    under: history.filter((h) => h.planned > 0 && h.spent < h.planned * 0.5).length,
  };
}

/**
 * Where a category ends the month at its current pace, once enough of the month has passed to tell.
 * Null early in the month, or when nothing is spent.
 */
export function paceForecast(spent: number, planned: number, progress: number | null): { projected: number; over: number } | null {
  if (progress === null || progress < 0.25 || progress >= 1 || spent <= 0 || planned <= 0) return null;
  const projected = spent / progress;
  return { projected: round(projected), over: round(projected - planned) };
}
