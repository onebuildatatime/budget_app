import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeBookMonths } from '../src/logic/books';
import type { MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number, subcategories: string[] = []) => ({ id, name, planned, subcategories, bucket: 'wants' as const, themeId: 'citrus' as const, recurring: false });
const tx = (id: string, categoryId: string, amount: number, day: string, extra = {}) => ({ id, categoryId, amount, note: '', happenedAt: `${day}T12:00:00.000Z`, recurring: false, ...extra });
const month = (id: string, categories: ReturnType<typeof cat>[], transactions: ReturnType<typeof tx>[]): MonthRecord => ({ id, currencyCode: 'EUR', monthlyLimit: '1000', updatedAt: 0, categories, transactions });

const full = [
  month('2026-11', [cat('f1', 'Food', 300)], [tx('a', 'f1', 10, '2026-11-02')]),
  month('2026-12', [cat('f2', 'Food', 300)], [tx('b', 'f2', 12, '2026-12-03', { importId: 'x1' })]),
];
const separate = [
  month('2026-12', [cat('s1', 'food', 350, ['Kebab']), cat('s2', 'Gifts', 100)], [
    tx('c', 's1', 12, '2026-12-03'),
    tx('d', 's1', 8, '2026-12-05', { subcategory: 'Kebab' }),
    tx('e', 's2', 40, '2026-12-20'),
  ]),
  month('2027-01', [cat('s3', 'Food', 300)], [tx('g', 's3', 5, '2027-01-02')]),
];

test('adding merges new payments into matching categories and skips doubles', () => {
  const r = mergeBookMonths(full, separate, 'add');
  assert.deepEqual([r.added, r.skipped, r.newMonths], [3, 1, 1]);
  const dec = r.months.find((m) => m.id === '2026-12')!;
  assert.deepEqual(dec.categories.map((c) => [c.name, c.planned]), [['Food', 350], ['Gifts', 100]], 'the merged-in plan is the newer one; a missing category is added');
  assert.deepEqual(dec.categories[0].subcategories, ['Kebab']);
  assert.equal(dec.transactions.find((t) => t.amount === 8)?.categoryId, 'f2');
  assert.deepEqual(r.months.map((m) => m.id), ['2026-11', '2026-12', '2027-01']);
});

test('replacing uses the other budget’s month as it is', () => {
  const r = mergeBookMonths(full, separate, 'replace');
  assert.equal(r.replaced, 1);
  const dec = r.months.find((m) => m.id === '2026-12')!;
  assert.deepEqual(dec.transactions.map((t) => t.id), ['c', 'd', 'e']);
  assert.equal(r.months.find((m) => m.id === '2026-11')!.transactions.length, 1, 'other months are untouched');
});
