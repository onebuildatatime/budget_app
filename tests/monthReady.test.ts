import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type Goal, type MonthRecord, type Transaction } from '../budgetModel';
import { applyReadyTip, monthReadyTips, readyMonthFor } from '../src/logic/monthReady';

const cat = (id: string, name: string, planned = 0, extra: Partial<Category> = {}) => ({ id, name, planned, subcategories: [], bucket: 'wants', themeId: 'citrus', recurring: false, ...extra }) as Category;
const tx = (id: string, categoryId: string, amount: number, day: string, subcategory?: string): Transaction => ({ id, kind: 'expense', categoryId, amount, note: '', happenedAt: `${day}T12:00:00.000Z`, recurring: false, ...(subcategory ? { subcategory } : {}) });
const month = (id: string, categories: Category[], transactions: Transaction[] = []): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories, transactions });
const goal = (id: string, name: string, saved: number, target: number, targetDate?: string) => ({ id, name, saved, target, themeId: 'citrus', ...(targetDate ? { targetDate } : {}) }) as Goal;

const lifestyle = (id: string) => cat(id, 'Lifestyle', 200, { key: 'life' });
const planned = (id: string, extra: Partial<Category> = {}) =>
  cat(id, 'Planned Expenses', 610, { key: 'pe', subcategories: ['SPA Getaway', 'Styling', 'India trip fund', 'Rent'], subcategoryBudgets: { 'SPA Getaway': 450, Styling: 40, 'India trip fund': 100, Rent: 20 }, ...extra });

function history(): MonthRecord[] {
  const spends = [260, 150, 240, 300, 255, 230];
  const months = spends.map((s, i) => month(`2026-${String(i + 6).padStart(2, '0')}`, [lifestyle(`l${i}`)], [tx(`t${i}`, `l${i}`, s, `2026-${String(i + 6).padStart(2, '0')}-10`)]));
  months[5] = month('2026-11', [lifestyle('l5'), planned('p5')], [tx('t5', 'l5', 230, '2026-11-10'), tx('s1', 'p5', 200, '2026-11-14', 'SPA Getaway'), tx('s2', 'p5', 101.74, '2026-11-16', 'SPA Getaway')]);
  return months;
}

test('getting a month ready: a past trip, a budget that keeps going over, a reached goal, a goal behind pace', () => {
  const months = history();
  const goals = [goal('g1', 'Styling', 500, 500), goal('g2', 'India trip fund', 400, 1600, '2027-06-30')];
  const dec = month('2026-12', [lifestyle('lx'), planned('px')]);
  const tips = monthReadyTips(dec, months, goals);
  assert.deepEqual(tips.map((x) => x.kind), ['often-over', 'trip-line', 'goal-done', 'goal-pace']);
  const [over, trip, styling, india] = tips;
  assert.deepEqual(trip, { kind: 'trip-line', id: 'trip:#pe/spa getaway', categoryId: 'px', line: 'SPA Getaway', budget: 450, tripMonth: '2026-11' });
  assert.equal(styling.kind === 'goal-done' && styling.budget, 40);
  assert.equal(india.kind === 'goal-pace' && india.needed, 172, '€1,200 left over 7 months, December to June');
  assert.ok(over.kind === 'often-over');
  assert.deepEqual([over.over, over.of, over.usual], [5, 6, 255], 'the middle month of six, rounded up to €5');

  let next = dec;
  for (const tip of tips) next = applyReadyTip(next, tip);
  const pe = next.categories[1];
  assert.deepEqual(pe.subcategories, ['Styling', 'India trip fund', 'Rent'], 'the trip line is gone; the reached goal keeps its line without a budget');
  assert.deepEqual(pe.subcategoryBudgets, { 'India trip fund': 172, Rent: 20 });
  assert.equal(pe.planned, 192, 'the category follows its lines: 610 − 450 − 40 + 72');
  assert.equal(next.categories[0].planned, 255);
});

test('nothing to say about a month that fits', () => {
  const months = history().map((m) => ({ ...m, categories: m.categories.map((c) => (c.name === 'Lifestyle' ? { ...c, planned: 400 } : c)) }));
  const jan = month('2027-01', [cat('l', 'Lifestyle', 400, { key: 'life' })]);
  assert.deepEqual(monthReadyTips(jan, months, []), [], 'never over; December\'s trip is too long ago to matter');
});

test('the trip line you said is not a trip stays, and a line with payments keeps its name', () => {
  const months = history();
  assert.equal(monthReadyTips(month('2026-12', [planned('px')]), months, [], { 'spa getaway': false }).length, 0);
  const dec = month('2026-12', [planned('px')], [tx('a', 'px', 10, '2026-12-02', 'SPA Getaway')]);
  const [tip] = monthReadyTips(dec, months, []);
  assert.deepEqual(applyReadyTip(dec, tip).categories[0].subcategories, ['SPA Getaway', 'Styling', 'India trip fund', 'Rent']);
});

test('which month the card is about', () => {
  const months = [month('2026-12', [cat('a', 'Food', 1)]), month('2027-01', [cat('a', 'Food', 1)])];
  assert.equal(readyMonthFor('2027-01', '2026-12', 20, 11, months), '2027-01', 'a month ahead');
  assert.equal(readyMonthFor('2026-12', '2026-12', 3, 28, months), '2027-01', 'next month near this one\'s end');
  assert.equal(readyMonthFor('2026-12', '2026-12', 20, 11, months), null);
  assert.equal(readyMonthFor('2026-12', '2026-12', 28, 3, months), '2026-12', 'its own first week');
  assert.equal(readyMonthFor('2026-11', '2026-12', 20, 3, months), null, 'never a past month');
});

test('a renamed category keeps its history; one within budget lately is left alone', () => {
  const life = (id: string, name: string, key: string, planned: number) => cat(id, name, planned, { key });
  const months = [
    month('2026-08', [life('a', 'Lifestyle and Flex', 'lf', 350)], [tx('1', 'a', 514, '2026-08-05')]),
    month('2026-09', [life('b', 'Lifestyle and Flex', 'lf', 350)], [tx('2', 'b', 675, '2026-09-05')]),
    month('2026-10', [life('c', 'Lifestyle', 'l', 425)], [tx('3', 'c', 522, '2026-10-05')]),
    month('2026-11', [life('d', 'Lifestyle & Personal', 'lp', 300)], [tx('4', 'd', 290, '2026-11-05')]),
  ];
  const dec = month('2026-12', [life('e', 'Lifestyle & Personal', 'lp', 300)]);
  const [tip] = monthReadyTips(dec, months, []);
  assert.ok(tip?.kind === 'often-over' && tip.over === 3 && tip.of === 4, 'followed through two renames');
  const fixed = [...months.slice(0, 3), month('2026-11', [life('d', 'Lifestyle & Personal', 'lp', 300)], [tx('4', 'd', 290, '2026-11-05')]), month('2026-12', [life('x', 'Lifestyle & Personal', 'lp', 300)], [tx('5', 'x', 280, '2026-12-05')])];
  assert.deepEqual(monthReadyTips(month('2027-01', [life('f', 'Lifestyle & Personal', 'lp', 300)]), fixed, []), [], 'within budget in November and December');
});
