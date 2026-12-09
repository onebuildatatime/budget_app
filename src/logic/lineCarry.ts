import { compareMonthIds, type Category, type MonthRecord } from '../../budgetModel';
import { categoryIdentity } from './yearInsights';

/** Last month's line budgets for a category this month plans as one sum, offered and never applied unasked. */
export type LineOffer = {
  key: string;
  monthId: string;
  categoryId: string;
  category: string;
  /** The month the lines come from. */
  fromMonthId: string;
  lines: [string, number][];
};

const name = (s: string) => s.trim().toLowerCase();
const hasLineBudgets = (c: Category) => Object.values(c.subcategoryBudgets ?? {}).some((v) => v > 0);

/**
 * A sheet gives a category's plan but often no lines. When the month before split the same category into line
 * budgets that add up to exactly the same plan, those lines are offered. Only for `from` (the month under way)
 * and later: past months keep the plan they were lived by. Offers whose key is in `skip` were declined.
 */
export function lineOffers(months: MonthRecord[], from: string, skip: Set<string>): LineOffer[] {
  const sorted = [...months].sort((a, b) => compareMonthIds(a.id, b.id));
  const offers: LineOffer[] = [];
  sorted.forEach((month, i) => {
    const prev = sorted[i - 1];
    if (!prev || compareMonthIds(month.id, from) < 0) return;
    for (const c of month.categories) {
      if (c.planned <= 0 || hasLineBudgets(c)) continue;
      const id = categoryIdentity(c);
      const was = prev.categories.find((x) => categoryIdentity(x) === id) ?? prev.categories.find((x) => name(x.name) === name(c.name));
      if (!was) continue;
      const lines = Object.entries(was.subcategoryBudgets ?? {}).filter(([, v]) => v > 0);
      if (!lines.length) continue;
      const total = lines.reduce((s, [, v]) => s + v, 0);
      if (Math.abs(total - c.planned) >= 0.005) continue;
      const key = `lines:${month.id}:${id}:${Math.round(c.planned * 100)}`;
      if (skip.has(key)) continue;
      offers.push({ key, monthId: month.id, categoryId: c.id, category: c.name, fromMonthId: prev.id, lines });
    }
  });
  return offers;
}

/** Gives the offer's category those line budgets, adding the lines it doesn't have yet (keeping its own spelling). */
export function applyLineOffer(month: MonthRecord, offer: LineOffer): MonthRecord {
  return {
    ...month,
    categories: month.categories.map((c) => {
      if (c.id !== offer.categoryId) return c;
      const subcategories = [...c.subcategories];
      const budgets: Record<string, number> = { ...c.subcategoryBudgets };
      for (const [line, amount] of offer.lines) {
        const known = subcategories.find((s) => name(s) === name(line));
        if (!known) subcategories.push(line);
        budgets[known ?? line] = amount;
      }
      return { ...c, subcategories, subcategoryBudgets: budgets };
    }),
    updatedAt: Date.now(),
  };
}
