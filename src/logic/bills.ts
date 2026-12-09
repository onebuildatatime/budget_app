import type { Category, MonthRecord } from '../../budgetModel';

/**
 * A category of bills (rent, insurance, subscriptions): each line is paid once a month, in full. Known by being
 * marked as repeating or by its name.
 */
export const isBillsCategory = (c: Pick<Category, 'name' | 'recurring'>) =>
  !!c.recurring || /\b(fixed|recurring|bills?|subscriptions?)\b/i.test(c.name);

const key = (s: string) => s.trim().toLowerCase();
const identity = (c: Category) => (c.key ? `#${c.key}` : key(c.name));

/**
 * A sheet gives each bill what was paid, so a bill whose budget is a bit more than its payment (Transport €59.50,
 * paid €56) leaves a gap on the category (€3.50). When last month's budget for exactly one bill fills that gap
 * exactly, the bill gets last month's budget back. Only for `monthIds` (the months just imported), each against the
 * month before it.
 */
export function rememberBillBudgets(months: MonthRecord[], monthIds: string[]): MonthRecord[] {
  const sorted = [...months].sort((a, b) => a.id.localeCompare(b.id));
  const prevOf = new Map(sorted.map((m, i) => [m.id, sorted[i - 1]]));
  return months.map((month) => {
    const prev = prevOf.get(month.id);
    if (!monthIds.includes(month.id) || !prev) return month;
    let changed = false;
    const categories = month.categories.map((c) => {
      const budgets = c.subcategoryBudgets ?? {};
      const lines = Object.entries(budgets).filter(([, v]) => v > 0);
      if (!isBillsCategory(c) || c.planned <= 0 || !lines.length) return c;
      const gap = c.planned - lines.reduce((s, [, v]) => s + v, 0);
      if (gap < 0.005) return c;
      const was = prev.categories.find((x) => identity(x) === identity(c)) ?? prev.categories.find((x) => key(x.name) === key(c.name));
      if (!was) return c;
      const before = new Map(Object.entries(was.subcategoryBudgets ?? {}).map(([k, v]) => [key(k), v]));
      const fits = lines.filter(([name, v]) => {
        const b = before.get(key(name));
        return b !== undefined && Math.abs(b - v - gap) < 0.005;
      });
      if (fits.length !== 1) return c;
      changed = true;
      const [name] = fits[0];
      return { ...c, subcategoryBudgets: { ...budgets, [name]: before.get(key(name))! } };
    });
    return changed ? { ...month, categories } : month;
  });
}
