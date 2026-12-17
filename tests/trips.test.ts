import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord, type Transaction } from '../budgetModel';
import type { BudgetBook } from '../src/logic/books';
import { addTripExtra, isRepayCategory, isTripLine, lineTrips, markRepaid, repayments, setAsideFor, tripPart, tripParts, tripPayments, tripSummaries, tripsInYear, usualDayCost } from '../src/logic/trips';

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

test('trips kept as lines of a monthly budget: named like a trip, with their days, kin lines and choices', () => {
  const p = (id: string, cat: string, line: string, amount: number, day: string, note = id): Transaction => ({ ...tx(id, cat, amount, day), subcategory: line, note });
  const nov = month('2026-11', [{ ...cat('pe', 'Planned Expenses', 700), subcategoryBudgets: { 'SPA Getaway': 450 } }, cat('ls', 'Lifestyle', 425)], [
    p('air', 'pe', 'SPA Getaway', 200, '2026-11-01'),
    p('train', 'pe', 'SPA Getaway', 21.8, '2026-11-05'),
    p('food', 'pe', 'SPA Getaway', 13.69, '2026-11-12'),
    p('bus', 'pe', 'SPA Getaway', 2.8, '2026-11-13'),
    p('coffee', 'pe', 'SPA Getaway', 5, '2026-11-11'),
    p('moved', 'pe', 'SPA Getaway', 148.26, '2026-11-13', 'Moved to pocket for next getaway'),
    p('fund', 'pe', 'India trip fund', 250, '2026-11-01'),
    p('aside', 'pe', 'Future Getaways', 50, '2026-11-01'),
    p('b1', 'ls', 'Bulskampveld Trip group', 28.2, '2026-10-25'),
    p('b2', 'ls', 'Bulskampveld', 9.2, '2026-10-24'),
    p('eat', 'ls', 'Eating Out', 19.3, '2026-11-16'),
  ]);
  const trips = lineTrips([nov]);
  assert.deepEqual(trips.map((x) => [x.name, x.from, x.start, x.end, x.days, x.total, x.budget]), [
    ['SPA Getaway', 'Planned Expenses', '2026-11-11', '2026-11-13', 3, 243.29, 450],
    ['Bulskampveld Trip group', 'Lifestyle', '2026-10-24', '2026-10-25', 2, 37.4, 0],
  ], 'money moved aside, trip funds and set-asides on the 1st are not trips; booked-ahead payments count but not as days');
  assert.ok(isTripLine('Eating Out', { 'eating out': true }), 'a line you put in Trips');
  assert.deepEqual(lineTrips([nov], { 'spa getaway': false }).map((x) => x.name), ['Bulskampveld Trip group'], 'or took out');
  const withLines = tripSummaries(books, {});
  assert.equal(withLines.length, tripSummaries(books).length, 'monthly lines only with choices given');
});

test('a day out kept under a place\'s name is a trip; where its money went', () => {
  const life = { id: 'l', name: 'Lifestyle & Personal', planned: 266, subcategories: ['Monschau Christmas Market', 'Eating Out'], bucket: 'wants', themeId: 'citrus', recurring: false } as Category;
  const pay = (id: string, note: string, amount: number, day: string, line = 'Monschau Christmas Market'): Transaction => ({ id, kind: 'expense', categoryId: 'l', subcategory: line, amount, note, happenedAt: `${day}T12:00:00.000Z`, recurring: false });
  const dec: MonthRecord = { ...createEmptyMonth('2026-12', '0', 'EUR'), categories: [life], transactions: [
    pay('1', 'Lunch', 35.5, '2026-12-12'), pay('2', 'Gluewine', 10, '2026-12-12'), pay('3', 'Socks + Souvenir', 35, '2026-12-12'), pay('4', 'Train tickets', 18, '2026-12-12'), pay('5', 'Thermes', 20, '2026-12-12'),
    // Four coffees out in a week: no trip.
    pay('6', 'Coffee', 4, '2026-12-02', 'Eating Out'), pay('7', 'Coffee', 4, '2026-12-03', 'Eating Out'), pay('8', 'Kung pao', 13, '2026-12-03', 'Eating Out'), pay('9', 'Coffee', 4, '2026-12-04', 'Eating Out'),
  ] };
  const [trip, ...rest] = lineTrips([dec]);
  assert.equal(rest.length, 0);
  assert.deepEqual([trip.name, trip.start, trip.days, trip.total], ['Monschau Christmas Market', '2026-12-12', 1, 118.5]);
  assert.equal(lineTrips([dec], { 'monschau christmas market': false }).length, 0, 'taken out of Trips');
  const parts = tripParts(tripPayments(trip, [{ id: 'b', name: 'Personal', kind: 'monthly', currencyCode: 'EUR', months: [dec] } as unknown as BudgetBook]));
  assert.deepEqual(parts.map((x) => [x.part, x.total]), [['food', 45.5], ['bought', 35], ['do', 20], ['travel', 18]]);
  assert.equal(tripPart('Flat white coffee during train change'), 'food');
  assert.equal(tripPart('Soup, sweet', 'SPA Getaway'), 'food', 'the note before the line');
  assert.equal(tripPart('Visa'), 'papers');
});

test('a trip against the money its month put aside for trips like it', () => {
  const pe = { id: 'p', name: 'Planned Expenses & Goals', planned: 170, subcategories: ['Montly Day trips', 'Future Getaways/Long trips'], bucket: 'needs', themeId: 'citrus', recurring: false } as Category;
  const dec: MonthRecord = { ...createEmptyMonth('2026-12', '0', 'EUR'), categories: [pe], transactions: [
    { id: 'd', kind: 'expense', categoryId: 'p', subcategory: 'Montly Day trips', amount: 120, note: '', happenedAt: '2026-12-01T12:00:00.000Z', recurring: false },
    { id: 'g', kind: 'expense', categoryId: 'p', subcategory: 'Future Getaways/Long trips', amount: 50, note: '', happenedAt: '2026-12-01T12:00:00.000Z', recurring: false },
  ] };
  const books = [{ id: 'b', name: 'Personal', kind: 'monthly', currencyCode: 'EUR', months: [dec] } as unknown as BudgetBook];
  const trip = { id: 'x', name: 'Monschau', start: '2026-12-12', end: '2026-12-12', days: 1, total: 132.88, budget: 0, perDay: 132.88, from: 'Lifestyle', paymentIds: [] };
  assert.deepEqual(setAsideFor(trip, books), { line: 'Montly Day trips', amount: 120 });
  assert.deepEqual(setAsideFor({ ...trip, end: '2026-12-14', days: 3 }, books), { line: 'Future Getaways/Long trips', amount: 50 });
  assert.equal(setAsideFor({ ...trip, from: undefined }, books), null, 'a trip budget of its own has its own budget');
});
