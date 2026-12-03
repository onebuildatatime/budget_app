import type { Category, MonthRecord } from '../../budgetModel';
import { categoryIdentity } from './yearInsights';

/** A category whose plan was below what it really cost, month after month, over a year. */
export type YearRaise = { identity: string; name: string; planned: number; spent: number; to: number };

const round2 = (n: number) => Math.round(n * 100) / 100;
const isSaving = (c: Category) => c.bucket === 'savings' || /sav|invest/i.test(c.name);

/**
 * Compares each category's monthly plan with what it really cost, over the finished months of `year` (before
 * `beforeMonthId`) that have spending. A category spending more than planned by at least €10 and 5% a month on
 * average is returned with that average as the amount to plan. Savings are left out: saving more is good news.
 */
export function yearRaises(months: MonthRecord[], year: number, beforeMonthId: string): YearRaise[] {
  const lived = months.filter((m) => m.id.startsWith(`${year}-`) && m.id < beforeMonthId && m.transactions.length > 0);
  const by = new Map<string, { name: string; planned: number; spent: number; n: number }>();
  for (const m of lived) {
    for (const c of m.categories) {
      if (isSaving(c)) continue;
      const id = categoryIdentity(c);
      const spent = m.transactions.filter((x) => x.kind !== 'income' && x.categoryId === c.id).reduce((s, x) => s + x.amount, 0);
      const e = by.get(id) ?? { name: c.name, planned: 0, spent: 0, n: 0 };
      by.set(id, { name: c.name, planned: e.planned + (Number(c.planned) || 0), spent: e.spent + spent, n: e.n + 1 });
    }
  }
  return [...by]
    .map(([identity, e]) => ({ identity, name: e.name, planned: round2(e.planned / e.n), spent: round2(e.spent / e.n), to: round2(e.spent / e.n) }))
    .filter((r) => r.spent - r.planned >= Math.max(10, r.planned * 0.05))
    .sort((a, b) => b.spent - b.planned - (a.spent - a.planned));
}

/** Raises those categories to what they really cost in the given months; plans already higher stay. */
export function applyRaises(months: MonthRecord[], monthIds: string[], raises: YearRaise[]): MonthRecord[] {
  const to = new Map(raises.map((r) => [r.identity, r.to]));
  return months.map((m) => {
    if (!monthIds.includes(m.id)) return m;
    let changed = false;
    const categories = m.categories.map((c) => {
      const want = to.get(categoryIdentity(c));
      if (want === undefined || (Number(c.planned) || 0) >= want) return c;
      changed = true;
      return { ...c, planned: want };
    });
    return changed ? { ...m, categories } : m;
  });
}
