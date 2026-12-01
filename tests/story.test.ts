import test from 'node:test';
import assert from 'node:assert/strict';
import { monthStory, yearStory } from '../src/logic/story';
import { isOver } from '../src/logic/over';
import type { MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number) => ({ id, name, planned, subcategories: [], bucket: 'needs' as const, themeId: 'citrus' as const, recurring: false });
const tx = (id: string, categoryId: string, amount: number, day: string) => ({ id, categoryId, amount, note: '', happenedAt: `${day}T12:00:00`, recurring: false });

test('over budget only counts when it matters', () => {
  assert.equal(isOver(232, 230), false, '€2 over a €230 plan is on budget');
  assert.equal(isOver(238.44, 230), true);
  assert.equal(isOver(1030, 1000), true, '2% of €1,000 is €20');
  assert.equal(isOver(1015, 1000), false);
});

test('a month story says what is left, what is over and how it compares', () => {
  const nov: MonthRecord = { id: '2026-11', currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0, categories: [cat('h', 'Health', 230), cat('l', 'Life', 400)], transactions: [tx('a', 'l', 300, '2026-11-01'), tx('b', 'l', 50, '2026-11-20')] };
  const dec: MonthRecord = { ...nov, id: '2026-12', transactions: [tx('c', 'h', 238.44, '2026-12-01'), tx('d', 'l', 20, '2026-12-02')] };
  const s = monthStory(dec, nov, new Date(2026, 11, 2, 9));
  assert.equal(Math.round(s.left), 372);
  assert.equal(s.daysLeft, 30);
  assert.deepEqual(s.over.map((o) => o.name), ['Health']);
  assert.equal(Math.round(s.vsLast!), Math.round(258.44 - 300), 'against November by its second day');
});

test('a year story names what drove it over', () => {
  const row = (name: string, plannedToDate: number, spentPlanned: number) => ({ id: name, name, planned: plannedToDate, plannedToDate, spent: spentPlanned, spentPlanned, unknownSpent: 0, months: [], subcategories: [], lastYear: { planned: 0, spent: 0 } });
  const s = yearStory([row('Travel', 3000, 5300), row('Tax', 500, 3700), row('Life', 6000, 5500)] as never);
  assert.equal(Math.round(s.gap), 5000);
  assert.deepEqual(s.drivers.map((d) => d.name), ['Tax', 'Travel']);
});
