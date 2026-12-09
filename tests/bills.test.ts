import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord } from '../budgetModel';
import { isBillsCategory, rememberBillBudgets } from '../src/logic/bills';

test('bills categories are known by name or by repeating', () => {
  assert.ok(isBillsCategory({ name: 'Fixed and Recurring', recurring: false }));
  assert.ok(isBillsCategory({ name: 'Bills', recurring: false }));
  assert.ok(isBillsCategory({ name: 'Home', recurring: true }));
  assert.ok(!isBillsCategory({ name: 'Groceries', recurring: false }));
  assert.ok(!isBillsCategory({ name: 'Billiards club', recurring: false }));
});


const fixed = (id: string, planned: number, lines: Record<string, number>) =>
  ({ id, key: 'fixed', name: 'Fixed and Recurring', planned, subcategories: Object.keys(lines), subcategoryBudgets: lines, recurring: false }) as unknown as Category;
const month = (id: string, c: Category): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories: [c] });

test("a bill gets last month's budget back when it fills the category's gap exactly", () => {
  const dec = month('2026-12', fixed('d', 936.41, { Transport: 59.5, Rent: 742.13, Gym: 29.99, Other: 104.79 }));
  const jan = month('2027-01', fixed('j', 936.41, { Transport: 56, Rent: 742.13, Gym: 29.99, Other: 104.79 }));
  const [, after] = rememberBillBudgets([dec, jan], ['2027-01']);
  assert.equal(after.categories[0].subcategoryBudgets!.Transport, 59.5);
  assert.equal(rememberBillBudgets([dec, jan], [])[1], jan, 'only months just imported');
  // Two bills that could each fill the gap: no guess.
  const dec2 = month('2026-12', fixed('d', 100, { A: 53.5, B: 46.5 }));
  const jan2 = month('2027-01', fixed('j', 100, { A: 50, B: 43 }));
  assert.equal(rememberBillBudgets([dec2, jan2], ['2027-01'])[1], jan2);
  // No exact fit: nothing changes.
  const jan3 = month('2027-01', fixed('j', 940, { Transport: 56, Rent: 742.13, Gym: 29.99, Other: 104.79 }));
  assert.equal(rememberBillBudgets([dec, jan3], ['2027-01'])[1], jan3);
});
