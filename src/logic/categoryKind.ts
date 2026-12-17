import type { Category, MonthRecord } from '../../budgetModel';
import { categoryGroups } from './sameCategory';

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

const MOVED_ASIDE = /\b(invest(ed|ment)?|sav(ed|ings?)|transfer(red)?|deposit|pocket)\b/i;

/**
 * Categories that may be money put aside without saying so: a transfer or two a month (no lines, no notes, or
 * notes like "Invested") in three months or more of `year`, not yet marked either way. "MeDirect", but also a
 * loan repayment, so it's asked, never assumed. Their names, latest first.
 */
export function savingsCandidates(months: MonthRecord[], year: number, isSaving: (c: Category) => boolean): string[] {
  const seen = new Map<string, { name: string; months: number; ok: boolean }>();
  const inYear = months.filter((x) => x.id.startsWith(`${year}-`));
  const groups = categoryGroups(inYear);
  for (const m of [...inYear].sort((a, b) => b.id.localeCompare(a.id))) {
    for (const c of m.categories) {
      if (c.saving !== undefined || isSaving(c) || c.subcategories.length > 0) continue;
      const paid = m.transactions.filter((x) => x.kind !== 'income' && x.categoryId === c.id);
      if (!paid.length) continue;
      const k = groups.get(c.id) ?? c.id;
      const row = seen.get(k) ?? { name: c.name, months: 0, ok: true };
      row.months += 1;
      if (paid.length > 2 || paid.some((x) => x.note.trim() && !MOVED_ASIDE.test(x.note))) row.ok = false;
      seen.set(k, row);
    }
  }
  return [...seen.values()].filter((r) => r.ok && r.months >= 3).map((r) => r.name);
}
