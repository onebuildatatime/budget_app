import test from 'node:test';
import assert from 'node:assert/strict';
import { linkCategoryKeys, keyFromName } from '../src/logic/sameCategory';
import type { Category, MonthRecord } from '../budgetModel';

const cat = (name: string, key?: string, subcategories: string[] = []): Category =>
  ({ id: `${name}-${key ?? ''}`, name, planned: 100, subcategories, bucket: 'needs', themeId: 'citrus', recurring: false, ...(key ? { key } : {}) }) as Category;
const month = (id: string, categories: Category[]): MonthRecord => ({ id, currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0, categories, transactions: [] }) as MonthRecord;

test('keys made from names match the yearly files', () => {
  assert.equal(keyFromName('Health & Wellness'), 'health-wellness');
  assert.equal(keyFromName('Father’s insurance'), 'fathers-insurance');
});

test('a category imported from a sheet links to the alike category of the month before, keeping its own name', () => {
  const months = [
    month('2026-11', [cat('Recurring', 'fixed-and-recurring', ['Home/Rent']), cat('Shared household and living', 'household', ['Groceries'])]),
    month('2026-12', [cat('Fixed and Recurring', undefined, ['Home/Rent']), cat('Household', undefined, ['Groceries']), cat('Lawyer')]),
  ];
  const [, dec] = linkCategoryKeys(months);
  assert.deepEqual(dec.categories.map((c) => [c.name, c.key]), [['Fixed and Recurring', 'fixed-and-recurring'], ['Household', 'household'], ['Lawyer', 'lawyer']]);
});

test('months with every category keyed are returned untouched', () => {
  const months = [month('2026-11', [cat('Recurring', 'recurring')])];
  assert.equal(linkCategoryKeys(months), months);
});

test('two categories in one month never share a key', () => {
  const months = [
    month('2026-11', [cat('Recurring', 'recurring')]),
    month('2026-12', [cat('Recurring'), cat('Fixed and Recurring')]),
  ];
  const keys = linkCategoryKeys(months)[1].categories.map((c) => c.key);
  assert.equal(new Set(keys).size, 2);
  assert.equal(keys[0], 'recurring');
});
