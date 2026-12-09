import type { MonthRecord } from '../../budgetModel';
import { categoryLikeness, categoryWithSubcategory, combineCategories, duplicatePayments, sameLabel } from './sameCategory';

/**
 * Tidies a month:
 * - folds a category into its twin (same name, or a yearly category and an alike one from a sheet), each payment
 *   going to the category that has its subcategory;
 * - removes a payment counted twice when the copy is in another category, or came from a sheet next to the
 *   yearly file's own (two identical coffees on one day stay: they may be real);
 * - drops a subcategory nothing uses that only repeats another in the same category, or that only held a copy.
 * `skip` holds the keys of changes the user turned down, which are never made again.
 *
 * In `sure` mode only what can't be wrong happens: the same imported row twice is removed, and a line repeated in
 * other capitals is joined. Everything else is a guess from resemblance, and is offered for review (`items`) instead.
 */
export type TidyItem =
  | { key: string; kind: 'combine'; keep: string; drop: string }
  | { key: string; kind: 'duplicate'; label: string; amount: number; date: string; category: string }
  | { key: string; kind: 'line'; line: string; category: string };
export type TidyReport = { month: MonthRecord; combined: number; removed: number; pruned: number; keys: string[]; items: TidyItem[] };
export type TidyMode = 'all' | 'sure';

const SURE = 70;

export function tidyMonth(input: MonthRecord, skip: ReadonlySet<string> = new Set(), mode: TidyMode = 'all'): TidyReport {
  let month = input;
  const items: TidyItem[] = [];
  const sure = mode === 'sure';
  let combined = 0;
  let removed = 0;
  let pruned = 0;
  const keys: string[] = [];

  // 1. Twins.
  for (let again = !sure; again; ) {
    again = false;
    const cats = month.categories;
    outer: for (let i = 0; i < cats.length; i += 1) {
      for (let j = i + 1; j < cats.length; j += 1) {
        const [a, b] = [cats[i], cats[j]];
        const sameName = a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
        if (a.key && b.key) continue;
        if (!sameName && !(a.key || b.key)) continue;
        if (categoryLikeness(a, b) < SURE) continue;
        const keep = a.key ? a : b.key ? b : a;
        const drop = keep === a ? b : a;
        const key = `cat:${drop.id}`;
        if (skip.has(key)) continue;
        // Payments whose subcategory lives in a third category go there first.
        const others = month.categories.filter((c) => c.id !== drop.id && c.id !== keep.id);
        month = {
          ...month,
          transactions: month.transactions.map((tx) => {
            if (tx.categoryId !== drop.id || keep.subcategories.some((s) => sameLabel(s, tx.subcategory))) return tx;
            const home = categoryWithSubcategory(others, tx.subcategory);
            return home ? { ...tx, categoryId: home.id } : tx;
          }),
        };
        month = combineCategories(month, keep.id, drop.id);
        combined += 1;
        keys.push(key);
        items.push({ key, kind: 'combine', keep: keep.name, drop: drop.name });
        again = true;
        break outer;
      }
    }
  }

  // 2. Payments counted twice.
  const byId = new Map(month.transactions.map((tx) => [tx.id, tx]));
  const copies = duplicatePayments(month).filter((copy) => {
    if (skip.has(`tx:${copy.id}`)) return false;
    // The same imported row twice is sure; anything else only looks alike.
    if (copy.importId && month.transactions.some((x) => x.id !== copy.id && x.importId === copy.importId)) return true;
    if (sure) return false;
    const twin = month.transactions.find((x) => x.id !== copy.id && byId.has(x.id) && x.amount === copy.amount && x.happenedAt.slice(0, 10) === copy.happenedAt.slice(0, 10));
    return !!twin && (twin.categoryId !== copy.categoryId || (!!twin.importId && !copy.importId));
  });
  // A copy that sat in the wrong category leaves its subcategory there behind.
  const strays = new Set(
    copies
      .filter((copy) => copy.subcategory && month.transactions.some((x) => x.id !== copy.id && x.categoryId !== copy.categoryId && x.amount === copy.amount && sameLabel(x.subcategory, copy.subcategory)))
      .map((copy) => `${copy.categoryId}|${copy.subcategory!.toLowerCase()}`),
  );
  if (copies.length) {
    const gone = new Set(copies.map((tx) => tx.id));
    month = { ...month, transactions: month.transactions.filter((tx) => !gone.has(tx.id)) };
    removed = copies.length;
    keys.push(...copies.map((tx) => `tx:${tx.id}`));
    const names = new Map(input.categories.map((c) => [c.id, c.name]));
    for (const tx of copies) {
      items.push({ key: `tx:${tx.id}`, kind: 'duplicate', label: tx.subcategory || tx.note || '', amount: tx.amount, date: tx.happenedAt.slice(0, 10), category: names.get(tx.categoryId) ?? '' });
    }
  }

  // 3. Subcategories that only repeat another and hold no payments.
  const used = new Set(month.transactions.map((tx) => `${tx.categoryId}|${(tx.subcategory ?? '').toLowerCase()}`));
  month = {
    ...month,
    categories: month.categories.map((c) => {
      const kept = c.subcategories.filter((s) => {
        // The same name twice in other capitals ("Miscellaneous", "miscellaneous"): the first one stays.
        if (c.subcategories.findIndex((x) => x.toLowerCase() === s.toLowerCase()) < c.subcategories.indexOf(s)) {
          if (skip.has(`sub:${c.id}:${s}`)) return true;
          pruned += 1;
          keys.push(`sub:${c.id}:${s}`);
          return false;
        }
        if (sure || used.has(`${c.id}|${s.toLowerCase()}`)) return true;
        const key = `sub:${c.id}:${s.toLowerCase()}`;
        if (skip.has(key)) return true;
        // Only within the category ("Basicfit Gym Membership" next to "Gym"): the same name in two categories can be
        // on purpose (groceries for the house and for yourself).
        const twin = c.subcategories.some((x, k) => x !== s && sameLabel(x, s) && (used.has(`${c.id}|${x.toLowerCase()}`) || k < c.subcategories.indexOf(s)));
        if (!twin && !strays.has(`${c.id}|${s.toLowerCase()}`)) return true;
        pruned += 1;
        keys.push(key);
        items.push({ key, kind: 'line', line: s, category: c.name });
        return false;
      });
      if (kept.length === c.subcategories.length) return c;
      const budgets = Object.fromEntries(Object.entries(c.subcategoryBudgets ?? {}).filter(([name]) => kept.includes(name)));
      return { ...c, subcategories: kept, subcategoryBudgets: budgets };
    }),
  };

  // Payments follow their subcategory's spelling, so none falls outside the list.
  if (pruned) {
    const cats = new Map(month.categories.map((c) => [c.id, c]));
    month = {
      ...month,
      transactions: month.transactions.map((tx) => {
        const c = cats.get(tx.categoryId);
        if (!tx.subcategory || !c || c.subcategories.includes(tx.subcategory)) return tx;
        const name = c.subcategories.find((x) => x.toLowerCase() === tx.subcategory!.toLowerCase());
        return name ? { ...tx, subcategory: name } : tx;
      }),
    };
  }

  return { month: combined || removed || pruned ? month : input, combined, removed, pruned, keys, items };
}

/** What the tidy-up would still change in a month after its sure fixes, for the user to approve one by one. */
export function tidySuggestions(month: MonthRecord, skip: ReadonlySet<string>): TidyItem[] {
  return tidyMonth(month, skip, 'all').items;
}

/** Makes one suggested change, leaving the month's other suggestions as they are. */
export function applyTidyItem(month: MonthRecord, key: string, skip: ReadonlySet<string>): MonthRecord {
  const others = tidySuggestions(month, skip).map((item) => item.key).filter((k) => k !== key);
  return tidyMonth(month, new Set([...skip, ...others]), 'all').month;
}
