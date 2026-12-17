import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord } from '../budgetModel';
import { setCategoryKind } from '../src/logic/categoryKind';
import { isSavingsCategory } from '../src/logic/over';
import { isRepayCategory } from '../src/logic/trips';

const cat = (id: string, name: string, extra: Partial<Category> = {}) => ({ id, name, planned: 100, subcategories: [], bucket: 'needs', themeId: 'citrus', recurring: false, ...extra }) as Category;
const month = (id: string, categories: Category[]): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories });

test('your choice of what a category is beats its name, in every month', () => {
  assert.equal(isSavingsCategory(cat('a', 'MeDirect')), false, 'a bank name says nothing');
  assert.equal(isSavingsCategory(cat('a', 'MeDirect', { saving: true })), true);
  assert.equal(isSavingsCategory(cat('a', 'Savings & Investments', { saving: false })), false);
  assert.equal(isRepayCategory(cat('a', 'Tax repay EMI')), false);
  assert.equal(isRepayCategory(cat('a', 'Lent to Sam', { repay: true })), true);

  const months = [month('2026-01', [cat('a', 'MeDirect'), cat('b', 'Food')]), month('2026-02', [cat('c', 'medirect ')]), month('2026-03', [cat('d', 'Food')])];
  const next = setCategoryKind(months, months[1].categories[0], { saving: true });
  assert.equal(next[0].categories[0].saving, true, 'earlier months too');
  assert.equal(next[1].categories[0].saving, true);
  assert.equal(next[0].categories[1].saving, undefined);
  assert.equal(next[2], months[2], 'months without it untouched');
  assert.equal('saving' in setCategoryKind(next, months[1].categories[0], {})[0].categories[0], false, 'cleared again: the name decides');
});

test('a month\'s story never calls saving more "over"', async () => {
  const { monthStory } = await import('../src/logic/story');
  const m: MonthRecord = { ...month('2026-12', [cat('s', 'Savings & Investments'), cat('f', 'Food')]), transactions: [
    { id: '1', kind: 'expense', categoryId: 's', amount: 150, note: '', happenedAt: '2026-12-01T12:00:00.000Z', recurring: false },
    { id: '2', kind: 'expense', categoryId: 'f', amount: 150, note: '', happenedAt: '2026-12-02T12:00:00.000Z', recurring: false },
  ] };
  assert.deepEqual(monthStory(m, undefined, new Date(2026, 11, 20)).over.map((x) => x.name), ['Food']);
});
