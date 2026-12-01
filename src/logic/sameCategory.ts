import type { Category, MonthRecord } from '../../budgetModel';

/**
 * Whether two categories are the same thing under different names: "Recurring" and "Fixed and Recurring",
 * "Household" and "Shared household and living", or a yearly file's `family-support` and a worksheet's
 * "Family Support". Used when merging budgets and to find duplicates already in a month.
 */

const STOP = new Set(['and', 'the', 'of', 'for', 'my', 'a', 'other', 'misc', 'miscellaneous', 'expenses', 'costs']);

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .split(/[^a-zÀ-ɏ]+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));

const subs = (c: Pick<Category, 'subcategories'>) => new Set(c.subcategories.map((s) => words(s).join(' ')).filter(Boolean));

type Comparable = Pick<Category, 'name' | 'subcategories'> & { key?: string };

const sameWords = (a: string[], b: string[]) => a.length > 0 && a.length === b.length && a.every((w) => b.includes(w));
const within = (small: string[], big: string[]) => small.length > 0 && small.join('').length >= 4 && small.every((w) => big.includes(w));

/** 0 when unrelated; 45 or more when they look like the same category (100 is certain). */
export function categoryLikeness(a: Comparable, b: Comparable): number {
  if (a.key && b.key) return a.key === b.key ? 100 : 0;
  const an = words(a.name);
  const bn = words(b.name);
  const names = [an, ...(a.key ? [words(a.key)] : [])];
  const others = [bn, ...(b.key ? [words(b.key)] : [])];
  let score = 0;
  for (const x of names) {
    for (const y of others) {
      if (sameWords(x, y)) score = Math.max(score, 90);
      else if (within(x, y) || within(y, x)) score = Math.max(score, 70);
      else if (x[0] && x[0] === y[0] && x[0].length >= 5) score = Math.max(score, 50);
    }
  }
  const as = subs(a);
  const bs = subs(b);
  const shared = [...as].filter((s) => bs.has(s)).length;
  const smaller = Math.min(as.size, bs.size);
  const subsAlike = shared >= 2 || (shared >= 1 && smaller > 0 && shared / smaller >= 0.5);
  if (subsAlike) score = score > 0 ? Math.min(100, score + 20) : 45;
  return score;
}

export const LIKE = 45;

/** The category in `categories` that is most like `c`, if any is alike enough. */
export function matchingCategory<T extends Comparable>(categories: T[], c: Comparable): T | undefined {
  let best: T | undefined;
  let bestScore = LIKE - 1;
  for (const x of categories) {
    const score = categoryLikeness(x, c);
    if (score > bestScore) {
      best = x;
      bestScore = score;
    }
  }
  return best;
}

export type DuplicatePair = { keep: Category; drop: Category; score: number };

/**
 * Categories in one month that look like the same thing. The one to keep is the one that carries history (a key
 * from a yearly file), else the one with more payments.
 */
export function duplicateCategories(month: Pick<MonthRecord, 'categories' | 'transactions'>): DuplicatePair[] {
  const count = (c: Category) => month.transactions.filter((tx) => tx.categoryId === c.id).length;
  const candidates: DuplicatePair[] = [];
  const cats = month.categories;
  for (let i = 0; i < cats.length; i += 1) {
    for (let j = i + 1; j < cats.length; j += 1) {
      const score = categoryLikeness(cats[i], cats[j]);
      if (score < LIKE) continue;
      const [a, b] = [cats[i], cats[j]];
      const aFirst = a.key && !b.key ? true : b.key && !a.key ? false : count(a) >= count(b);
      candidates.push(aFirst ? { keep: a, drop: b, score } : { keep: b, drop: a, score });
    }
  }
  // Each category in one pair at most, surest first.
  const used = new Set<string>();
  return candidates
    .sort((x, y) => y.score - x.score)
    .filter((pair) => {
      if (used.has(pair.keep.id) || used.has(pair.drop.id)) return false;
      used.add(pair.keep.id);
      used.add(pair.drop.id);
      return true;
    });
}

/**
 * Folds `dropId` into `keepId`: its payments move over, subcategories are joined, and the budget is the larger of
 * the two (both were plans for the same thing, so adding them up would count it twice).
 */
export function combineCategories<M extends Pick<MonthRecord, 'categories' | 'transactions'>>(month: M, keepId: string, dropId: string): M {
  const keep = month.categories.find((c) => c.id === keepId);
  const drop = month.categories.find((c) => c.id === dropId);
  if (!keep || !drop || keep.id === drop.id) return month;
  const subcategories = [...keep.subcategories];
  for (const s of drop.subcategories) if (!subcategories.some((x) => x.toLowerCase() === s.toLowerCase())) subcategories.push(s);
  const budgets: Record<string, number> = { ...(keep.subcategoryBudgets ?? {}) };
  for (const [name, amount] of Object.entries(drop.subcategoryBudgets ?? {})) {
    const existing = Object.keys(budgets).find((x) => x.toLowerCase() === name.toLowerCase()) ?? name;
    budgets[existing] = Math.max(budgets[existing] ?? 0, amount);
  }
  const merged: Category = {
    ...keep,
    planned: Math.max(keep.planned, drop.planned),
    subcategories,
    subcategoryBudgets: budgets,
    ...(keep.goalId || drop.goalId ? { goalId: keep.goalId ?? drop.goalId } : {}),
  };
  const canonicalSub = (s?: string) => (s ? subcategories.find((x) => x.toLowerCase() === s.toLowerCase()) ?? s : s);
  return {
    ...month,
    categories: month.categories.filter((c) => c.id !== drop.id).map((c) => (c.id === keep.id ? merged : c)),
    transactions: month.transactions.map((tx) =>
      tx.categoryId === drop.id ? { ...tx, categoryId: keep.id, ...(tx.subcategory ? { subcategory: canonicalSub(tx.subcategory) } : {}) } : tx,
    ),
  };
}
