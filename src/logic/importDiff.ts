import type { MonthRecord } from '../../budgetModel';

/** One payment an import adds, removes or files elsewhere. */
export type PaymentChange = {
  monthId: string;
  kind: 'added' | 'removed' | 'moved';
  label: string;
  amount: number;
  date: string;
  income: boolean;
  category: string;
  /** Where a moved payment was before. */
  from?: string;
  /** An added payment that has the same amount on the same day as one already there. */
  maybeDuplicate?: boolean;
};

/** A category whose budget an import sets, changes or removes. */
export type PlanChange = { monthId: string; category: string; from: number | null; to: number | null };

export type ImportDiff = { payments: PaymentChange[]; plans: PlanChange[]; newMonths: string[] };

const where = (category: string, sub?: string) => (sub ? `${category} › ${sub}` : category);
const round = (n: number) => Math.round(n * 100) / 100;

/**
 * What an import would change, month by month: the payments it adds (flagging ones that look already there),
 * removes or moves, and the category budgets it changes. Months only in `after` are new, and listed as such.
 */
export function importDiff(before: MonthRecord[], after: MonthRecord[]): ImportDiff {
  const payments: PaymentChange[] = [];
  const plans: PlanChange[] = [];
  const newMonths: string[] = [];
  const old = new Map(before.map((m) => [m.id, m]));
  for (const next of after) {
    const prev = old.get(next.id);
    if (prev === next) continue;
    if (!prev) {
      newMonths.push(next.id);
      continue;
    }
    const catName = (m: MonthRecord, id: string) => m.categories.find((c) => c.id === id)?.name ?? '';
    const prevTx = new Map(prev.transactions.map((x) => [x.id, x]));
    const nextIds = new Set(next.transactions.map((x) => x.id));
    const start = payments.length;
    for (const tx of next.transactions) {
      const was = prevTx.get(tx.id);
      const base = { monthId: next.id, label: tx.subcategory || tx.note || '', amount: tx.amount, date: tx.happenedAt.slice(0, 10), income: tx.kind === 'income', category: where(catName(next, tx.categoryId), tx.subcategory) };
      if (!was) {
        const maybeDuplicate = prev.transactions.some((x) => !nextIds.has(x.id) ? false : x.happenedAt.slice(0, 10) === base.date && Math.abs(x.amount - tx.amount) < 0.005 && (x.kind === 'income') === base.income);
        payments.push({ ...base, kind: 'added', ...(maybeDuplicate ? { maybeDuplicate } : {}) });
        continue;
      }
      const from = where(catName(prev, was.categoryId), was.subcategory);
      if (from !== base.category) payments.push({ ...base, kind: 'moved', from });
    }
    for (const tx of prev.transactions) {
      if (nextIds.has(tx.id)) continue;
      payments.push({ monthId: next.id, kind: 'removed', label: tx.subcategory || tx.note || '', amount: tx.amount, date: tx.happenedAt.slice(0, 10), income: tx.kind === 'income', category: where(catName(prev, tx.categoryId), tx.subcategory) });
    }
    // A month replaced by a file gets new payments for the same ones: a removed and an added payment with the same
    // day, amount and name are one payment, unchanged or moved.
    const here = payments.slice(start);
    for (const gone of here.filter((x) => x.kind === 'removed')) {
      const twin = here.find((x) => x.kind === 'added' && !x.from && x.date === gone.date && Math.abs(x.amount - gone.amount) < 0.005 && x.income === gone.income && x.label.trim().toLowerCase() === gone.label.trim().toLowerCase());
      if (!twin) continue;
      payments.splice(payments.indexOf(gone), 1);
      here.splice(here.indexOf(gone), 1);
      if (twin.category === gone.category) {
        payments.splice(payments.indexOf(twin), 1);
        here.splice(here.indexOf(twin), 1);
      } else Object.assign(twin, { kind: 'moved', from: gone.category, maybeDuplicate: undefined });
    }
    const prevPlan = new Map(prev.categories.map((c) => [c.name.trim().toLowerCase(), c]));
    const seen = new Set<string>();
    for (const c of next.categories) {
      const key = c.name.trim().toLowerCase();
      seen.add(key);
      const was = prevPlan.get(key);
      if (!was) plans.push({ monthId: next.id, category: c.name, from: null, to: round(c.planned) });
      else if (Math.abs(was.planned - c.planned) >= 0.005) plans.push({ monthId: next.id, category: c.name, from: round(was.planned), to: round(c.planned) });
    }
    for (const c of prev.categories) if (!seen.has(c.name.trim().toLowerCase())) plans.push({ monthId: next.id, category: c.name, from: round(c.planned), to: null });
  }
  return { payments, plans, newMonths };
}

/** True when an import changes nothing already in the budget (only adds new months or nothing at all). */
export const onlyNewMonths = (diff: ImportDiff) => !diff.payments.length && !diff.plans.length;
