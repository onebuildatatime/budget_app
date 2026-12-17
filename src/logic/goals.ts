import type { Category, Goal, MonthRecord, Transaction } from '../../budgetModel';

/** The goal an expense pays into: a subcategory's link wins over its category's. */
export function goalIdFor(category: Category | undefined, tx: Transaction): string | undefined {
  if (!category || tx.kind === 'income') return undefined;
  return (tx.subcategory && category.subcategoryGoals?.[tx.subcategory]) || category.goalId || undefined;
}

/** Moves goal balances to reflect a transaction being added (no `before`), edited, or deleted (no `after`). */
export function applyGoalContribution(
  goals: Goal[],
  categories: Category[],
  before?: Transaction,
  after?: Transaction,
): Goal[] {
  const delta = new Map<string, number>();
  const add = (tx: Transaction, sign: 1 | -1) => {
    const id = goalIdFor(
      categories.find((c) => c.id === tx.categoryId),
      tx,
    );
    if (id) delta.set(id, (delta.get(id) ?? 0) + sign * tx.amount);
  };
  if (before) add(before, -1);
  if (after) add(after, 1);
  if (![...delta.values()].some((d) => d !== 0)) return goals;
  return goals.map((g) =>
    delta.has(g.id) ? { ...g, saved: Math.max(0, Math.round((g.saved + delta.get(g.id)!) * 100) / 100) } : g,
  );
}

/**
 * Names of the categories / subcategories that pay into each goal, for display. With `budget`, labels start
 * with the budget's name, for goals fed from more than one budget.
 */
export function goalSources(categories: Category[], budget?: string): Map<string, string[]> {
  const sources = new Map<string, string[]>();
  const push = (goalId: string, label: string) =>
    sources.set(goalId, [...(sources.get(goalId) ?? []), budget ? `${budget} › ${label}` : label]);
  for (const c of categories) {
    if (c.goalId) push(c.goalId, c.name);
    for (const [sub, goalId] of Object.entries(c.subcategoryGoals ?? {})) push(goalId, `${c.name} › ${sub}`);
  }
  return sources;
}

/** goalSources across every budget, from each budget's latest month. Budget names are shown only when there are several. */
export function goalSourcesInBudgets(budgets: { name: string; months: { id: string; categories: Category[] }[] }[]): Map<string, string[]> {
  const all = new Map<string, string[]>();
  for (const book of budgets) {
    const latest = [...book.months].sort((a, b) => b.id.localeCompare(a.id))[0];
    if (!latest) continue;
    for (const [goalId, labels] of goalSources(latest.categories, budgets.length > 1 ? book.name : undefined)) {
      all.set(goalId, [...(all.get(goalId) ?? []), ...labels]);
    }
  }
  return all;
}

/**
 * Moves a month's spending in one category from its old goal links to its new ones, so changing a link
 * counts what's already been spent: linking adds it to the goal, unlinking takes it back out.
 */
export function relinkGoals(goals: Goal[], transactions: Transaction[], before: Category, after: Category): Goal[] {
  return transactions
    .filter((tx) => tx.categoryId === before.id)
    .reduce((acc, tx) => applyGoalContribution(applyGoalContribution(acc, [before], tx), [after], undefined, tx), goals);
}

const goalOpen = (goals: Goal[], id: string | undefined) => {
  const goal = goals.find((g) => g.id === id);
  return !!goal && (goal.target <= 0 || goal.saved < goal.target);
};

/** A copy of the category for next month: links stay until their goal is reached or deleted. */
export function keepOpenGoalLinks(category: Category, goals: Goal[]): Category {
  const { goalId, subcategoryGoals, ...rest } = category;
  const subs = Object.entries(subcategoryGoals ?? {}).filter(([, id]) => goalOpen(goals, id));
  return {
    ...rest,
    ...(goalOpen(goals, goalId) ? { goalId } : {}),
    ...(subs.length ? { subcategoryGoals: Object.fromEntries(subs) } : {}),
  };
}

/** A month without one transaction, and the goals without what it paid in. */
export function withoutTransaction(
  months: MonthRecord[],
  goals: Goal[],
  monthId: string,
  tx: Transaction,
) {
  const month = months.find((m) => m.id === monthId);
  return {
    months: months.map((m) => (m.id === monthId ? { ...m, transactions: m.transactions.filter((x) => x.id !== tx.id), updatedAt: Date.now() } : m)),
    goals: month ? applyGoalContribution(goals, month.categories, tx) : goals,
  };
}

/**
 * What a goal with a target date still needs each month: what's left spread over the months until then,
 * counting the current month. Null without a date, once reached, or when the date has passed.
 */
export function monthlyNeeded(goal: Goal, today = new Date()): number | null {
  if (!goal.targetDate || goal.saved >= goal.target) return null;
  const [y, m, d] = goal.targetDate.split('-').map(Number);
  const end = new Date(y, m - 1, d);
  if (end < new Date(today.getFullYear(), today.getMonth(), today.getDate())) return null;
  const months = (y - today.getFullYear()) * 12 + (m - 1 - today.getMonth()) + 1;
  return Math.ceil(((goal.target - goal.saved) / Math.max(months, 1)) * 100) / 100;
}

/** What was paid with a goal's saved money (a sinking fund). */
export const fundSpent = (goal: Goal) => Math.round((goal.spends ?? []).reduce((sum, x) => sum + x.amount, 0) * 100) / 100;
/** What's left in a goal after the payments made from it. */
export const fundLeft = (goal: Goal) => Math.round((goal.saved - fundSpent(goal)) * 100) / 100;

/** A month's last day, YYYY-MM-DD. */
const monthEnd = (y: number, m0: number) => {
  const d = new Date(y, m0 + 1, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Dates to offer a goal without one: the end of the month 6, 12 and 24 months from now, each with what it would
 * need a month to get there.
 */
export function goalDateChoices(goal: Goal, today = new Date()): { date: string; perMonth: number }[] {
  if (goal.target <= 0 || goal.saved >= goal.target) return [];
  return [6, 12, 24].map((n) => {
    const date = monthEnd(today.getFullYear(), today.getMonth() + n);
    return { date, perMonth: Math.ceil(monthlyNeeded({ ...goal, targetDate: date }, today) ?? 0) };
  });
}

/** What a month's plan puts into a goal: its linked lines' budgets and linked categories' budgets. */
export function monthlyInto(goalId: string, categories: Category[]): number {
  let sum = 0;
  for (const c of categories) {
    if (c.goalId === goalId) {
      sum += c.planned;
      continue;
    }
    for (const [line, id] of Object.entries(c.subcategoryGoals ?? {})) if (id === goalId) sum += c.subcategoryBudgets?.[line] ?? 0;
  }
  return Math.round(sum * 100) / 100;
}
