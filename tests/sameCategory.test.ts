import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryLikeness, combineCategories, duplicateCategories, LIKE } from '../src/logic/sameCategory';
import { mergeBookMonths } from '../src/logic/books';
import type { Category, MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number, subcategories: string[] = [], key?: string): Category =>
  ({ id, name, planned, subcategories, bucket: 'wants', themeId: 'citrus', recurring: false, ...(key ? { key } : {}) });

test('names that mean the same category match', () => {
  const like = (a: Category, b: Category) => categoryLikeness(a, b) >= LIKE;
  assert.ok(like(cat('a', 'Family Support', 334, [], 'family-support'), cat('b', 'Family Support', 180)), 'key and name');
  assert.ok(like(cat('a', 'Recurring', 0, [], 'recurring'), cat('b', 'Fixed and Recurring', 0)));
  assert.ok(like(cat('a', 'Shared household and living', 0, [], 'shared-household'), cat('b', 'Household', 0)));
  assert.ok(like(cat('a', 'Lifestyle and Flex', 0, [], 'lifestyle-flex'), cat('b', 'Lifestyle & Personal', 0)));
  assert.ok(like(cat('a', 'Health & Wellness', 0, [], 'supplements'), cat('b', 'Health & Wellness', 0)));
  assert.ok(like(cat('a', 'Events', 0, ['Christmas and New Year', 'Anniversary'], 'events'), cat('b', 'Planned Expenses & Gifts', 0, ['Christmas and new year', 'Birthdays'])), 'by subcategories');
  assert.ok(!like(cat('a', 'Travel', 0, [], 'travel'), cat('b', 'Savings & Investments', 0)));
  assert.ok(!like(cat('a', 'Shared household', 0, ['Groceries', 'Cleaning', 'Ikea']), cat('b', 'Lifestyle', 0, ['Groceries', 'Haircuts', 'Eating out'])), 'one shared subcategory is not enough');
  assert.ok(!like(cat('a', 'Recurring', 0, [], 'recurring'), cat('b', 'Fixed', 0, [], 'fixed')), 'two different keys');
});

const month = (categories: Category[], transactions: MonthRecord['transactions'] = []): MonthRecord =>
  ({ id: '2026-12', currencyCode: 'EUR', monthlyLimit: '3000', updatedAt: 0, categories, transactions });
const tx = (id: string, categoryId: string, amount: number, subcategory?: string) =>
  ({ id, categoryId, amount, note: id, happenedAt: '2026-11-25T12:00:00Z', recurring: false, ...(subcategory ? { subcategory } : {}) });

test('a worksheet merged into a yearly month lands in the same categories', () => {
  const yearly = month([cat('r', 'Recurring', 936.41, ['Gym'], 'recurring'), cat('f', 'Family Support', 334, ['India transfer'], 'family-support')]);
  const sheet = month([cat('x', 'Fixed and Recurring', 936.41, ['Netflix']), cat('y', 'Family Support', 180)], [tx('n', 'x', 13.99, 'Netflix'), tx('t', 'y', 180)]);
  const { months } = mergeBookMonths([yearly], [sheet], 'add');
  assert.deepEqual(months[0].categories.map((c) => c.name), ['Recurring', 'Family Support']);
  assert.deepEqual(months[0].transactions.map((t) => t.categoryId), ['r', 'f']);
  assert.deepEqual(months[0].categories[0].subcategories, ['Gym', 'Netflix']);
});

test('duplicates already in a month can be found and combined', () => {
  const m = month(
    [cat('r', 'Recurring', 936.41, ['Gym'], 'recurring'), cat('x', 'Fixed and Recurring', 936.41, ['gym', 'Netflix']), cat('t', 'Travel', 370, [], 'travel')],
    [tx('a', 'x', 29.99, 'gym'), tx('b', 'r', 10)],
  );
  const pairs = duplicateCategories(m);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].keep.id, 'r', 'the one with history is kept');
  const combined = combineCategories(m, pairs[0].keep.id, pairs[0].drop.id);
  assert.deepEqual(combined.categories.map((c) => c.id), ['r', 't']);
  assert.equal(combined.categories[0].planned, 936.41, 'the budget is not counted twice');
  assert.deepEqual(combined.categories[0].subcategories, ['Gym', 'Netflix']);
  assert.deepEqual(combined.transactions.map((t) => [t.categoryId, t.subcategory]), [['r', 'Gym'], ['r', undefined]]);
});
