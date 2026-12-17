import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type Goal, type MonthRecord, type Transaction } from '../budgetModel';
import { applyGoalLinks, goalLineMatches } from '../src/logic/goalLinks';
import { putAsideForTrips, yearReview } from '../src/logic/yearReview';

const cat = (id: string, name: string, planned = 0, extra: Partial<Category> = {}) => ({ id, name, planned, subcategories: [], bucket: 'wants', themeId: 'citrus', recurring: false, ...extra }) as Category;
const tx = (id: string, categoryId: string, amount: number, day: string, subcategory?: string): Transaction => ({ id, kind: 'expense', categoryId, amount, note: '', happenedAt: `${day}T12:00:00.000Z`, recurring: false, ...(subcategory ? { subcategory } : {}) });
const month = (id: string, categories: Category[], transactions: Transaction[] = []): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories, transactions });
const goal = (id: string, name: string, saved = 0, target = 1000) => ({ id, name, saved, target, themeId: 'citrus' }) as Goal;

test('lines named like a goal are found and linked from this month on, without moving money', () => {
  const goals = [goal('g1', 'India trip fund', 200), goal('g2', 'Father’s insurance'), goal('g3', 'Haircut')];
  const pe = (id: string) => cat(id, 'Planned Expenses & Goals', 500, { key: 'pe', subcategories: ['India trip fund', "Father's Insurance", 'Styling'] });
  const hw = cat('hw', 'Health', 50, { subcategories: ['Haircut'], subcategoryGoals: { Haircut: 'g3' } });
  const months = [month('2026-11', [pe('a')]), month('2026-12', [pe('b'), hw], [tx('t', 'b', 250, '2026-12-01', 'India trip fund')]), month('2027-01', [pe('c')])];
  const matches = goalLineMatches(months[1], goals);
  assert.deepEqual(matches.map((x) => [x.line, x.goal]), [['India trip fund', 'India trip fund'], ["Father's Insurance", 'Father’s insurance']], 'curly quotes and case ignored; an already linked line left alone');
  const linked = applyGoalLinks(months, '2026-12', matches);
  assert.equal(linked[0].categories[0].subcategoryGoals, undefined, 'earlier months untouched');
  assert.deepEqual(linked[1].categories[0].subcategoryGoals, { 'India trip fund': 'g1', "Father's Insurance": 'g2' });
  assert.deepEqual(linked[2].categories[0].subcategoryGoals, { 'India trip fund': 'g1', "Father's Insurance": 'g2' }, 'later months too');
});

test('a year in review: spent against plan, best and hardest month, where it went, what went over, trips', () => {
  const months = [
    month('2026-01', [cat('a', 'Food', 100), cat('t', 'Travel Fund', 150), cat('s', 'Savings', 50)], [tx('1', 'a', 140, '2026-01-05'), tx('2', 't', 150, '2026-01-01'), tx('3', 's', 50, '2026-01-01')]),
    month('2026-02', [cat('a', 'Food', 100), cat('l', 'Lifestyle', 100, { subcategories: ['SPA Getaway'] })], [tx('4', 'a', 130, '2026-02-05'), tx('5', 'l', 80, '2026-02-10', 'SPA Getaway'), tx('6', 'l', 20, '2026-02-11', 'SPA Getaway')]),
    month('2026-03', [cat('a', 'Food', 200)], [tx('7', 'a', 50, '2026-03-05')]),
  ];
  const r = yearReview(months, 2026, [{ id: 'x', name: 'SPA', start: '2026-02-10', end: '2026-02-11', days: 2, total: 100, budget: 0, perDay: 50 }], [goal('g', 'Styling', 1000, 1000)]);
  assert.equal(r.months, 3);
  assert.equal(r.spent, 620);
  assert.deepEqual(r.bestMonth, { monthId: '2026-03', by: 150 });
  assert.deepEqual(r.hardestMonth, { monthId: '2026-01', by: 40 });
  assert.deepEqual(r.biggest.map((x) => x.name), ['Food', 'Travel Fund', 'Lifestyle'], 'savings left out');
  assert.deepEqual(r.oftenOver, [{ name: 'Food', months: 2 }]);
  assert.deepEqual(r.trips, { count: 1, spent: 100, putAside: 150 }, 'the getaway is a trip, the Travel Fund is put aside');
  assert.deepEqual(r.goals, [{ name: 'Styling', saved: 1000, target: 1000, done: true }]);
  assert.equal(putAsideForTrips(months, 2025), 0);
});

test('a category renamed along the year is one in the review; transfer-like categories are asked about', async () => {
  const { savingsCandidates } = await import('../src/logic/categoryKind');
  const { isSavingsCategory } = await import('../src/logic/over');
  const months = [
    month('2026-01', [cat('a', 'Recurring', 100, { key: 'r1' }), cat('m', 'MeDirect', 500)], [tx('1', 'a', 100, '2026-01-02'), tx('2', 'm', 500, '2026-01-01')]),
    month('2026-02', [cat('b', 'Recurring-BeoBank', 100, { key: 'r2' }), cat('n', 'MeDirect', 500)], [tx('3', 'b', 100, '2026-02-02'), tx('4', 'n', 600, '2026-02-01')]),
    month('2026-03', [cat('c', 'Fixed and Recurring', 100, { key: 'r3' }), cat('o', 'MeDirect', 500)], [tx('5', 'c', 100, '2026-03-02'), tx('6', 'o', 300, '2026-03-01')]),
  ];
  const r = yearReview(months, 2026, [], []);
  assert.deepEqual(r.biggest, [{ name: 'MeDirect', spent: 1400 }, { name: 'Fixed and Recurring', spent: 300 }]);
  assert.deepEqual(savingsCandidates(months, 2026, isSavingsCategory), ['Fixed and Recurring', 'MeDirect'], 'a renamed one counted across its names');
  assert.deepEqual(savingsCandidates(months.map((m) => ({ ...m, categories: m.categories.map((c) => ({ ...c, saving: c.name === 'MeDirect' })) })), 2026, isSavingsCategory), [], 'once answered, not asked again');
});
