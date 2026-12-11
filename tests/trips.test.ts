import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord, type Transaction } from '../budgetModel';
import type { BudgetBook } from '../src/logic/books';
import { addTripExtra, isRepayCategory, markRepaid, repayments, tripSummaries, tripsInYear, usualDayCost } from '../src/logic/trips';

const cat = (id: string, name: string, planned = 0) => ({ id, name, planned, subcategories: [], bucket: 'wants', themeId: 'citrus', recurring: false }) as Category;
const tx = (id: string, categoryId: string, amount: number, day = '2026-05-15'): Transaction => ({ id, kind: 'expense', categoryId, amount, note: id, happenedAt: `${day}T12:00:00.000Z`, recurring: false });
const month = (id: string, categories: Category[], transactions: Transaction[], limit = '0'): MonthRecord => ({ ...createEmptyMonth(id, limit, 'EUR'), categories, transactions });

const books: BudgetBook[] = [
  { id: 'home', name: 'Personal', currencyCode: 'EUR', kind: 'monthly', months: [month('2026-05', [cat('t', 'Africa Trip', 150)], [tx('save', 't', 150, '2026-05-01')])] },
  { id: 'ci', name: 'Côte d’Ivoire', currencyCode: 'EUR', kind: 'trip', trip: { start: '2026-05-14', end: '2026-05-22' }, months: [month('2026-05', [cat('o', 'Spent by others - to repay', 400)], [tx('a', 'o', 390), tx('b', 'o', 1422.67)], '1500')] },
  { id: 'uk', name: 'UK', currencyCode: 'EUR', kind: 'trip', trip: { start: '2026-06-30', end: '2026-07-30' }, months: [month('2026-06', [cat('f', 'Food')], [tx('c', 'f', 706.82)], '526.23')] },
  { id: 'jp', name: 'Japan', currencyCode: 'JPY', kind: 'trip', trip: { start: '2027-04-01', end: '2027-04-10' }, conversion: { currencyCode: 'EUR', rate: 0.006 }, months: [month('2027-04', [cat('f', 'Food')], [tx('d', 'f', 100000)], '200000')] },
  { id: 'empty', name: 'Someday', currencyCode: 'EUR', kind: 'trip', trip: { start: '2027-09-01', end: '2027-09-03' }, months: [] },
];

test('trips side by side: cost, cost a day and budget in the home currency, newest first', () => {
  const trips = tripSummaries(books);
  assert.deepEqual(trips.map((x) => [x.name, x.days, x.total, x.budget, x.perDay]), [
    ['Japan', 10, 600, 1200, 60],
    ['UK', 31, 706.82, 526.23, 22.8],
    ['Côte d’Ivoire', 9, 1812.67, 1500, 201.41],
  ], 'yen converted, a trip with nothing spent left out');
  assert.deepEqual(tripsInYear(trips, 2026).map((x) => x.name), ['UK', 'Côte d’Ivoire']);
});

test("a day of past trips: the average over all their days, and the cheapest and dearest trip's day", () => {
  const cost = usualDayCost(tripSummaries(books), '2026-12-11')!;
  assert.deepEqual(cost, { average: 62.99, low: 22.8, high: 201.41, trips: 2 }, 'Japan has not happened yet');
  assert.equal(usualDayCost(tripSummaries(books), '2026-01-01'), null);
});

test('what others paid for you, ticked off as it is paid back', () => {
  assert.ok(isRepayCategory({ name: 'Spent by others - to repay' }));
  assert.ok(!isRepayCategory({ name: 'Food' }));
  const months = books[1].months;
  assert.equal(repayments(months)[0].openTotal, 1812.67);
  const paid = markRepaid(months, 'a', '2026-06-01');
  const [r] = repayments(paid);
  assert.equal(r.openTotal, 1422.67);
  assert.deepEqual(r.repaid.map((x) => [x.id, x.repaidAt]), [['a', '2026-06-01']]);
  assert.equal(repayments(markRepaid(paid, 'a', null))[0].openTotal, 1812.67, 'and back again');
});

test("a trip's overspend goes into the month's travel category, or a new one", () => {
  const extra = { amount: 312.67, tripName: 'CI', day: '2026-05-22', label: 'CI: beyond its goal', newCategory: 'Trips' };
  const next = addTripExtra(books[0].months, '2026-05', extra)!;
  const added = next[0].transactions.at(-1)!;
  assert.equal(added.categoryId, 't', 'into "Africa Trip"');
  assert.equal(added.amount, 312.67);
  assert.equal(added.happenedAt.slice(0, 10), '2026-05-22');
  const plain = [month('2026-05', [cat('x', 'Food', 100)], [])];
  const withNew = addTripExtra(plain, '2026-05', extra)!;
  assert.deepEqual(withNew[0].categories.map((c) => c.name), ['Food', 'Trips']);
  assert.equal(addTripExtra(plain, '2026-06', extra), null, 'no such month');
});
