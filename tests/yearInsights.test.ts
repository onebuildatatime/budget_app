import test from 'node:test';
import assert from 'node:assert/strict';
import type { Category, MonthRecord, Transaction } from '../budgetModel';
import { categoryYears, monthRange, monthsByCategory, planAhead, yearFlow, yearMonths, yearPatterns, yearSpendGroups, aliasKey } from '../src/logic/yearInsights';
import { treemap } from '../src/logic/treemap';
import { rollForward } from '../src/logic/rollover';

const cat = (id: string, name: string, planned: number, extra: Partial<Category> = {}): Category => ({ id, name, planned, subcategories: [], bucket: 'needs', themeId: 'citrus', recurring: false, ...extra });
const tx = (id: string, categoryId: string, amount: number, date: string, extra: Partial<Transaction> = {}): Transaction => ({ id, kind: 'expense', categoryId, amount, note: '', happenedAt: `${date}T12:00:00.000Z`, recurring: false, ...extra });
const month = (id: string, transactions: Transaction[]): MonthRecord => ({
  id,
  currencyCode: 'EUR',
  monthlyLimit: '1000',
  categories: [cat(`${id}-food`, 'Food', 300), cat(`${id}-save`, 'Savings', 200, { bucket: 'savings', goalId: 'g' }), cat(`${id}-rent`, 'Rent', 500)],
  transactions: transactions.map((t) => ({ ...t, categoryId: `${id}-${t.categoryId}` })),
  updatedAt: 0,
});

const year = [
  month('2027-01', [tx('a', 'food', 100, '2027-01-02'), tx('b', 'save', 200, '2027-01-03'), tx('c', 'rent', 500, '2027-01-01', { recurring: true })]),
  month('2027-02', [tx('d', 'food', 120, '2027-02-06'), tx('e', 'save', 150, '2027-02-07')]),
  month('2027-03', [tx('f', 'food', 110, '2027-03-06')]),
  month('2027-04', [tx('g', 'food', 250, '2027-04-03')]),
  month('2027-05', [tx('h', 'food', 260, '2027-05-01')]),
  month('2027-06', [tx('i', 'food', 240, '2027-06-05'), tx('j', 'rent', 600, '2027-06-01')]),
];

test('a year shows spent, saved and paid into goals for each month, with gaps for missing months', () => {
  const months = yearMonths(year, 2027);
  assert.equal(months.length, 12);
  assert.deepEqual(months[0], { monthId: '2027-01', exists: true, planned: 1000, spent: 800, saved: 200, toGoals: 200 });
  assert.equal(months[11].exists, false);
});

test('patterns find the average, the biggest month, over-budget months and rising categories', () => {
  const p = yearPatterns(year, 2027);
  assert.equal(p.biggest?.monthId, '2027-06', 'June had food and a higher rent');
  assert.equal(p.overBudgetMonths, 0);
  assert.equal(p.topCategories[0].name, 'Rent');
  assert.equal(p.rising[0].name, 'Food', 'food went from about 110 to about 250');
  assert.equal(p.busiestWeekday, undefined, 'eleven spending days are too few to name a weekday');
  assert.equal(p.average, 421.67, '2,530 over six months');
  const one = yearPatterns(year.slice(0, 1), 2027);
  assert.equal(one.biggest, undefined, 'a single month has no biggest month');
  assert.equal(one.average, undefined);
});

test('planning the year copies a month to the empty months after it, and repeats arrive when a month begins', () => {
  const { months, created } = planAhead(year, '2027-06', 6, []);
  assert.deepEqual(created, ['2027-07', '2027-08', '2027-09', '2027-10', '2027-11', '2027-12']);
  const july = months.find((m) => m.id === '2027-07')!;
  assert.equal(july.transactions.length, 0, 'nothing is paid in advance');
  assert.deepEqual(july.categories.map((c) => c.name), ['Food', 'Savings', 'Rent']);
  assert.equal(planAhead(months, '2027-06', 6, []).created.length, 0, 'months in use are left alone');
  assert.deepEqual(planAhead(months, '2027-06', 8, []).created, ['2028-01', '2028-02'], 'planning ahead crosses into the next year');
  assert.deepEqual(monthRange('2027-11', '2028-02'), ['2027-11', '2027-12', '2028-01', '2028-02']);
  const withRepeat = months.map((m) => (m.id === '2027-07' ? m : m.id === '2027-06' ? { ...m, transactions: [...m.transactions, { ...m.transactions[0], id: 'r', recurring: true, amount: 500, categoryId: m.categories[2].id }] } : m));
  const begun = rollForward(withRepeat, '2027-07')!;
  const julyNow = begun.months.find((m) => m.id === '2027-07')!;
  assert.equal(julyNow.transactions.length, 1);
  assert.equal(julyNow.transactions[0].categoryId, julyNow.categories[2].id, 'matched to July\'s own Rent');
  assert.equal(julyNow.recurringPending, undefined);
  assert.equal(rollForward(begun.months, '2027-07'), null, 'only once');
});

test('a category year adds up its months by name, against the plan so far and last year', () => {
  const twoYears = [
    month('2026-11', [tx('x', 'food', 90, '2026-11-02')]),
    month('2026-12', [tx('y', 'food', 80, '2026-12-02')]),
    ...year,
  ];
  const food = categoryYears(twoYears, 2027, '2027-03').find((c) => c.name === 'Food')!;
  assert.equal(food.planned, 1800, 'six months of 300');
  assert.equal(food.plannedToDate, 900, 'January to March');
  assert.equal(food.spent, 1080);
  assert.deepEqual(food.months.slice(0, 3).map((m) => [m.planned, m.spent]), [[300, 100], [300, 120], [300, 110]]);
  assert.deepEqual(food.months[11], { monthId: '2027-12', planned: 0, spent: 0 });
  assert.deepEqual(food.lastYear, { planned: 600, spent: 170 });
  assert.equal(categoryYears(twoYears, 2027, '2027-03')[0].name, 'Rent', 'biggest spending first');
  assert.deepEqual(food.subcategories, [], 'no named subcategories, so no breakdown');
  const split = twoYears.map((m) => (m.id === '2027-01' ? { ...m, transactions: m.transactions.map((x, i) => (i === 0 ? { ...x, subcategory: 'Market' } : x)) } : m));
  const subs = categoryYears(split, 2027, '2027-03').find((c) => c.name === 'Food')!.subcategories;
  assert.equal(subs.reduce((sum, x) => sum + x.spent, 0), 1080, 'subcategories add up to the category');
  assert.ok(subs.some((x) => x.name === ''), 'spending outside a subcategory is its own line');
  const empty = [...twoYears, { ...month('2027-02', []), id: '2027-02' }].map((m) => (m.id === '2027-01' ? { ...m, categories: [...m.categories, { ...m.categories[0], id: 'trip', name: 'Trip', planned: 0 }] } : m));
  assert.ok(!categoryYears(empty, 2027, '2027-03').some((c) => c.name === 'Trip'), 'nothing planned or spent is left out');
});

test('a treemap fills its area with tiles in proportion to their values', () => {
  const tiles = treemap([6, 6, 4, 3, 2, 2, 1], (v) => v, 600, 400);
  assert.equal(tiles.length, 7);
  const area = tiles.reduce((sum, t) => sum + t.width * t.height, 0);
  assert.ok(Math.abs(area - 240000) < 1, 'nothing is lost or overlapping in total');
  for (const t of tiles) assert.ok(Math.abs(t.width * t.height - t.item * 10000) < 1, 'each tile is sized by its value');
  assert.ok(tiles.every((t) => t.x >= -0.01 && t.y >= -0.01 && t.x + t.width <= 600.01 && t.y + t.height <= 400.01));
  assert.deepEqual(treemap([], (v: number) => v, 100, 100), []);
});

test('the year flow splits income into needs, wants, savings and what was left', () => {
  const flow = yearFlow(year, 2027);
  assert.equal(flow.income, 6000, 'six months of 1000');
  assert.equal(flow.savings, 350);
  assert.equal(flow.needs, 2180);
  assert.equal(flow.left, 6000 - 2530);
  const split = monthsByCategory(year, 2027, 1);
  assert.deepEqual(split.names, ['Rent']);
  assert.deepEqual(split.months[0], { monthId: '2027-01', values: [500], other: 300 });
});

test('spending in a category zooms into subcategories and notes, which can be grouped', () => {
  const eat = (id: string, amount: number, sub: string | undefined, note: string) => tx(id, 'food', amount, '2027-01-10', { subcategory: sub, note });
  const months = [
    { ...month('2027-01', [eat('1', 20, 'Ordering in', 'Uber Eats'), eat('2', 30, 'Ordering in', 'uber eats '), eat('3', 15, 'Restaurants', 'Pizza'), eat('4', 5, undefined, ''), eat('6', 12, undefined, 'restaurants')]), },
    { ...month('2027-02', [eat('5', 25, 'Ordering in', 'Deliveroo'), eat('7', 8, undefined, 'Bakery')]) },
  ].map((m) => ({ ...m, categories: m.categories.map((c) => (c.name === 'Food' ? { ...c, subcategories: ['Ordering in', 'Restaurants'] } : c)) }));
  const short = (groups: ReturnType<typeof yearSpendGroups>) => groups.map((g) => [g.name, g.spent, g.count]);
  assert.deepEqual(short(yearSpendGroups(months, 2027, 'food')), [
    ['Ordering in', 75, 3],
    ['Restaurants', 27, 2],
    ['Bakery', 8, 1],
    ['', 5, 1],
  ], 'a note with a subcategory\'s name joins it');
  assert.deepEqual(short(yearSpendGroups(months, 2027, 'Food', 'Ordering in')), [['Uber Eats', 50, 2], ['Deliveroo', 25, 1]]);
  const aliases = { [aliasKey('Food', 'Restaurants')]: 'Eating out', [aliasKey('Food', 'Bakery')]: 'Eating out' };
  const grouped = yearSpendGroups(months, 2027, 'Food', undefined, aliases);
  assert.deepEqual(short(grouped), [['Ordering in', 75, 3], ['Eating out', 35, 3], ['', 5, 1]]);
  assert.ok(grouped[1].grouped);
  assert.deepEqual(grouped[1].members, ['Restaurants', 'Bakery']);
  assert.deepEqual(short(yearSpendGroups(months, 2027, 'Food', 'Eating out', aliases)), [['Pizza', 15, 1], ['restaurants', 12, 1], ['Bakery', 8, 1]]);
});
