import test from 'node:test';
import assert from 'node:assert/strict';
import { importDiff } from '../src/logic/importDiff';
import type { Category, MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number): Category => ({ id, name, planned, subcategories: [], bucket: 'wants', themeId: 'citrus', recurring: false });
const tx = (id: string, categoryId: string, amount: number, day: string, subcategory?: string) =>
  ({ id, categoryId, amount, note: '', happenedAt: `2026-12-${day}T12:00:00Z`, recurring: false, ...(subcategory ? { subcategory } : {}) });
const month = (id: string, categories: Category[], transactions: MonthRecord['transactions']): MonthRecord =>
  ({ id, currencyCode: 'EUR', monthlyLimit: '3000', updatedAt: 0, categories, transactions });

test('an import is described payment by payment before it is written', () => {
  const before = [month('2026-12', [cat('h', 'Household', 500), cat('l', 'Lifestyle', 266.56)], [tx('a', 'h', 172, '01', 'Groceries'), tx('b', 'l', 12.15, '01', 'Small unexpected'), tx('c', 'l', 5.8, '02')])];
  const after = [
    month('2026-12', [cat('h', 'Household', 520), cat('f', 'Family Support', 180)], [
      tx('a', 'h', 172, '01', 'Groceries'),
      tx('b', 'h', 12.15, '01', 'Small unexpected'), // moved
      tx('n', 'f', 180, '01', 'India monthly transfer'), // new
      tx('d', 'h', 172, '01', 'Groceries 2'), // same day and amount as one already there
    ]),
    month('2027-01', [], []),
  ];
  const diff = importDiff(before, after);
  assert.deepEqual(diff.newMonths, ['2027-01']);
  const kinds = diff.payments.map((x) => `${x.kind}:${x.label || x.category}${x.maybeDuplicate ? '?' : ''}`);
  assert.deepEqual(kinds.sort(), ['added:Groceries 2?', 'added:India monthly transfer', 'moved:Small unexpected', 'removed:Lifestyle'].sort());
  assert.equal(diff.payments.find((x) => x.kind === 'moved')!.from, 'Lifestyle › Small unexpected');
  assert.deepEqual(diff.plans.map((x) => `${x.category}:${x.from}->${x.to}`).sort(), ['Family Support:null->180', 'Household:500->520', 'Lifestyle:266.56->null']);
});

test('an unchanged budget shows nothing to check', () => {
  const m = month('2026-12', [cat('h', 'Household', 500)], [tx('a', 'h', 1, '01')]);
  const diff = importDiff([m], [m]);
  assert.equal(diff.payments.length + diff.plans.length + diff.newMonths.length, 0);
});

test('a month replaced by its file shows only what really differs', () => {
  const before = [month('2026-12', [cat('h', 'Household', 500), cat('l', 'Lifestyle', 266.56)], [tx('a', 'h', 172, '01', 'Groceries'), tx('b', 'l', 12.15, '01', 'Small unexpected'), tx('c', 'l', 9, '03', 'Coffee')])];
  const after = [month('2026-12', [cat('h2', 'Household', 500), cat('l2', 'Lifestyle', 266.56)], [tx('x', 'h2', 172, '01', 'Groceries'), tx('y', 'h2', 12.15, '01', 'Small unexpected')])];
  const diff = importDiff(before, after);
  assert.deepEqual(diff.payments.map((x) => `${x.kind}:${x.label}`).sort(), ['moved:Small unexpected', 'removed:Coffee']);
  assert.equal(diff.plans.length, 0);
});
