import type { Category, MonthRecord } from '../../budgetModel';
import { usualSubcategory } from './smart';
import { categoryIdentity } from './yearInsights';

export type UnbudgetedLine = { name: string; usual: number };

/** A category's lines with no budget of their own that usually cost something (a month from a file, carried lines). */
export function unbudgetedLines(months: MonthRecord[], monthId: string, category: Category): UnbudgetedLine[] {
  return category.subcategories
    .filter((name) => !((category.subcategoryBudgets?.[name] ?? 0) > 0))
    .map((name) => ({ name, usual: usualSubcategory(months, name, monthId) ?? 0 }))
    .filter((x) => x.usual > 0);
}

/** Every category of a month with such lines. */
export function monthUnbudgeted(months: MonthRecord[], monthId: string): { category: Category; lines: UnbudgetedLine[] }[] {
  const month = months.find((m) => m.id === monthId);
  if (!month) return [];
  return month.categories.map((category) => ({ category, lines: unbudgetedLines(months, monthId, category) })).filter((x) => x.lines.length > 0);
}

/**
 * Gives lines without a budget what they usually cost, in `monthId` and the months after it, for the categories
 * given (by `categoryIdentity`) with their lines. Budgets already set are left alone.
 */
export function fillUsualLines(months: MonthRecord[], monthId: string, fill: Map<string, UnbudgetedLine[]>): MonthRecord[] {
  return months.map((m) => {
    if (m.id < monthId) return m;
    let changed = false;
    const categories = m.categories.map((c) => {
      const lines = fill.get(categoryIdentity(c));
      if (!lines) return c;
      const budgets = { ...(c.subcategoryBudgets ?? {}) };
      let touched = false;
      for (const { name, usual } of lines) {
        const line = c.subcategories.find((x) => x.toLowerCase() === name.toLowerCase());
        if (line && !((budgets[line] ?? 0) > 0)) (budgets[line] = usual), (touched = true);
      }
      if (!touched) return c;
      changed = true;
      return { ...c, subcategoryBudgets: budgets };
    });
    return changed ? { ...m, categories, updatedAt: Date.now() } : m;
  });
}
