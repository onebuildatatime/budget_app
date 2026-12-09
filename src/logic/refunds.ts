import type { MonthRecord, Transaction } from '../../budgetModel';

/**
 * A refund is money back on something bought: a payment with a minus amount, in the category (and line) it came
 * back to, so every total that adds up a category's payments takes it off. It is not income.
 */
export const isRefund = (tx: Transaction) => tx.kind !== 'income' && tx.amount < 0;

/**
 * Refunds from yearly files imported before refunds had their own place were stored as income. Each one whose
 * category is in its month goes back there (and to its line), as a minus payment.
 */
export function refundsIntoCategories(months: MonthRecord[]): MonthRecord[] {
  return months.map((month) => {
    let changed = false;
    const transactions = month.transactions.map((tx) => {
      const raw = tx.raw;
      if (tx.kind !== 'income' || raw?.transaction_kind !== 'refund' || !raw.category_id) return tx;
      const category = month.categories.find((c) => c.key === raw.category_id);
      if (!category) return tx;
      const line = raw.subcategory_id ? Object.entries(category.subRaw ?? {}).find(([, r]) => r.subcategory_id === raw.subcategory_id)?.[0] : undefined;
      changed = true;
      const { subcategory: _income, ...rest } = tx;
      return { ...rest, kind: 'expense' as const, categoryId: category.id, amount: -Math.abs(tx.amount), ...(line ? { subcategory: line } : {}) };
    });
    return changed ? { ...month, transactions } : month;
  });
}
