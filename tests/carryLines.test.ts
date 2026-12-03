import test from 'node:test';
import assert from 'node:assert/strict';
import { carryLines, lineKey } from '../src/logic/carryLines';
import type { MonthRecord } from '../budgetModel';

const month = (id: string, subcategories: string[]): MonthRecord => ({
  id, currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0, transactions: [],
  categories: [{ id: `c-${id}`, key: 'recurring', name: 'Recurring', planned: 900, subcategories, bucket: 'needs', themeId: 'citrus', recurring: false }],
});

test('last month’s lines carry into this month and on, not into the past', () => {
  const months = [month('2026-10', ['Rent', 'Insurance', 'Trip']), month('2026-11', ['Rent', 'Insurance', 'Gym']), month('2026-12', ['Gym', 'Transport']), month('2027-01', ['Gym'])];
  months[1].categories[0].subcategories.push('Trip 2026');
  const out = carryLines(months, '2026-12');
  assert.equal(out[0], months[0]);
  assert.equal(out[1], months[1]);
  assert.deepEqual(out[2].categories[0].subcategories, ['Gym', 'Transport', 'Rent', 'Insurance']);
  assert.deepEqual(out[3].categories[0].subcategories, ['Gym', 'Rent', 'Insurance']);
  assert.equal(carryLines(out, '2026-12')[2], out[2]);
});

test('a line the user removed stays removed', () => {
  const months = [month('2026-10', ['Rent', 'Charity']), month('2026-11', ['Rent', 'Charity']), month('2026-12', [])];
  const out = carryLines(months, '2026-12', new Set([lineKey('2026-12', '#recurring', 'Charity')]));
  assert.deepEqual(out[2].categories[0].subcategories, ['Rent']);
});
