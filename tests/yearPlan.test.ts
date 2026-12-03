import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRaises, yearRaises } from '../src/logic/yearPlan';
import type { MonthRecord } from '../budgetModel';

const month = (id: string, travel: number, spent: number, saving = 100, savedSpent = 300): MonthRecord => ({
  id, currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0,
  categories: [
    { id: `t-${id}`, key: 'travel', name: 'Travel', planned: travel, subcategories: [], bucket: 'wants', themeId: 'citrus', recurring: false },
    { id: `s-${id}`, key: 'savings', name: 'Savings', planned: saving, subcategories: [], bucket: 'savings', themeId: 'citrus', recurring: false },
  ],
  transactions: [
    { id: `a-${id}`, kind: 'expense', categoryId: `t-${id}`, amount: spent, note: '', happenedAt: `${id}-05T12:00:00Z`, recurring: false },
    { id: `b-${id}`, kind: 'expense', categoryId: `s-${id}`, amount: savedSpent, note: '', happenedAt: `${id}-05T12:00:00Z`, recurring: false },
  ],
} as MonthRecord);

test('a year of spending above plan suggests planning what it really costs; savings and the month under way are left out', () => {
  const months = [month('2026-10', 250, 480.5), month('2026-11', 260, 488), month('2026-12', 260, 2000)];
  const raises = yearRaises(months, 2026, '2026-12');
  assert.deepEqual(raises.map((r) => [r.name, r.planned, r.spent, r.to]), [['Travel', 255, 484.25, 484.25]]);
  assert.deepEqual(yearRaises([month('2026-10', 250, 255)], 2026, '2026-12'), [], 'a few euros over is not worth a change');
});

test('raises reach only the months given and never lower a plan', () => {
  const months = [month('2027-01', 300, 0), month('2027-02', 600, 0), month('2026-12', 260, 0)];
  const raise = [{ identity: '#travel', name: 'Travel', planned: 255, spent: 484.25, to: 484.25 }];
  const out = applyRaises(months, ['2027-01', '2027-02'], raise);
  assert.equal(out[0].categories[0].planned, 484.25);
  assert.equal(out[1], months[1], 'a higher plan stays');
  assert.equal(out[2], months[2], 'other months are untouched');
});
