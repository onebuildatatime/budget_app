import { categoryLikeness, categoryWithSubcategory, matchingCategory, sameLabel, samePayment } from './sameCategory';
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
  /** A trip paid from a goal's savings: its payments come out of that goal. */
  goalId?: string;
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

/** Sets one budget's months, wherever they live (the open budget's are in the store's top level). */
export const setBookMonths = (state: Pick<BooksState, 'budgets' | 'activeBudgetId'>, id: string, months: MonthRecord[]): Partial<BooksState> =>
  id === state.activeBudgetId ? { months } : { budgets: state.budgets.map((b) => (b.id === id ? { ...b, months } : b)) };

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
 * either replaced by the source's version, or ("add") the source is taken as the newer word on that month while the
 * month keeps its own categories, so its history stays linked:
 * - each payment goes to the category matching its own (by key, name or likeness); from a category with no match
 *   (a sheet's mixed "Planned expenses"), to where its subcategory lives;
 * - a payment already there (same import id, or same day and amount with the same subcategory or note) is not
 *   added again, but moves to where the source files it;
 * - where the source plans each line, those amounts become the subcategory budgets, and each category's budget is
 *   what the source planned for the lines that land in it.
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
    let transactions = [...existing.transactions];
    // The category that is clearly the same: same key or name, or alike by name ("Fixed and Recurring" is "Recurring").
    const sameAs = (c: Category) =>
      categories.find((x) => identity(x) === identity(c)) ??
      [...categories].filter((x) => !(x.key && c.key)).sort((a, b) => categoryLikeness(b, c) - categoryLikeness(a, c)).find((x) => categoryLikeness(x, c) >= 70);
    const route = (c: Category, sub?: string) => sameAs(c) ?? categoryWithSubcategory(categories, sub) ?? matchingCategory(categories, c);
    const put = (c: Category) => { categories = categories.map((x) => (x.id === c.id ? c : x)); return c; };
    /** The category for a line of `c` and the subcategory name it has there (added when new). */
    const place = (c: Category, sub?: string): { home: Category; sub?: string } => {
      let home = route(c, sub);
      if (!home) {
        home = { ...c, id: categories.some((x) => x.id === c.id) ? createId('cat') : c.id, subcategoryBudgets: {} };
        categories = [...categories, home];
      }
      if (!sub) return { home };
      // "Basicfit Gym Membership" goes under an existing "Gym" rather than becoming its own subcategory.
      const alike = home.subcategories.find((s) => sameLabel(s, sub));
      if (alike) return { home, sub: alike };
      home = put({ ...home, subcategories: [...home.subcategories, sub] });
      return { home, sub };
    };

    // Subcategories whose payments moved elsewhere; dropped below if that left them empty and unplanned.
    const emptied = new Set<string>();
    for (const tx of from.transactions) {
      const sourceCategory = from.categories.find((c) => c.id === tx.categoryId);
      let next = tx;
      if (sourceCategory) {
        const { home, sub } = place(sourceCategory, tx.subcategory);
        next = { ...tx, categoryId: home.id, ...(sub ? { subcategory: sub } : {}) };
      }
      const twin = transactions.find((x) => samePayment(x, next));
      if (twin) {
        skipped += 1;
        // Already here, filed elsewhere: it moves to where the newer source files it.
        if (sourceCategory && (twin.categoryId !== next.categoryId || twin.subcategory !== next.subcategory)) {
          if (twin.subcategory) emptied.add(`${twin.categoryId}|${twin.subcategory}`);
          transactions = transactions.map((x) => (x.id === twin.id ? { ...x, categoryId: next.categoryId, ...(next.subcategory ? { subcategory: next.subcategory } : {}) } : x));
        }
        continue;
      }
      transactions.push({ ...next, id: transactions.some((x) => x.id === tx.id) ? createId('txn') : tx.id });
      added += 1;
    }

    // The source's plan, line by line.
    const plannedHere = new Map<string, number>();
    const linesHere = new Map<string, Record<string, number>>();
    for (const sourceCategory of from.categories) {
      const lines = Object.entries(sourceCategory.subcategoryBudgets ?? {}).filter(([, amount]) => amount > 0);
      let inLines = 0;
      for (const [line, amount] of lines) {
        const { home, sub } = place(sourceCategory, line);
        plannedHere.set(home.id, (plannedHere.get(home.id) ?? 0) + amount);
        const subs = linesHere.get(home.id) ?? {};
        subs[sub ?? line] = (subs[sub ?? line] ?? 0) + amount;
        linesHere.set(home.id, subs);
        inLines += amount;
      }
      // Planned but not split into lines: stays with the category it matches.
      const rest = sourceCategory.planned - inLines;
      const same = sameAs(sourceCategory);
      if (rest > 0.005 && same) plannedHere.set(same.id, (plannedHere.get(same.id) ?? 0) + rest);
    }
    for (const [id, planned] of plannedHere) {
      const c = categories.find((x) => x.id === id);
      if (!c) continue;
      put({ ...c, planned: Math.round(planned * 100) / 100, subcategoryBudgets: { ...(c.subcategoryBudgets ?? {}), ...(linesHere.get(id) ?? {}) } });
    }
    const inUse = new Set(transactions.map((x) => `${x.categoryId}|${x.subcategory ?? ''}`));
    categories = categories.map((c) => {
      const kept = c.subcategories.filter((sub) => !emptied.has(`${c.id}|${sub}`) || inUse.has(`${c.id}|${sub}`) || (c.subcategoryBudgets?.[sub] ?? 0) > 0);
      return kept.length === c.subcategories.length ? c : { ...c, subcategories: kept };
    });
    months = months.map((m) => (m.id === from.id ? { ...m, categories, transactions, updatedAt: Date.now() } : m));
  }
  return { months: months.sort((a, b) => a.id.localeCompare(b.id)), added, skipped, newMonths, replaced };
}
