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
