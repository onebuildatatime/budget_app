import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord, type Transaction } from '../budgetModel';
import { billsToCome, monthWrap, tripInsights } from '../src/logic/wrapUps';

const cat = (id: string, name: string, planned: number, subcategories: string[] = [], subcategoryBudgets: Record<string, number> = {}) =>
  ({ id, key: name.toLowerCase(), name, planned, subcategories, subcategoryBudgets, recurring: false }) as unknown as Category;
const tx = (id: string, categoryId: string, amount: number, day: string, subcategory?: string, note = ''): Transaction =>
  ({ id, kind: 'expense', categoryId, amount, note, ...(subcategory ? { subcategory } : {}), happenedAt: `${day}T12:00:00.000Z`, recurring: false });
const month = (id: string, categories: Category[], transactions: Transaction[]): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories, transactions });

test('bills paid last month and not yet this month are still to come', () => {
  const nov = month('2026-11', [cat('f1', 'Fixed and Recurring', 900, ['Rent', 'Engie', 'Gym'])], [tx('a', 'f1', 742.13, '2026-11-03', 'Rent'), tx('b', 'f1', 39, '2026-11-04', 'Engie'), tx('c', 'f1', 29.99, '2026-11-01', 'Gym')]);
  const dec = month('2026-12', [cat('f2', 'Fixed and Recurring', 900, ['Rent', 'Engie', 'Gym'], { Engie: 41 })], [tx('d', 'f2', 742.13, '2026-12-03', 'Rent')]);
  assert.deepEqual(billsToCome(dec, nov).map((b) => [b.line, b.amount]), [['Engie', 41], ['Gym', 29.99]], "this month's budget when it has one");
  assert.deepEqual(billsToCome(dec, undefined), []);
});

test('a month wrap-up says what went over, what was left and what was saved', () => {
  const m = month('2026-11', [cat('a', 'Food', 300), cat('b', 'Fun', 100), cat('c', 'Savings & Investments', 200)], [tx('1', 'a', 360, '2026-11-02'), tx('2', 'b', 20, '2026-11-03'), tx('3', 'c', 230, '2026-11-01')]);
  const w = monthWrap(m);
  assert.deepEqual([w.spent, w.planned, w.saved], [610, 600, 230]);
  assert.deepEqual(w.over, [{ name: 'Food', by: 60 }], 'saving more is not over');
  assert.deepEqual(w.under, [{ name: 'Fun', by: 80 }]);
});

test('trip insights split before, during and after, per day and by category', () => {
  const m = month('2026-05', [cat('t', 'Transportation', 0), cat('f', 'Food', 0)], [
    tx('1', 't', 520, '2026-05-03', undefined, 'Flight'), tx('2', 'f', 20, '2026-05-15'), tx('3', 'f', 40, '2026-05-15'), tx('4', 'f', 30, '2026-05-16'), tx('5', 't', 14, '2026-05-23', undefined, 'Uber home'),
  ]);
  const i = tripInsights([m], { start: '2026-05-14', end: '2026-05-22' }, 1500);
  assert.deepEqual([i.days, i.before, i.during, i.after, i.perDay, i.budgetPerDay, i.total], [9, 520, 90, 14, 10, 166.67, 624]);
  assert.deepEqual(i.biggestDay, { date: '2026-05-15', amount: 60 });
  assert.deepEqual(i.biggestPayment, { label: 'Flight', amount: 520 });
  assert.deepEqual(i.categories.map((c) => c.name), ['Transportation', 'Food']);
});
