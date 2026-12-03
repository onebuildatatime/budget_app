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

test('lines without a budget get what they usually cost, here and after, leaving set budgets alone', async () => {
  const { monthUnbudgeted, fillUsualLines } = await import('../src/logic/lineBudgets');
  const paid = (id: string, sub: string, amount: number) => ({ id, categoryId: `c-${id.slice(0, 7)}`, subcategory: sub, amount, note: '', happenedAt: `${id.slice(0, 7)}-05T12:00:00Z`, recurring: false });
  const m = (id: string, budgets: Record<string, number>, tx: ReturnType<typeof paid>[] = []): MonthRecord => ({ ...month(id, ['Rent', 'Gym']), transactions: tx, categories: [{ ...month(id, ['Rent', 'Gym']).categories[0], subcategoryBudgets: budgets }] });
  const months = [m('2026-10', {}, [paid('2026-10a', 'Rent', 742)]), m('2026-11', {}, [paid('2026-11a', 'Rent', 742)]), m('2026-12', { Gym: 30 }), m('2027-01', {})];
  const open = monthUnbudgeted(months, '2026-12');
  assert.deepEqual(open.map((x) => x.lines), [[{ name: 'Rent', usual: 742 }]]);
  const out = fillUsualLines(months, '2026-12', new Map([['#recurring', open[0].lines]]));
  assert.deepEqual(out[2].categories[0].subcategoryBudgets, { Gym: 30, Rent: 742 });
  assert.deepEqual(out[3].categories[0].subcategoryBudgets, { Rent: 742 });
  assert.equal(out[1], months[1], 'the past is left alone');
});

test('a line marked as needing no budget is not asked about again, in any month', async () => {
  const { monthUnbudgeted, noLineKey } = await import('../src/logic/lineBudgets');
  const paid = (id: string, amount: number) => ({ id, categoryId: `c-${id.slice(0, 7)}`, subcategory: 'Gym', amount, note: '', happenedAt: `${id.slice(0, 7)}-05T12:00:00Z`, recurring: false });
  const months = [{ ...month('2026-10', ['Gym']), transactions: [paid('2026-10a', 29.99)] }, { ...month('2026-11', ['Gym']), transactions: [paid('2026-11a', 29.99)] }, month('2026-12', ['Gym'])];
  assert.equal(monthUnbudgeted(months, '2026-12').length, 1);
  assert.deepEqual(monthUnbudgeted(months, '2026-12', [noLineKey(months[2].categories[0], ' gym ')]), []);
});
