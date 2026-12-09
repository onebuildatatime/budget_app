import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTidyItem, tidyMonth, tidySuggestions } from '../src/logic/tidy';
import type { Category, MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number, subcategories: string[] = [], key?: string): Category =>
  ({ id, name, planned, subcategories, bucket: 'wants', themeId: 'citrus', recurring: false, ...(key ? { key } : {}) });
const tx = (id: string, categoryId: string, amount: number, subcategory?: string, importId?: string) =>
  ({ id, categoryId, amount, note: subcategory ?? '', happenedAt: '2026-12-01T12:00:00Z', recurring: false, ...(subcategory ? { subcategory } : {}), ...(importId ? { importId } : {}) });
const month = (categories: Category[], transactions: MonthRecord['transactions']): MonthRecord =>
  ({ id: '2026-12', currencyCode: 'EUR', monthlyLimit: '3000', updatedAt: 0, categories, transactions });

test('a month cleans itself up: twins, copies in the wrong category, repeated subcategory names', () => {
  const m = month(
    [
      cat('r', 'Recurring', 936.41, ['Gym'], 'recurring'),
      cat('x', 'Fixed and Recurring', 936.41, ['Basicfit Gym Membership', 'Transport']),
      cat('f', 'Family Support', 334, ['Father’s insurance'], 'family-support'),
      cat('e', 'Events', 270, ['Anniversary', 'Father’s insurance', 'India trip fund'], 'events'),
      cat('t', 'Travel', 370, ['India trip fund'], 'travel'),
      cat('s', 'Savings', 192.93, ['VWCE & investments', 'VWCE Investment'], 'savings'),
      cat('h', 'House', 500, ['Groceries', 'groceries'], 'house'),
      cat('l', 'Lifestyle', 400, ['Groceries'], 'lifestyle'),
    ],
    [
      tx('g', 'r', 29.99, 'Gym', 'y1'), tx('stib', 'x', 56, 'Transport'),
      tx('fi', 'f', 154, 'Father’s insurance', 'y2'), tx('fi2', 'e', 154, 'Father’s insurance'),
      tx('it', 't', 200, 'India trip fund', 'y3'), tx('it2', 'e', 200, 'India trip fund'),
      tx('v', 's', 150, 'VWCE & investments', 'y4'), tx('gr', 'l', 12, 'Groceries'),
      tx('c1', 'l', 2.5, 'Coffee'), tx('c2', 'l', 2.5, 'Coffee'),
    ],
  );
  const r = tidyMonth(m);
  assert.equal(r.combined, 1);
  assert.equal(r.removed, 2);
  assert.deepEqual(r.month.categories.map((c) => c.id), ['r', 'f', 'e', 't', 's', 'h', 'l']);
  assert.deepEqual(r.month.categories[0].subcategories, ['Gym', 'Transport'], 'the gym membership name folds into Gym');
  assert.deepEqual(r.month.categories[4].subcategories, ['VWCE & investments']);
  assert.deepEqual(r.month.categories[5].subcategories, ['Groceries'], 'groceries for the house stay');
  assert.deepEqual(r.month.categories[2].subcategories, ['Anniversary'], 'subcategories that only held copies go');
  assert.ok(r.month.transactions.some((t) => t.id === 'c2'), 'two coffees on one day may be real');
  assert.equal(r.month.transactions.find((t) => t.id === 'stib')?.categoryId, 'r');

  const again = tidyMonth(r.month);
  assert.equal(again.month, r.month, 'nothing left to do');
  const undone = tidyMonth(m, new Set(r.keys));
  assert.equal(undone.combined + undone.removed + undone.pruned, 0, 'what the user undid stays undone');
});

test('on its own the tidy-up only makes sure fixes; guesses wait for a yes, one at a time', () => {
  const m = month(
    [cat('r', 'Recurring', 936.41, ['Gym'], 'recurring'), cat('x', 'Fixed and Recurring', 936.41, ['Basicfit Gym Membership']), cat('h', 'House', 500, ['Groceries', 'groceries'], 'house')],
    [tx('a', 'h', 40, 'Groceries', 'row-7'), tx('b', 'h', 40, 'Groceries', 'row-7'), tx('g', 'r', 29.99, 'Gym', 'y1'), tx('g2', 'x', 29.99, 'Gym')],
  );
  const sure = tidyMonth(m, new Set(), 'sure');
  assert.equal(sure.combined, 0);
  assert.deepEqual(sure.month.transactions.map((x) => x.id), ['a', 'g', 'g2']); // only the same imported row twice
  assert.deepEqual(sure.month.categories.find((c) => c.id === 'h')!.subcategories, ['Groceries']);
  assert.equal(sure.month.categories.length, 3);

  const items = tidySuggestions(sure.month, new Set());
  assert.ok(items.some((i) => i.kind === 'combine' && i.keep === 'Recurring' && i.drop === 'Fixed and Recurring'));
  const combine = items.find((i) => i.kind === 'combine')!;
  const after = applyTidyItem(sure.month, combine.key, new Set());
  assert.equal(after.categories.length, 2);
  // Turned down, it's never offered again.
  assert.ok(!tidySuggestions(sure.month, new Set([combine.key])).some((i) => i.key === combine.key));
});
