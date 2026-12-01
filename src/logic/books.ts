import { categoryWithSubcategory, matchingCategory, sameLabel, samePayment } from './sameCategory';
import { createId, getMonthId, type AppPreferences, type Category, type MonthRecord } from '../../budgetModel';

export type BudgetKind = 'monthly' | 'trip';
export type TripDates = { start: string; end: string }; // YYYY-MM-DD, inclusive
/** For trips abroad: 1 unit of the budget's currency = `rate` units of `currencyCode`. */
export type Conversion = { currencyCode: string; rate: number };

// A separate budget (e.g. "Personal", "Japan trip"). The active budget's months and currency live in the
// top-level `months` / `preferences.currencyCode`, so its entry in `budgets` is stale until switched away.
export type BudgetBook = {
  id: string;
  name: string;
  currencyCode: string;
  months: MonthRecord[];
  kind?: BudgetKind;
  trip?: TripDates;
  conversion?: Conversion;
};

export type BooksState = {
  budgets: BudgetBook[];
  activeBudgetId: string;
  months: MonthRecord[];
  activeMonthId: string;
  preferences: AppPreferences;
};

export const getBookMonths = (state: Pick<BooksState, 'activeBudgetId' | 'months'>, book: BudgetBook) =>
  book.id === state.activeBudgetId ? state.months : book.months;

export const getBookCurrency = (state: Pick<BooksState, 'activeBudgetId' | 'preferences'>, book: BudgetBook) =>
  book.id === state.activeBudgetId ? state.preferences.currencyCode : book.currencyCode;

/** All budgets with their real months, regardless of which one is active. */
export const materializeBooks = (state: BooksState): BudgetBook[] =>
  state.budgets.map((b) => ({ ...b, months: getBookMonths(state, b), currencyCode: getBookCurrency(state, b) }));

export function switchBook(state: BooksState, id: string): Partial<BooksState> | null {
  const target = state.budgets.find((b) => b.id === id);
  if (!target || id === state.activeBudgetId) return null;
  return {
    budgets: state.budgets.map((b) =>
      b.id === state.activeBudgetId
        ? { ...b, months: state.months, currencyCode: state.preferences.currencyCode }
        : b.id === id
          ? { ...b, months: [] }
          : b,
    ),
    activeBudgetId: id,
    months: target.months,
    activeMonthId: target.months[target.months.length - 1]?.id ?? state.activeMonthId,
    preferences: { ...state.preferences, currencyCode: target.currencyCode },
  };
}

export function removeBook(state: BooksState, id: string): Partial<BooksState> | null {
  if (!state.budgets.some((b) => b.id === id)) return null;
  if (state.budgets.length === 1) {
    const newId = createId('budget');
    return { budgets: [{ id: newId, name: 'Personal', currencyCode: state.preferences.currencyCode, months: [] }], activeBudgetId: newId, months: [], activeMonthId: getMonthId(new Date()) };
  }
  let next: BooksState = state;
  if (id === state.activeBudgetId) {
    next = { ...state, ...switchBook(state, state.budgets.find((b) => b.id !== id)!.id) };
  }
  return { ...next, budgets: next.budgets.filter((b) => b.id !== id) };
}

/** Puts a complete set of budgets into store shape, with `activeId`'s months moved to the top level. */
export function loadBooks(
  books: BudgetBook[],
  activeId: string,
  preferences: AppPreferences,
): Pick<BooksState, 'budgets' | 'activeBudgetId' | 'months' | 'activeMonthId' | 'preferences'> {
  const active = books.find((b) => b.id === activeId) ?? books[0];
  return {
    budgets: books.map((b) => (b.id === active.id ? { ...b, months: [] } : b)),
    activeBudgetId: active.id,
    months: active.months,
    activeMonthId: active.months[active.months.length - 1]?.id ?? '',
    preferences: { ...preferences, currencyCode: active.currencyCode },
  };
}

export type MergeMode = 'replace' | 'add';

/**
 * Merges another budget's months into `target`. Months only in the source are added as they are. A month in both is
 * either replaced by the source's version, or gets the source's payments that it doesn't have yet: matched to its
 * categories by key, name or likeness (a missing category is added), skipping ones already there (same import id, or same
 * day and amount with the same category, subcategory or note). Budgets of months in both are kept in "add" mode.
 */
export function mergeBookMonths(target: MonthRecord[], source: MonthRecord[], mode: MergeMode) {
  const identity = (c: Category) => (c.key ? `#${c.key}` : c.name.trim().toLowerCase());
  let added = 0, skipped = 0, newMonths = 0, replaced = 0;
  let months = [...target];
  for (const from of source) {
    const existing = months.find((m) => m.id === from.id);
    if (!existing) {
      months.push(from);
      newMonths += 1;
      added += from.transactions.length;
      continue;
    }
    if (mode === 'replace') {
      months = months.map((m) => (m.id === from.id ? { ...from, updatedAt: Date.now() } : m));
      replaced += 1;
      continue;
    }
    let categories = existing.categories;
    const transactions = [...existing.transactions];
    // Same key or name first; else the category most like it ("Fixed and Recurring" is "Recurring").
    const byIdentity = (c: Category) => categories.find((x) => identity(x) === identity(c)) ?? matchingCategory(categories, c);
    for (let tx of from.transactions) {
      const sourceCategory = from.categories.find((c) => c.id === tx.categoryId);
      let categoryId = tx.categoryId;
      if (sourceCategory) {
        // A payment goes where its subcategory already lives (a sheet's mixed "Planned expenses" spreads out), else
        // to the category most like its own.
        let match = categoryWithSubcategory(categories, tx.subcategory) ?? byIdentity(sourceCategory);
        if (!match) {
          match = { ...sourceCategory, id: categories.some((c) => c.id === sourceCategory.id) ? createId('cat') : sourceCategory.id };
          categories = [...categories, match];
        }
        // "Basicfit Gym Membership" goes under an existing "Gym" rather than becoming its own subcategory.
        const alike = tx.subcategory ? match.subcategories.find((s) => sameLabel(s, tx.subcategory)) : undefined;
        if (alike) tx = { ...tx, subcategory: alike };
        if (tx.subcategory && !alike) {
          const withSub = { ...match, subcategories: [...match.subcategories, tx.subcategory] };
          categories = categories.map((c) => (c.id === withSub.id ? withSub : c));
        }
        categoryId = match.id;
      }
      const duplicate = transactions.some((x) => samePayment(x, { ...tx, categoryId }));
      if (duplicate) { skipped += 1; continue; }
      transactions.push({ ...tx, id: transactions.some((x) => x.id === tx.id) ? createId('txn') : tx.id, categoryId });
      added += 1;
    }
    // What the other budget planned per subcategory, where this one has no amount yet (a yearly file plans only
    // whole categories; a month's own sheet plans each line).
    for (const sourceCategory of from.categories) {
      for (const [sub, amount] of Object.entries(sourceCategory.subcategoryBudgets ?? {})) {
        if (!(amount > 0)) continue;
        const home = categoryWithSubcategory(categories, sub) ?? byIdentity(sourceCategory);
        if (!home) continue;
        const name = home.subcategories.find((s) => sameLabel(s, sub)) ?? sub;
        if ((home.subcategoryBudgets?.[name] ?? 0) > 0) continue;
        const updated = {
          ...home,
          subcategories: home.subcategories.includes(name) ? home.subcategories : [...home.subcategories, name],
          subcategoryBudgets: { ...(home.subcategoryBudgets ?? {}), [name]: amount },
        };
        categories = categories.map((c) => (c.id === home.id ? updated : c));
      }
    }
    months = months.map((m) => (m.id === from.id ? { ...m, categories, transactions, updatedAt: Date.now() } : m));
  }
  return { months: months.sort((a, b) => a.id.localeCompare(b.id)), added, skipped, newMonths, replaced };
}
