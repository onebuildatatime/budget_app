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
const within = (small: string[], big: string[]) => small.length > 0 && small.join('').length >= 3 && small.every((w) => big.includes(w));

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
 * Folds `dropId` into `keepId`: its payments move over and subcategories are joined. For a duplicate the budget
 * is the larger of the two (both planned the same thing); for two different categories put together, the sum.
 */
export type CombineBudgets = 'larger' | 'sum';
export function combineCategories<M extends Pick<MonthRecord, 'categories' | 'transactions'>>(month: M, keepId: string, dropId: string, budgets_: CombineBudgets = 'larger'): M {
  const keep = month.categories.find((c) => c.id === keepId);
  const drop = month.categories.find((c) => c.id === dropId);
  if (!keep || !drop || keep.id === drop.id) return month;
  const subcategories = [...keep.subcategories];
  for (const s of drop.subcategories) if (!subcategories.some((x) => x.toLowerCase() === s.toLowerCase() || sameLabel(x, s))) subcategories.push(s);
  const budgets: Record<string, number> = { ...(keep.subcategoryBudgets ?? {}) };
  for (const [name, amount] of Object.entries(drop.subcategoryBudgets ?? {})) {
    const existing = subcategories.find((x) => x.toLowerCase() === name.toLowerCase()) ?? subcategories.find((x) => sameLabel(x, name)) ?? name;
    budgets[existing] = budgets_ === 'sum' ? Math.round(((budgets[existing] ?? 0) + amount) * 100) / 100 : Math.max(budgets[existing] ?? 0, amount);
  }
  const merged: Category = {
    ...keep,
    planned: budgets_ === 'sum' ? Math.round((keep.planned + drop.planned) * 100) / 100 : Math.max(keep.planned, drop.planned),
    subcategories,
    subcategoryBudgets: budgets,
    ...(keep.goalId || drop.goalId ? { goalId: keep.goalId ?? drop.goalId } : {}),
  };
  const canonicalSub = (s?: string) => (s ? subcategories.find((x) => x.toLowerCase() === s.toLowerCase()) ?? subcategories.find((x) => sameLabel(x, s)) ?? s : s);
  return {
    ...month,
    categories: month.categories.filter((c) => c.id !== drop.id).map((c) => (c.id === keep.id ? merged : c)),
    transactions: month.transactions.map((tx) =>
      tx.categoryId === drop.id ? { ...tx, categoryId: keep.id, ...(tx.subcategory ? { subcategory: canonicalSub(tx.subcategory) } : {}) } : tx,
    ),
  };
}

/** "Future Getaways/Long trips" and "Future getaways" alike; "Haircut" and "Haircuts" the same. */
export function sameLabel(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  // Plain words like "Miscellaneous" or "Other" are ignored when comparing names, so compare them as they are too.
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return true;
  const x = words(a);
  const y = words(b);
  return sameWords(x, y) || within(x, y) || within(y, x);
}

/** The category that already has a subcategory like `subcategory` (so a mixed sheet category's payment lands where it belongs). */
export function categoryWithSubcategory<T extends Pick<Category, 'subcategories'>>(categories: T[], subcategory?: string): T | undefined {
  if (!subcategory) return undefined;
  const exact = categories.filter((c) => c.subcategories.some((s) => sameWords(words(s), words(subcategory))));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return undefined;
  const near = categories.filter((c) => c.subcategories.some((s) => sameLabel(s, subcategory)));
  return near.length === 1 ? near[0] : undefined;
}

type Payment = MonthRecord['transactions'][number];
const labels = (tx: Payment) => [tx.subcategory, tx.note].filter((x): x is string => !!x && x.trim().length > 0);

/** The same payment twice: same day and amount, and the same subcategory or note (in any category). */
export function samePayment(a: Payment, b: Payment): boolean {
  if (a.id === b.id || (a.kind ?? 'expense') !== (b.kind ?? 'expense')) return false;
  if (a.importId && b.importId) return a.importId === b.importId;
  if (a.happenedAt.slice(0, 10) !== b.happenedAt.slice(0, 10) || Math.abs(a.amount - b.amount) >= 0.005) return false;
  if (a.categoryId === b.categoryId && (!labels(a).length || !labels(b).length)) return true;
  return labels(a).some((x) => labels(b).some((y) => sameLabel(x, y)));
}

/**
 * Payments in a month that look counted twice, as the copy to remove. The one kept is the one from a yearly file
 * (it has an import id), else the one whose category has its subcategory.
 */
export function duplicatePayments(month: Pick<MonthRecord, 'categories' | 'transactions'>): Payment[] {
  const txs = month.transactions;
  const fits = (tx: Payment) => !!month.categories.find((c) => c.id === tx.categoryId)?.subcategories.some((s) => sameWords(words(s), words(tx.subcategory ?? '')));
  const rank = (tx: Payment) => (tx.importId ? 2 : 0) + (fits(tx) ? 1 : 0);
  const removed = new Set<string>();
  for (let i = 0; i < txs.length; i += 1) {
    for (let j = i + 1; j < txs.length; j += 1) {
      if (removed.has(txs[i].id) || removed.has(txs[j].id) || !samePayment(txs[i], txs[j])) continue;
      removed.add(rank(txs[i]) >= rank(txs[j]) ? txs[j].id : txs[i].id);
    }
  }
  return txs.filter((tx) => removed.has(tx.id));
}

const identityOf = (c: Pick<Category, 'key' | 'name'>) => (c.key ? `#${c.key}` : c.name.trim().toLowerCase());

/**
 * Applies a combine made in one month to every other month, so history and year comparisons see one category:
 * where both exist they are combined, and where only the dropped one exists it takes the kept one's name and key.
 */
export function combineInAllMonths<M extends MonthRecord>(months: M[], keep: Category, drop: Category, exceptMonthId: string, budgets: CombineBudgets = 'larger'): { months: M[]; changed: number } {
  const keepId = identityOf(keep);
  const dropId = identityOf(drop);
  if (keepId === dropId) return { months, changed: 0 };
  let changed = 0;
  const next = months.map((m) => {
    if (m.id === exceptMonthId) return m;
    const d = m.categories.find((c) => identityOf(c) === dropId);
    if (!d) return m;
    const k = m.categories.find((c) => identityOf(c) === keepId);
    changed += 1;
    if (k) {
      const combined = combineCategories(m, k.id, d.id, budgets);
      return { ...combined, categories: combined.categories.map((c) => (c.id === k.id ? { ...c, name: keep.name } : c)), updatedAt: Date.now() };
    }
    const renamed: Category = { ...d, name: keep.name, bucket: keep.bucket, themeId: keep.themeId, ...(keep.key ? { key: keep.key } : {}) };
    if (!keep.key) delete renamed.key;
    return { ...m, categories: m.categories.map((c) => (c.id === d.id ? renamed : c)), updatedAt: Date.now() };
  });
  return { months: next, changed };
}

/** A category's identity made from its name, the way yearly files write it ("Health & Wellness" → health-wellness). */
export const keyFromName = (name: string) =>
  name.trim().toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'category';

/**
 * Gives every category without a key one, so it can be followed across months whatever it's called that month:
 * the key of the alike category in the nearest earlier month ("Fixed and Recurring" follows last month's
 * "Recurring"; same name, same lines or one name inside the other), or else one made from its own name. Names are
 * never changed. Months that change are new objects; the rest are returned as they were.
 */
export function linkCategoryKeys(months: MonthRecord[]): MonthRecord[] {
  if (!months.some((m) => m.categories.some((c) => !c.key))) return months;
  const order = [...months].sort((a, b) => a.id.localeCompare(b.id));
  const done = new Map<string, MonthRecord>();
  let earlier: MonthRecord | undefined;
  for (const month of order) {
    let next = month;
    if (month.categories.some((c) => !c.key)) {
      const used = new Set(month.categories.map((c) => c.key).filter(Boolean) as string[]);
      const candidates = (earlier?.categories ?? []).map((c) => ({ c, key: c.key ?? keyFromName(c.name) }));
      const categories = month.categories.map((c) => {
        if (c.key) return c;
        const own = keyFromName(c.name);
        const same = candidates.find((x) => x.key === own || keyFromName(x.c.name) === own);
        const alike = same ?? candidates
          .map((x) => ({ ...x, score: categoryLikeness({ name: c.name, subcategories: c.subcategories }, { name: x.c.name, subcategories: x.c.subcategories }) }))
          .filter((x) => x.score >= 70 && !used.has(x.key))
          .sort((a, b) => b.score - a.score)[0];
        let key = alike && !used.has(alike.key) ? alike.key : own;
        if (used.has(key)) key = `${own}-${month.id}`;
        used.add(key);
        return { ...c, key };
      });
      next = { ...month, categories };
    }
    done.set(month.id, next);
    if (next.categories.length) earlier = next;
  }
  return months.map((m) => done.get(m.id) ?? m);
}

/**
 * Which categories across months are the same one, renamed or not ("Recurring" → "Recurring-BeoBank" → "Fixed and
 * Recurring"): a group for each, by category id. Followed month by month, oldest first: the same key, else a
 * clearly alike name or lines of a category seen before.
 */
export function categoryGroups(months: MonthRecord[]): Map<string, string> {
  const group = new Map<string, string>();
  // Every category seen of each group: a new name is compared with all its earlier ones.
  const seen = new Map<string, Category[]>();
  for (const m of [...months].sort((a, b) => a.id.localeCompare(b.id))) {
    const claimed = new Set<string>();
    for (const c of m.categories) {
      let g = [...seen].find(([, xs]) => xs.some((x) => x.key && c.key && x.key === c.key))?.[0]
        ?? [...seen].find(([, xs]) => xs.some((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase()))?.[0];
      if (!g || claimed.has(g)) {
        const best = [...seen]
          .filter(([k]) => !claimed.has(k))
          .map(([k, xs]) => ({ k, score: Math.max(...xs.map((x) => categoryLikeness({ name: x.name, subcategories: x.subcategories }, { name: c.name, subcategories: c.subcategories }))) }))
          .filter((x) => x.score >= 70)
          .sort((a, b) => b.score - a.score)[0];
        g = best?.k ?? `${m.id}/${c.id}`;
      }
      claimed.add(g);
      group.set(c.id, g);
      seen.set(g, [...(seen.get(g) ?? []), c]);
    }
  }
  return group;
}
