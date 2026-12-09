import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, getTotalIncome, getTotalSpent, INCOME_CATEGORY_ID, type MonthRecord } from '../budgetModel';
import { isRefund, refundsIntoCategories } from '../src/logic/refunds';

test('refunds stored as income by an older version go back to their category and line', () => {
  const month: MonthRecord = {
    ...createEmptyMonth('2026-01', '0', 'EUR'),
    categories: [{ id: 'c1', key: 'fun', name: 'Fun', planned: 100, subcategories: ['Shoes'], subRaw: { Shoes: { subcategory_id: 'fun/shoes' } }, bucket: 'wants', recurring: false } as unknown as MonthRecord['categories'][number]],
    transactions: [
      { id: 'a', kind: 'expense', categoryId: 'c1', subcategory: 'Shoes', amount: 80, note: 'Shoes', happenedAt: '2026-01-05T12:00:00.000Z', recurring: false },
      { id: 'b', kind: 'income', categoryId: INCOME_CATEGORY_ID, amount: 30, note: 'Returned', happenedAt: '2026-01-09T12:00:00.000Z', recurring: false, raw: { transaction_kind: 'refund', category_id: 'fun', subcategory_id: 'fun/shoes' } },
      { id: 'c', kind: 'income', categoryId: INCOME_CATEGORY_ID, amount: 15, note: 'Lost key', happenedAt: '2026-01-09T12:00:00.000Z', recurring: false, raw: { transaction_kind: 'refund', category_id: 'gone' } },
    ],
  };
  const [fixed] = refundsIntoCategories([month]);
  const back = fixed.transactions.find((x) => x.id === 'b')!;
  assert.deepEqual([back.kind, back.categoryId, back.subcategory, back.amount], ['expense', 'c1', 'Shoes', -30]);
  assert.ok(isRefund(back));
  assert.equal(getTotalSpent(fixed), 50, 'spending is 80 less the 30 back');
  assert.equal(getTotalIncome(fixed), 15, 'a refund whose category is not in the month stays income');
  assert.equal(refundsIntoCategories([fixed])[0], fixed, 'nothing left to move: the same month');
});
