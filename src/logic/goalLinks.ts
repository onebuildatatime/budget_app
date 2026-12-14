import type { Category, Goal, MonthRecord } from '../../budgetModel';

/** Names compared loosely: case, curly quotes and punctuation don't matter ("Father’s insurance" = "fathers insurance"). */
const norm = (s: string) => s.toLowerCase().replace(/[’'`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const identity = (c: Category) => (c.key ? `#${c.key}` : norm(c.name));

export type GoalLineMatch = { categoryId: string; category: string; line: string | null; goalId: string; goal: string };

/**
 * Lines (or whole categories) of a month named exactly like a goal and not linked to any: saving that should be
 * reaching that goal ("India trip fund" the line → "India trip fund" the goal).
 */
export function goalLineMatches(month: MonthRecord | undefined, goals: Goal[]): GoalLineMatch[] {
  if (!month) return [];
  const byName = new Map(goals.map((g) => [norm(g.name), g]));
  const out: GoalLineMatch[] = [];
  for (const c of month.categories) {
    const own = byName.get(norm(c.name));
    if (own && !c.goalId) out.push({ categoryId: c.id, category: c.name, line: null, goalId: own.id, goal: own.name });
    for (const line of c.subcategories) {
      const g = byName.get(norm(line));
      if (g && !c.subcategoryGoals?.[line] && !c.goalId) out.push({ categoryId: c.id, category: c.name, line, goalId: g.id, goal: g.name });
    }
  }
  return out;
}

/**
 * Links each match from `fromMonthId` on (that month and every later one where the line is). Nothing already
 * paid moves: what's in the goals stays as it is, and payments from now on add to them.
 */
export function applyGoalLinks(months: MonthRecord[], fromMonthId: string, matches: GoalLineMatch[]): MonthRecord[] {
  const source = months.find((m) => m.id === fromMonthId);
  if (!source || !matches.length) return months;
  return months.map((m) => {
    if (m.id < fromMonthId) return m;
    let changed = false;
    const categories = m.categories.map((c) => {
      const mine = matches.filter((x) => {
        const from = source.categories.find((s) => s.id === x.categoryId);
        return from && identity(from) === identity(c);
      });
      if (!mine.length) return c;
      let next = c;
      for (const x of mine) {
        if (x.line === null) {
          if (!next.goalId) next = { ...next, goalId: x.goalId };
          continue;
        }
        const line = next.subcategories.find((l) => norm(l) === norm(x.line!));
        if (!line || next.subcategoryGoals?.[line]) continue;
        next = { ...next, subcategoryGoals: { ...(next.subcategoryGoals ?? {}), [line]: x.goalId } };
      }
      if (next !== c) changed = true;
      return next;
    });
    return changed ? { ...m, categories, updatedAt: Date.now() } : m;
  });
}
