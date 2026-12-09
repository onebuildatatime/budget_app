import { transactionLabel, type MonthRecord, type Transaction } from '../../budgetModel';

export type PaymentHit = { monthId: string; tx: Transaction; categoryName: string };

/** The words a payment is found by: its name, line, category and amount. */
export const paymentText = (tx: Transaction, categoryName = '') =>
  [tx.note, transactionLabel(tx), tx.subcategory, categoryName, String(Math.abs(tx.amount))].join(' ').toLowerCase();

/**
 * Payments in every month but `except` that match `query` (each word somewhere in the payment), newest first.
 * Income is matched by "income" too.
 */
export function searchPayments(months: MonthRecord[], query: string, except?: string, incomeWord = 'income'): PaymentHit[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: PaymentHit[] = [];
  for (const m of months) {
    if (m.id === except) continue;
    const names = new Map(m.categories.map((c) => [c.id, c.name]));
    for (const tx of m.transactions) {
      const categoryName = tx.kind === 'income' ? incomeWord : names.get(tx.categoryId) ?? '';
      const text = paymentText(tx, categoryName);
      if (words.every((w) => text.includes(w))) hits.push({ monthId: m.id, tx, categoryName });
    }
  }
  return hits.sort((a, b) => b.tx.happenedAt.localeCompare(a.tx.happenedAt));
}

/** What the hits add up to: money out (refunds taken off) and money in. */
export function hitTotals(hits: PaymentHit[]) {
  let spent = 0;
  let income = 0;
  for (const { tx } of hits) if (tx.kind === 'income') income += tx.amount; else spent += tx.amount;
  return { spent: Math.round(spent * 100) / 100, income: Math.round(income * 100) / 100 };
}
