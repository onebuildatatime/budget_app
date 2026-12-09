import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord } from '../budgetModel';
import { applyLineOffer, lineOffers } from '../src/logic/lineCarry';

const cat = (id: string, name: string, planned: number, lines: Record<string, number> = {}, subs = Object.keys(lines)): Category =>
  ({ id, key: name.toLowerCase(), name, planned, subcategories: subs, subcategoryBudgets: lines, bucket: 'needs', recurring: false }) as unknown as Category;
const month = (id: string, categories: Category[]): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories });

test("last month's line budgets are offered only when they add up to the same plan", () => {
  const nov = month('2026-11', [cat('a', 'Fixed', 540, { Rent: 500, Wifi: 40 }), cat('b', 'Food', 300, { Shop: 250 }), cat('c', 'Old', 90, { Gym: 90 })]);
  const dec = month('2026-12', [cat('a2', 'Fixed', 540, {}, ['wifi']), cat('b2', 'Food', 300), cat('c2', 'Old', 90)]);
  const oct = month('2026-10', [cat('x', 'Fixed', 540)]);
  const offers = lineOffers([dec, nov, oct], '2026-12', new Set(['lines:2026-12:#old:9000']));
  assert.deepEqual(offers.map((o) => [o.category, o.fromMonthId, o.lines]), [['Fixed', '2026-11', [['Rent', 500], ['Wifi', 40]]]], 'Food lines miss the plan; Old was declined; November is past');
  const fixed = applyLineOffer(dec, offers[0]).categories[0];
  assert.deepEqual(fixed.subcategories, ['wifi', 'Rent'], 'a line it has keeps its spelling');
  assert.deepEqual(fixed.subcategoryBudgets, { wifi: 40, Rent: 500 });
  assert.equal(lineOffers([applyLineOffer(dec, offers[0]), nov], '2026-12', new Set()).filter((o) => o.category === 'Fixed').length, 0, 'once it has lines, no offer');
});
