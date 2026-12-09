import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, INCOME_CATEGORY_ID, type Category, type MonthRecord, type Transaction } from '../budgetModel';
import { hitTotals, searchPayments } from '../src/logic/search';

const cat = { id: 'c', name: 'Household', planned: 300, subcategories: ['Ikea'] } as unknown as Category;
const tx = (id: string, day: string, amount: number, note: string, extra: Partial<Transaction> = {}): Transaction => ({ id, kind: 'expense', categoryId: 'c', amount, note, happenedAt: `${day}T12:00:00.000Z`, recurring: false, ...extra });
const month = (id: string, transactions: Transaction[]): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories: [cat], transactions });

test('search finds payments in every other month by each word, newest first', () => {
  const months = [
    month('2026-10', [tx('a', '2026-10-03', 120, 'Shelf', { subcategory: 'Ikea' }), tx('b', '2026-10-04', 9, 'Coffee')]),
    month('2026-11', [tx('c', '2026-11-20', 30, 'Lamp', { subcategory: 'Ikea' }), tx('r', '2026-11-22', -30, 'Lamp back', { subcategory: 'Ikea' }), tx('s', '2026-11-01', 2500, 'Salary', { kind: 'income', categoryId: INCOME_CATEGORY_ID })]),
    month('2026-12', [tx('d', '2026-12-01', 50, 'Ikea chairs')]),
  ];
  const hits = searchPayments(months, 'ikea household', '2026-12');
  assert.deepEqual(hits.map((h) => h.tx.id), ['r', 'c', 'a'], 'this month is left out; words can match name, line or category');
  assert.deepEqual(hitTotals(hits), { spent: 120, income: 0 }, 'a refund comes off');
  assert.deepEqual(searchPayments(months, 'income').map((h) => h.tx.id), ['s']);
  assert.deepEqual(searchPayments(months, '  '), []);
});
