import test from 'node:test';
import assert from 'node:assert/strict';
import { learnCategories, suggestCategory, usualSpending, paceForecast, noteKey } from '../src/logic/smart';
import type { MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number, subcategories: string[] = []) => ({ id, name, planned, subcategories, bucket: 'wants' as const, themeId: 'citrus' as const, recurring: false });
const tx = (id: string, categoryId: string, amount: number, note: string, subcategory?: string) => ({ id, categoryId, amount, note, happenedAt: '2026-01-05T12:00:00Z', recurring: false, ...(subcategory ? { subcategory } : {}) });
const month = (id: string, spentFun: number, extra: ReturnType<typeof tx>[] = []): MonthRecord => ({
  id, currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0,
  categories: [cat(`fun-${id}`, 'Lifestyle and Flex', 300, ['Eating out']), cat(`rec-${id}`, 'Recurring', 900, ['Transport'])],
  transactions: [tx(`a-${id}`, `fun-${id}`, spentFun, 'Emirdag', 'Eating out'), ...extra.map((x) => ({ ...x, id: `${x.id}-${id}`, categoryId: `${x.categoryId}-${id}` }))],
});

test('a note is filed where it usually goes', () => {
  const history = [month('2026-01', 12), month('2026-02', 14, [tx('s', 'rec', 18.9, 'Stib', 'Transport')]), month('2026-03', 11, [tx('s', 'rec', 18.9, 'STIB!', 'Transport')])];
  const learned = learnCategories(history);
  const now = month('2026-04', 0);
  assert.deepEqual(suggestCategory('emirdag', now, learned), { categoryId: 'fun-2026-04', subcategory: 'Eating out', count: 3, sure: true });
  assert.equal(suggestCategory('emi', now, learned)?.categoryId, 'fun-2026-04', 'a few letters are enough');
  assert.equal(suggestCategory('stib', now, learned)?.categoryId, 'rec-2026-04');
  assert.equal(suggestCategory('zz', now, learned), null);
  assert.equal(noteKey('Café  Émirdag!'), 'cafe emirdag');
});

test('a category usually takes the median of its last months, and the pace tells where it ends', () => {
  const history = [month('2026-01', 280), month('2026-02', 420), month('2026-03', 390), month('2026-04', 0)];
  const usual = usualSpending(history, { name: 'Lifestyle and Flex' }, '2026-04');
  assert.deepEqual(usual, { typical: 390, months: 3, over: 2, under: 0 });
  assert.equal(usualSpending(history, { name: 'Lifestyle and Flex' }, '2026-02'), null, 'one month is not a habit');
  assert.deepEqual(paceForecast(150, 300, 0.4), { projected: 375, over: 75 });
  assert.equal(paceForecast(150, 300, 0.1), null, 'too early to tell');
});
