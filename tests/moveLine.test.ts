import test from 'node:test';
import assert from 'node:assert/strict';
import { moveLine } from '../src/logic/moveLine';
import { usualSubcategory } from '../src/logic/smart';
import type { MonthRecord } from '../budgetModel';

const month = (id: string, withHouse = true): MonthRecord => ({
  id, currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0,
  categories: [
    { id: `l-${id}`, key: 'lifestyle', name: 'Lifestyle', planned: 300, subcategories: ['Groceries', 'Eating out'], subcategoryBudgets: { Groceries: 40 }, bucket: 'wants', themeId: 'citrus', recurring: false },
    ...(withHouse ? [{ id: `h-${id}`, key: 'household', name: 'Household', planned: 500, subcategories: ['groceries', 'Cleaning'], subcategoryBudgets: { groceries: 172 }, bucket: 'needs' as const, themeId: 'citrus', recurring: false }] : []),
  ],
  transactions: [
    { id: `a-${id}`, kind: 'expense', categoryId: `l-${id}`, subcategory: 'Groceries', amount: 12.15, note: 'Bananas', happenedAt: `${id}-05T12:00:00Z`, recurring: false },
    { id: `b-${id}`, kind: 'expense', categoryId: `l-${id}`, subcategory: 'Eating out', amount: 5.8, note: '', happenedAt: `${id}-06T12:00:00Z`, recurring: false },
    ...(withHouse ? [{ id: `c-${id}`, kind: 'expense' as const, categoryId: `h-${id}`, subcategory: 'groceries', amount: 172, note: '', happenedAt: `${id}-01T12:00:00Z`, recurring: false }] : []),
  ],
} as MonthRecord);

test('a line moves with its payments into another category in every month, keeping that category’s spelling and budget', () => {
  const months = [month('2026-10'), month('2026-11'), month('2023-08', false)];
  const out = moveLine(months, '#lifestyle', 'groceries', '#household');
  assert.equal(out.moved, 2);
  assert.deepEqual(out.skipped, ['2023-08']);
  const [oct] = out.months;
  assert.deepEqual(oct.categories[0].subcategories, ['Eating out']);
  assert.deepEqual(oct.categories[0].subcategoryBudgets, {});
  assert.deepEqual(oct.categories[1].subcategories, ['groceries', 'Cleaning']);
  assert.deepEqual(oct.categories[1].subcategoryBudgets, { groceries: 172 });
  assert.deepEqual(oct.transactions.map((x) => [x.categoryId, x.subcategory]), [['h-2026-10', 'groceries'], ['l-2026-10', 'Eating out'], ['h-2026-10', 'groceries']]);
  assert.equal(out.months[2], months[2], 'a month without the other category is left alone');
});

test('a line’s usual amount comes from its own category, not a same-named line elsewhere', () => {
  const months = [month('2026-10'), month('2026-11')];
  assert.equal(usualSubcategory(months, 'Groceries', '2026-12', 6, '#lifestyle'), 12.15);
  assert.equal(usualSubcategory(months, 'Groceries', '2026-12', 6, '#household'), 172);
});
