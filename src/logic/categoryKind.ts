import type { Category, MonthRecord } from '../../budgetModel';

const same = (a: Category, b: Category) => (a.key && b.key ? a.key === b.key : a.name.trim().toLowerCase() === b.name.trim().toLowerCase());

/**
 * Your choice of what a category is (money put aside, to pay back) in every month it's in, past ones too, so the
 * year's totals read it the same way. Matched by its key, or by its name without one.
 */
export function setCategoryKind(months: MonthRecord[], category: Category, kind: Pick<Category, 'saving' | 'repay'>): MonthRecord[] {
  return months.map((m) => {
    if (!m.categories.some((c) => same(c, category))) return m;
    const categories = m.categories.map((c) => {
      if (!same(c, category)) return c;
      const next = { ...c };
      for (const k of ['saving', 'repay'] as const) {
        if (kind[k] === undefined) delete next[k];
        else next[k] = kind[k];
      }
      return next;
    });
    return { ...m, categories, updatedAt: Date.now() };
  });
}
