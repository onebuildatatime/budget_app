import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord, type Transaction } from '../budgetModel';
import { recentPayments } from '../src/logic/smart';

const cat = { id: 'c', key: 'food', name: 'Food', planned: 300, subcategories: ['Lidl'] } as unknown as Category;
const tx = (id: string, day: string, amount: number, note = '', subcategory?: string): Transaction => ({ id, kind: 'expense', categoryId: 'c', amount, note, ...(subcategory ? { subcategory } : {}), happenedAt: `${day}T12:00:00.000Z`, recurring: false });
const month = (id: string, transactions: Transaction[]): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories: [cat], transactions });

test('recent payments are the newest, each once, from this month and the one before', () => {
  const nov = month('2026-11', [tx('a', '2026-11-28', 12, 'Bakery')]);
  const dec = month('2026-12', [tx('b', '2026-12-02', 40, '', 'Lidl'), tx('c', '2026-12-05', 40, '', 'Lidl'), tx('d', '2026-12-06', -5, 'Refund'), tx('e', '2026-12-07', 3.5, 'Coffee')]);
  const oct = month('2026-10', [tx('z', '2026-10-30', 99, 'Old')]);
  assert.deepEqual(recentPayments([oct, nov, dec], '2026-12').map((r) => [r.note, r.subcategory, r.amount]), [['Coffee', undefined, 3.5], ['', 'Lidl', 40], ['Bakery', undefined, 12]]);
});
