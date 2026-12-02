import { addMonths, compareMonthIds, type Category, type MonthRecord } from '../../budgetModel';
import { categoryIdentity } from './yearInsights';
import { categoryLikeness } from './sameCategory';
import { isOver } from './over';

/**
 * Budget fixes learned from history: plans that are always too small get money from plans that are always too
 * big, keeping the month's total (and so its fit with income) the same.
 */

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const spentIn = (m: MonthRecord, id: string) => m.transactions.filter((x) => x.kind !== 'income' && x.categoryId === id).reduce((s, x) => s + x.amount, 0);
const isSaving = (c: Category) => c.bucket === 'savings' || /sav|invest|pension|emergency/i.test(c.name);
const roundTo5 = (n: number) => Math.round(n / 5) * 5;

export type Move = { id: string; name: string; from: number; to: number };
export type Rebalance = {
  /** Plans going up, biggest first. */
  raise: Move[];
  /** Plans going down, biggest first. */
  lower: Move[];
  /** What the raised categories still usually need beyond what could be found. */
  short: number;
  /** Each category still short after the moves, with what it usually takes. */
  unmet: { name: string; usual: number; by: number }[];
  /** How many past months it's based on. */
  months: number;
};

/**
 * For `monthId`'s budget: categories that went over in most of the last `count` months with spending get raised
 * towards what they usually take; categories that stayed well under in most months give the difference (keeping a
 * 10% cushion). Savings are never taken from. Null when nothing is worth moving.
 */
export function rebalance(months: MonthRecord[], monthId: string, count = 6): Rebalance | null {
  const month = months.find((m) => m.id === monthId);
  if (!month) return null;
  const history = [...months]
    .filter((m) => compareMonthIds(m.id, monthId) < 0 && m.transactions.some((x) => x.kind !== 'income'))
    .sort((a, b) => compareMonthIds(b.id, a.id))
    .slice(0, count);
  if (history.length < 3) return null;

  const need: (Move & { amount: number; usual: number })[] = [];
  const spare: (Move & { amount: number })[] = [];
  for (const c of month.categories) {
    if (c.planned <= 0) continue;
    const identity = categoryIdentity(c);
    const past = history
      .map((m) => {
        const x = m.categories.find((y) => categoryIdentity(y) === identity);
        return x ? { spent: spentIn(m, x.id), planned: x.planned } : null;
      })
      .filter((x): x is { spent: number; planned: number } => !!x);
    if (past.length < 3) continue;
    const usual = median(past.map((x) => x.spent));
    const overMonths = past.filter((x) => isOver(x.spent, x.planned)).length;
    const underMonths = past.filter((x) => x.planned > 0 && x.spent < x.planned * 0.9).length;
    const majority = Math.ceil(past.length / 2);
    if (overMonths >= majority && isOver(usual, c.planned)) {
      const amount = roundTo5(usual - c.planned);
      if (amount >= 10) need.push({ id: c.id, name: c.name, from: c.planned, to: c.planned, amount, usual: Math.round(usual) });
    } else if (!isSaving(c) && underMonths >= majority) {
      const amount = Math.floor(Math.max(0, c.planned - usual * 1.1) / 5) * 5;
      if (amount >= 10) spare.push({ id: c.id, name: c.name, from: c.planned, to: c.planned, amount });
    }
  }
  const wanted = need.reduce((s, x) => s + x.amount, 0);
  const found = spare.reduce((s, x) => s + x.amount, 0);
  const moved = found >= 10 ? Math.min(wanted, found) : 0;
  if (wanted < 10) return null;

  // Share what can move in proportion, in steps of 5, then settle the rounding on the biggest so totals match.
  const share = <R extends Move & { amount: number }>(rows: R[], total: number) => {
    if (total <= 0) return [];
    const all = rows.reduce((s, x) => s + x.amount, 0);
    const out = rows.map((x) => ({ ...x, take: Math.min(x.amount, roundTo5((x.amount / all) * total)) }));
    const diff = total - out.reduce((s, x) => s + x.take, 0);
    const biggest = [...out].sort((a, b) => b.amount - a.amount)[0];
    biggest.take += diff;
    return out.filter((x) => x.take > 0);
  };
  const raised = share(need, moved);
  const raise = raised.map(({ id, name, from, take }) => ({ id, name, from, to: Math.round((from + take) * 100) / 100 }));
  const unmet = need
    .map((x) => ({ name: x.name, usual: x.usual, by: x.amount - (raised.find((y) => y.id === x.id)?.take ?? 0) }))
    .filter((x) => x.by >= 10)
    .sort((a, b) => b.by - a.by);
  const lower = share(spare, moved).map(({ id, name, from, take }) => ({ id, name, from, to: Math.round((from - take) * 100) / 100 }));
  const byChange = (a: Move, b: Move) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from);
  return { raise: raise.sort(byChange), lower: lower.sort(byChange), short: Math.max(0, wanted - moved), unmet, months: history.length };
}

/** Sets a category's plan, scaling its subcategory budgets down with it when they'd no longer fit. */
function withPlan(c: Category, planned: number): Category {
  const subs = c.subcategoryBudgets ?? {};
  const subTotal = Object.values(subs).reduce((s, x) => s + x, 0);
  if (subTotal <= planned || subTotal <= 0) return { ...c, planned };
  const f = planned / subTotal;
  return { ...c, planned, subcategoryBudgets: Object.fromEntries(Object.entries(subs).map(([k, v]) => [k, Math.round(v * f * 100) / 100])) };
}

/**
 * Applies the moves to `monthId` and to every later month nothing has been logged in yet (months planned ahead),
 * matching categories by identity so each month's own ids are used.
 */
export function applyRebalance(months: MonthRecord[], monthId: string, plan: Rebalance): MonthRecord[] {
  const month = months.find((m) => m.id === monthId);
  if (!month) return months;
  const targets = new Map<string, number>();
  for (const move of [...plan.raise, ...plan.lower]) {
    const c = month.categories.find((x) => x.id === move.id);
    if (c) targets.set(categoryIdentity(c), move.to);
  }
  return months.map((m) => {
    const ahead = compareMonthIds(m.id, monthId) > 0 && m.transactions.length === 0;
    if (m.id !== monthId && !ahead) return m;
    return {
      ...m,
      categories: m.categories.map((c) => {
        const to = targets.get(categoryIdentity(c));
        return to === undefined ? c : withPlan(c, to);
      }),
      updatedAt: Date.now(),
    };
  });
}

export type Fold = { drop: Category; into: Category; used: number; spent: number; key: string };

/**
 * A small category worth folding into another: used in at most 3 of the last 12 months (but at least once, and
 * at least 6 months of history), with no goal. It goes into the most alike category, else the busiest one of the
 * same kind (needs, wants, savings). One suggestion at a time; `skip` holds keys already declined.
 */
export function foldSuggestion(months: MonthRecord[], monthId: string, skip: string[] = []): Fold | null {
  const month = months.find((m) => m.id === monthId);
  if (!month || month.categories.length <= 4) return null;
  const from = addMonths(monthId, -11);
  const recent = months.filter((m) => compareMonthIds(m.id, from) >= 0 && compareMonthIds(m.id, monthId) <= 0 && m.transactions.length > 0);
  if (recent.length < 6) return null;
  const usage = (c: Category) => {
    const identity = categoryIdentity(c);
    let used = 0;
    let spent = 0;
    for (const m of recent) {
      const x = m.categories.find((y) => categoryIdentity(y) === identity);
      const s = x ? spentIn(m, x.id) : 0;
      if (s > 0) used += 1;
      spent += s;
    }
    return { used, spent };
  };
  const stats = new Map(month.categories.map((c) => [c.id, usage(c)]));
  const candidates = month.categories
    .filter((c) => !c.goalId && !isSaving(c))
    .map((c) => ({ c, ...stats.get(c.id)! }))
    .filter((x) => x.used >= 1 && x.used <= 3)
    .sort((a, b) => a.spent - b.spent);
  for (const { c, used, spent } of candidates) {
    const others = month.categories.filter((o) => o.id !== c.id && !isSaving(o) && (stats.get(o.id)?.used ?? 0) > 3);
    if (!others.length) continue;
    const alike = others.map((o) => ({ o, score: categoryLikeness(c, o) })).sort((a, b) => b.score - a.score)[0];
    const into = alike && alike.score >= 30 ? alike.o : others.filter((o) => o.bucket === c.bucket).sort((a, b) => (stats.get(b.id)?.spent ?? 0) - (stats.get(a.id)?.spent ?? 0))[0];
    if (!into) continue;
    const key = `fold:${categoryIdentity(c)}>${categoryIdentity(into)}`;
    if (skip.includes(key) || skip.includes(`fold:${categoryIdentity(c)}`)) continue;
    return { drop: c, into, used, spent, key };
  }
  return null;
}
