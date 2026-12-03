import type { Category, MonthRecord } from '../../budgetModel';
import { categoryIdentity } from './yearInsights';

const same = (a: string | undefined, b: string) => !!a && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Moves a line (subcategory) and its payments from one category to another, in every month that has both. The line
 * leaves the first category with its budget; the second keeps its own spelling and budget for the line if it
 * already has one, else takes them over. Category plans stay as they are. Months without the second category are
 * left alone and counted in `skipped`.
 */
export function moveLine(months: MonthRecord[], from: string, line: string, to: string): { months: MonthRecord[]; moved: number; skipped: string[] } {
  let moved = 0;
  const skipped: string[] = [];
  const next = months.map((m) => {
    const source = m.categories.find((c) => categoryIdentity(c) === from);
    if (!source) return m;
    const has = source.subcategories.some((s) => same(s, line)) || m.transactions.some((x) => x.categoryId === source.id && same(x.subcategory, line));
    if (!has) return m;
    const target = m.categories.find((c) => categoryIdentity(c) === to);
    if (!target) {
      skipped.push(m.id);
      return m;
    }
    const sourceName = source.subcategories.find((s) => same(s, line));
    const name = target.subcategories.find((s) => same(s, line)) ?? sourceName ?? line;
    const budget = sourceName ? source.subcategoryBudgets?.[sourceName] : undefined;
    const strip = <T,>(record: Record<string, T> | undefined) =>
      record && sourceName ? Object.fromEntries(Object.entries(record).filter(([k]) => k !== sourceName)) : record;
    const nextSource: Category = {
      ...source,
      subcategories: source.subcategories.filter((s) => !same(s, line)),
      subcategoryBudgets: strip(source.subcategoryBudgets),
      subcategoryGoals: strip(source.subcategoryGoals),
    };
    const targetBudget = target.subcategoryBudgets?.[name] ?? 0;
    const nextTarget: Category = {
      ...target,
      subcategories: target.subcategories.some((s) => same(s, line)) ? target.subcategories : [...target.subcategories, name],
      subcategoryBudgets: budget && !(targetBudget > 0) ? { ...(target.subcategoryBudgets ?? {}), [name]: budget } : target.subcategoryBudgets,
    };
    const transactions = m.transactions.map((x) => {
      if (x.categoryId !== source.id || !same(x.subcategory, line)) return x;
      moved += 1;
      return { ...x, categoryId: target.id, subcategory: name };
    });
    return {
      ...m,
      categories: m.categories.map((c) => (c.id === source.id ? nextSource : c.id === target.id ? nextTarget : c)),
      transactions,
      updatedAt: Date.now(),
    };
  });
  return { months: next, moved, skipped };
}
