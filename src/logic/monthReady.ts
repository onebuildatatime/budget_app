import { addMonths, type Category, type Goal, type MonthRecord } from '../../budgetModel';
import { monthlyNeeded } from './goals';
import { isOver, isSavingsCategory } from './over';
import { categoryLikeness } from './sameCategory';
import { isTripLine, lineKey, lineTrips } from './trips';

/**
 * Getting a new month ready: what last months say should change in its plan before it starts. Each tip can be
 * applied (`applyReadyTip`) or kept as it is; nothing changes on its own.
 */
export type ReadyTip =
  /** A trip line copied from a month it was a trip in ("SPA Getaway"): it was a one-off. */
  | { kind: 'trip-line'; id: string; categoryId: string; line: string; budget: number; tripMonth: string }
  /** A category over its budget in most recent months: a budget near what it usually takes. */
  | { kind: 'often-over'; id: string; categoryId: string; name: string; planned: number; usual: number; over: number; of: number }
  /** Money still put aside for a goal that's reached. */
  | { kind: 'goal-done'; id: string; categoryId: string; line: string | null; goal: string; budget: number }
  /** A goal with a date whose line puts aside less than it needs each month. */
  | { kind: 'goal-pace'; id: string; categoryId: string; line: string | null; goal: string; budget: number; needed: number; by: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const norm = (s: string) => s.toLowerCase().replace(/[’'`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const identity = (c: Category) => (c.key ? `#${c.key}` : norm(c.name));
const done = (g: Goal) => g.target > 0 && g.saved >= g.target;
/** Up to the next €5: a budget reads better as €265 than €262.40. */
const roundUp5 = (n: number) => Math.ceil(n / 5) * 5;

/**
 * The same category in each earlier month (newest first), followed one month at a time: by its key, else by a
 * clearly alike name, so a category renamed along the year ("Lifestyle and Flex" → "Lifestyle" → "Lifestyle &
 * Personal", each with its own key) keeps its history. A month without it is skipped.
 */
export function categoryHistory(c: Category, earlier: MonthRecord[]): { month: MonthRecord; category: Category }[] {
  const out: { month: MonthRecord; category: Category }[] = [];
  let now = c;
  for (const month of earlier) {
    const found = month.categories.find((x) => identity(x) === identity(now))
      ?? month.categories
        .map((x) => ({ x, score: categoryLikeness({ name: x.name, subcategories: x.subcategories }, { name: now.name, subcategories: now.subcategories }) }))
        .filter((y) => y.score >= 70)
        .sort((a, b) => b.score - a.score)[0]?.x;
    if (!found) continue;
    out.push({ month, category: found });
    now = found;
  }
  return out;
}

/** How many recent months a category's habits are judged on, and how many of them must have gone over. */
export const READY_LOOKBACK = 6;
export const READY_OVER_MONTHS = 3;

/** The goal a line (or a whole category, `line` null) saves for: its link in this month or the month before, else its name. */
function goalOf(c: Category, line: string | null, before: Category | undefined, goals: Goal[]): Goal | undefined {
  const id = line === null
    ? c.goalId ?? before?.goalId
    : c.subcategoryGoals?.[line] ?? Object.entries(before?.subcategoryGoals ?? {}).find(([n]) => lineKey(n) === lineKey(line))?.[1];
  // A link to a goal since deleted leads nowhere; no link, the name says.
  if (id) return goals.find((g) => g.id === id);
  return goals.find((g) => norm(g.name) === norm(line ?? c.name));
}

export function monthReadyTips(month: MonthRecord, months: MonthRecord[], goals: Goal[], choices: Record<string, boolean> = {}): ReadyTip[] {
  const earlier = months.filter((m) => m.id < month.id).sort((a, b) => b.id.localeCompare(a.id));
  const recent = earlier.filter((m) => m.id >= addMonths(month.id, -READY_LOOKBACK));
  const previous = earlier[0];
  const tips: ReadyTip[] = [];

  // Trips of the last two months, by category and line.
  const lastTwo = earlier.filter((m) => m.id >= addMonths(month.id, -2));
  const trips = new Map<string, string>();
  for (const x of lineTrips(lastTwo, choices)) trips.set(`${lineKey(x.from ?? '')}/${lineKey(x.name)}`, x.start.slice(0, 7));

  const start = new Date(Number(month.id.slice(0, 4)), Number(month.id.slice(5, 7)) - 1, 1);
  const used = new Set<string>();
  for (const c of month.categories) {
    const history = categoryHistory(c, earlier);
    const before = history[0]?.month === previous ? history[0].category : undefined;

    for (const line of c.subcategories) {
      const budget = c.subcategoryBudgets?.[line] ?? 0;
      const tripMonth = trips.get(`${lineKey(c.name)}/${lineKey(line)}`);
      if (tripMonth && isTripLine(line, choices)) {
        tips.push({ kind: 'trip-line', id: `trip:${identity(c)}/${lineKey(line)}`, categoryId: c.id, line, budget, tripMonth });
        continue;
      }
      const g = goalOf(c, line, before, goals);
      if (!g || used.has(g.id)) continue;
      used.add(g.id);
      if (done(g)) {
        if (budget > 0) tips.push({ kind: 'goal-done', id: `done:${g.id}`, categoryId: c.id, line, goal: g.name, budget });
        continue;
      }
      const needed = monthlyNeeded(g, start);
      if (needed !== null && Math.ceil(needed) - budget >= 1)
        tips.push({ kind: 'goal-pace', id: `pace:${g.id}`, categoryId: c.id, line, goal: g.name, budget, needed: Math.ceil(needed), by: g.targetDate! });
    }

    const own = goalOf(c, null, before, goals);
    if (own && !used.has(own.id)) {
      used.add(own.id);
      if (done(own) && c.planned > 0 && !month.transactions.some((x) => x.categoryId === c.id))
        tips.push({ kind: 'goal-done', id: `done:${own.id}`, categoryId: c.id, line: null, goal: own.name, budget: c.planned });
      else if (!done(own)) {
        const needed = monthlyNeeded(own, start);
        if (needed !== null && Math.ceil(needed) - c.planned >= 1)
          tips.push({ kind: 'goal-pace', id: `pace:${own.id}`, categoryId: c.id, line: null, goal: own.name, budget: c.planned, needed: Math.ceil(needed), by: own.targetDate! });
      }
    }

    // Over in most recent months: what it usually takes (the middle month), rounded up.
    if (c.planned <= 0 || isSavingsCategory(c) || own) continue;
    const spends: number[] = [];
    const overs: boolean[] = [];
    for (const { month: m, category: was } of history) {
      if (!recent.includes(m) || was.planned <= 0) continue;
      const spent = m.transactions.filter((x) => x.kind !== 'income' && x.categoryId === was.id).reduce((s, x) => s + x.amount, 0);
      spends.push(spent);
      overs.push(isOver(spent, was.planned));
    }
    const over = overs.filter(Boolean).length;
    // Within budget the last two months (a budget already fixed): nothing to say.
    if (over < READY_OVER_MONTHS || !overs.slice(0, 2).some(Boolean)) continue;
    const sorted = [...spends].sort((a, b) => a - b);
    const usual = roundUp5(sorted[Math.floor(sorted.length / 2)]);
    if (isOver(usual, c.planned)) tips.push({ kind: 'often-over', id: `over:${identity(c)}`, categoryId: c.id, name: c.name, planned: c.planned, usual, over, of: spends.length });
  }
  return tips;
}

/** Changes the month as the tip says. Lines' budgets and their category's budget move together. */
export function applyReadyTip(month: MonthRecord, tip: ReadyTip): MonthRecord {
  const categories = month.categories.map((c) => {
    if (c.id !== tip.categoryId) return c;
    const setLine = (line: string, amount: number | null): Category => {
      const was = c.subcategoryBudgets?.[line] ?? 0;
      const budgets = { ...(c.subcategoryBudgets ?? {}) };
      if (amount === null) delete budgets[line];
      else budgets[line] = amount;
      return { ...c, subcategoryBudgets: budgets, planned: r2(Math.max(0, c.planned - was + (amount ?? 0))) };
    };
    switch (tip.kind) {
      case 'trip-line': {
        const next = setLine(tip.line, null);
        const goals = { ...(next.subcategoryGoals ?? {}) };
        delete goals[tip.line];
        // A line with payments this month stays, without a budget.
        const paid = month.transactions.some((x) => x.categoryId === c.id && x.subcategory === tip.line);
        return { ...next, subcategories: paid ? next.subcategories : next.subcategories.filter((l) => l !== tip.line), subcategoryGoals: goals };
      }
      case 'often-over':
        return { ...c, planned: tip.usual };
      case 'goal-done':
        return tip.line === null ? { ...c, planned: 0 } : setLine(tip.line, null);
      case 'goal-pace':
        return tip.line === null ? { ...c, planned: tip.needed } : setLine(tip.line, tip.needed);
    }
  });
  return { ...month, categories, updatedAt: Date.now() };
}

/** The month a "Get ready" card is about, seen from `monthId` on Home: a month ahead, the next one near this one's end, or this one in its first week. */
export function readyMonthFor(monthId: string, current: string, daysLeft: number | null, dayOfMonth: number, months: MonthRecord[]): string | null {
  if (monthId > current) return monthId;
  if (monthId !== current) return null;
  const next = addMonths(current, 1);
  if (daysLeft !== null && daysLeft <= 5 && months.some((m) => m.id === next && m.categories.length > 0)) return next;
  return dayOfMonth <= 7 ? current : null;
}
