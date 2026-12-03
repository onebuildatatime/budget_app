import type { MonthRecord } from '../../budgetModel';
import { sameLabel } from './sameCategory';
import { categoryIdentity } from './yearInsights';

const near = (a: number, b: number) => Math.abs(a - b) < 0.005;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** One line under two spellings: "Haircut" and "Haircuts", "Basicfit Gym Membership" and "Gym". */
const same = (a: string, b: string) => {
  const x = a.trim().toLowerCase().replace(/s$/, '');
  const y = b.trim().toLowerCase().replace(/s$/, '');
  return x === y || sameLabel(a, b);
};

/**
 * Undoes line budgets an older import made up. A month's sheet only lists what each line spent, and that amount was
 * taken as the line's budget, so every line read "Done". It holds for a fully spent category (planned items paid in
 * full: Christmas €120 is the plan), not for one still being spent ("Small unexpected": €31 spent of a bigger plan).
 * A line budget equal to what was spent, on a line whose payments came from a sheet category that wasn't fully spent,
 * is removed. Line budgets copied from a sheet's lines into later months (Christmas €120 in February) are removed
 * there too. Budgets anyone typed in stay. Unchanged months are returned
 * as the same objects.
 */
export function repairSheetLineBudgets(months: MonthRecord[]): MonthRecord[] {
  const sorted = [...months].sort((a, b) => a.id.localeCompare(b.id));
  const next = new Map<string, MonthRecord>();
  // Budgets removed, by category identity and line, with the value copies would carry.
  const removed: { identity: string; line: string; value: number; from: string }[] = [];
  for (const original of sorted) {
    let month = original;
    // Sheet categories still being spent, from the plans kept with the month.
    const open = new Set(
      (month.archive ?? [])
        .filter((raw) => raw.record_type === 'annotation' && raw.original_category && raw.source_fields_json)
        .filter((raw) => {
          try {
            const f = JSON.parse(raw.source_fields_json!) as { original_category_budget?: string; original_reported_spend?: string };
            return Number(f.original_reported_spend) < Number(f.original_category_budget) - 0.005;
          } catch {
            return false;
          }
        })
        .map((raw) => raw.original_category!.trim().toLowerCase()),
    );
    // What each line from the sheet spent, by line name: all of them, and those from categories still being spent.
    const fromSheet = new Map<string, number>();
    const fromOpen = new Map<string, number>();
    for (const tx of month.transactions) {
      const from = tx.raw?.original_category?.trim().toLowerCase();
      if (!from || !tx.raw?.source_id) continue;
      for (const name of new Set([tx.subcategory, tx.raw?.original_subcategory].map((n) => n?.trim().toLowerCase()))) {
        if (!name) continue;
        fromSheet.set(name, round2((fromSheet.get(name) ?? 0) + tx.amount));
        if (open.has(from)) fromOpen.set(name, round2((fromOpen.get(name) ?? 0) + tx.amount));
      }
    }
    const find = (lines: Map<string, number>, line: string) => [...lines].find(([name]) => same(name, line));
    let changed = false;
    const categories = month.categories.map((c) => {
      const budgets = c.subcategoryBudgets;
      if (!budgets) return c;
      const identity = categoryIdentity(c);
      const kept: Record<string, number> = {};
      for (const [line, value] of Object.entries(budgets)) {
        const spentHere = round2(month.transactions.filter((tx) => tx.categoryId === c.id && tx.kind !== 'income' && tx.subcategory === line).reduce((s, tx) => s + tx.amount, 0));
        const sheet = find(fromOpen, line);
        const madeUp = !!sheet && (near(value, sheet[1]) || near(value, spentHere));
        const copied = removed.some((r) => r.from < month.id && r.identity === identity && same(r.line, line) && near(r.value, value));
        const fromLine = find(fromSheet, line);
        if (madeUp || (fromLine && (near(value, fromLine[1]) || near(value, spentHere)))) removed.push({ identity, line, value, from: month.id });
        if (madeUp || copied) changed = true;
        else kept[line] = value;
      }
      return Object.keys(kept).length === Object.keys(budgets).length ? c : { ...c, subcategoryBudgets: kept };
    });
    if (changed) month = { ...month, categories };
    next.set(original.id, month);
  }
  return months.map((m) => next.get(m.id) ?? m);
}

/**
 * Lines in a month with no payments, no budget and no goal link: what the old carry-over added to the month under
 * way ("Clothing", "Swimming" copied from earlier months). The month's plan is the imported sheet, so they go.
 */
export function dropEmptyLines(months: MonthRecord[], monthId: string): MonthRecord[] {
  return months.map((m) => {
    if (m.id !== monthId) return m;
    let changed = false;
    const categories = m.categories.map((c) => {
      const kept = c.subcategories.filter(
        (s) =>
          (c.subcategoryBudgets?.[s] ?? 0) > 0 ||
          !!c.subcategoryGoals?.[s] ||
          m.transactions.some((x) => x.categoryId === c.id && x.subcategory?.trim().toLowerCase() === s.trim().toLowerCase()),
      );
      if (kept.length === c.subcategories.length) return c;
      changed = true;
      return { ...c, subcategories: kept };
    });
    return changed ? { ...m, categories, updatedAt: Date.now() } : m;
  });
}
