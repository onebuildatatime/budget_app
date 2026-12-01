import test from 'node:test';
import assert from 'node:assert/strict';
import { categoryLikeness, combineCategories, duplicateCategories, LIKE } from '../src/logic/sameCategory';
import { mergeBookMonths } from '../src/logic/books';
import type { Category, MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number, subcategories: string[] = [], key?: string): Category =>
  ({ id, name, planned, subcategories, bucket: 'wants', themeId: 'citrus', recurring: false, ...(key ? { key } : {}) });

test('names that mean the same category match', () => {
  const like = (a: Category, b: Category) => categoryLikeness(a, b) >= LIKE;
  assert.ok(like(cat('a', 'Family Support', 334, [], 'family-support'), cat('b', 'Family Support', 180)), 'key and name');
  assert.ok(like(cat('a', 'Recurring', 0, [], 'recurring'), cat('b', 'Fixed and Recurring', 0)));
  assert.ok(like(cat('a', 'Shared household and living', 0, [], 'shared-household'), cat('b', 'Household', 0)));
  assert.ok(like(cat('a', 'Lifestyle and Flex', 0, [], 'lifestyle-flex'), cat('b', 'Lifestyle & Personal', 0)));
  assert.ok(like(cat('a', 'Health & Wellness', 0, [], 'supplements'), cat('b', 'Health & Wellness', 0)));
  assert.ok(like(cat('a', 'Events', 0, ['Christmas and New Year', 'Anniversary'], 'events'), cat('b', 'Planned Expenses & Gifts', 0, ['Christmas and new year', 'Birthdays'])), 'by subcategories');
  assert.ok(!like(cat('a', 'Travel', 0, [], 'travel'), cat('b', 'Savings & Investments', 0)));
  assert.ok(!like(cat('a', 'Shared household', 0, ['Groceries', 'Cleaning', 'Ikea']), cat('b', 'Lifestyle', 0, ['Groceries', 'Haircuts', 'Eating out'])), 'one shared subcategory is not enough');
  assert.ok(!like(cat('a', 'Recurring', 0, [], 'recurring'), cat('b', 'Fixed', 0, [], 'fixed')), 'two different keys');
});

const month = (categories: Category[], transactions: MonthRecord['transactions'] = []): MonthRecord =>
  ({ id: '2026-12', currencyCode: 'EUR', monthlyLimit: '3000', updatedAt: 0, categories, transactions });
const tx = (id: string, categoryId: string, amount: number, subcategory?: string) =>
  ({ id, categoryId, amount, note: id, happenedAt: '2026-11-25T12:00:00Z', recurring: false, ...(subcategory ? { subcategory } : {}) });

test('a worksheet merged into a yearly month lands in the same categories', () => {
  const yearly = month([cat('r', 'Recurring', 936.41, ['Gym'], 'recurring'), cat('f', 'Family Support', 334, ['India transfer'], 'family-support')]);
  const sheet = month([cat('x', 'Fixed and Recurring', 936.41, ['Netflix']), cat('y', 'Family Support', 180)], [tx('n', 'x', 13.99, 'Netflix'), tx('t', 'y', 180)]);
  const { months } = mergeBookMonths([yearly], [sheet], 'add');
  assert.deepEqual(months[0].categories.map((c) => c.name), ['Recurring', 'Family Support']);
  assert.deepEqual(months[0].transactions.map((t) => t.categoryId), ['r', 'f']);
  assert.deepEqual(months[0].categories[0].subcategories, ['Gym', 'Netflix']);
});

test('duplicates already in a month can be found and combined', () => {
  const m = month(
    [cat('r', 'Recurring', 936.41, ['Gym'], 'recurring'), cat('x', 'Fixed and Recurring', 936.41, ['gym', 'Netflix']), cat('t', 'Travel', 370, [], 'travel')],
    [tx('a', 'x', 29.99, 'gym'), tx('b', 'r', 10)],
  );
  const pairs = duplicateCategories(m);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].keep.id, 'r', 'the one with history is kept');
  const combined = combineCategories(m, pairs[0].keep.id, pairs[0].drop.id);
  assert.deepEqual(combined.categories.map((c) => c.id), ['r', 't']);
  assert.equal(combined.categories[0].planned, 936.41, 'the budget is not counted twice');
  assert.deepEqual(combined.categories[0].subcategories, ['Gym', 'Netflix']);
  assert.deepEqual(combined.transactions.map((t) => [t.categoryId, t.subcategory]), [['r', 'Gym'], ['r', undefined]]);
});

test('a mixed sheet category spreads by subcategory, and a payment logged twice is caught', async () => {
  const { duplicatePayments } = await import('../src/logic/sameCategory');
  const yearly = month(
    [cat('e', 'Events', 270, ['Christmas and New Year'], 'events'), cat('t', 'Travel', 370, ['India trip fund', 'Future getaways'], 'travel'), cat('l', 'Lifestyle and Flex', 400, ['Haircuts'], 'lifestyle-flex')],
    [{ ...tx('i', 't', 200, 'India trip fund'), importId: 'x1' }, { ...tx('h', 'l', 22.5, 'Haircuts'), importId: 'x2' }],
  );
  const sheet = month(
    [cat('p', 'Planned Expenses & Gifts', 960, ['Christmas and New Year', 'India trip fund', 'Future Getaways/Long trips']), cat('w', 'Health & Wellness', 260, ['Haircut', 'Massage'])],
    [tx('a', 'p', 200, 'India trip fund'), tx('b', 'p', 50, 'Future Getaways/Long trips'), tx('c', 'w', 22.5, 'Haircut'), tx('d', 'w', 170, 'Massage')],
  );
  const { months, skipped } = mergeBookMonths([yearly], [sheet], 'add');
  assert.equal(skipped, 2, 'the trip fund and the haircut were already there');
  const placed = Object.fromEntries(months[0].transactions.map((t) => [t.id, t.categoryId]));
  assert.equal(placed.b, 't', 'future getaways goes to Travel');
  assert.deepEqual(duplicatePayments(months[0]), []);
  const doubled = { ...yearly, transactions: [...yearly.transactions, tx('dup', 'e', 200, 'India trip fund'), tx('other', 'e', 200, 'Christmas and New Year')] };
  assert.deepEqual(duplicatePayments(doubled).map((t) => t.id), ['dup']);
});

test('a combine reaches every month', async () => {
  const { combineInAllMonths } = await import('../src/logic/sameCategory');
  const health = cat('h', 'Health & Wellness', 230, ['Supplements'], 'supplements');
  const life = cat('l', 'Lifestyle and Flex', 400, ['Haircuts'], 'lifestyle-flex');
  const m = (id: string, cats: Category[], txs: MonthRecord['transactions'] = []) => ({ ...month(cats, txs), id });
  const months = [
    m('2026-10', [health, life], [tx('a', 'h', 12.99, 'Supplements')]),
    m('2026-11', [{ ...health, id: 'h2' }]),
    m('2026-12', [life]),
  ];
  const { months: out, changed } = combineInAllMonths(months, life, health, '2026-12');
  assert.equal(changed, 2);
  assert.deepEqual(out[0].categories.map((c) => c.id), ['l']);
  assert.equal(out[0].transactions[0].categoryId, 'l');
  assert.deepEqual([out[1].categories[0].name, out[1].categories[0].key], ['Lifestyle and Flex', 'lifestyle-flex'], 'alone, it takes the kept name');
  assert.equal(out[2], months[2]);
});

test('a sheet merged into a month brings its planned amount per line, and plain names still match', () => {
  const yearly = month([cat('h', 'Shared household and living', 500, ['Groceries', 'Miscellaneous'], 'shared-household'), cat('t', 'Travel', 370, ['Day trips'], 'travel')],
    [{ ...tx('m', 'h', 46, 'Miscellaneous'), importId: 'y1' }]);
  const sheetCats: Category[] = [
    { ...cat('x', 'Household', 500, ['Groceries', 'miscellaneous']), subcategoryBudgets: { Groceries: 180, miscellaneous: 50 } },
    { ...cat('p', 'Planned Expenses & Goals', 960, ['Montly Day trips']), subcategoryBudgets: { 'Montly Day trips': 120 } },
  ];
  const sheet = month(sheetCats, [tx('m2', 'x', 46, 'miscellaneous')]);
  const { months, skipped } = mergeBookMonths([yearly], [sheet], 'add');
  assert.equal(skipped, 1, 'the same miscellaneous payment');
  const [house, travel] = months[0].categories;
  assert.deepEqual(house.subcategories, ['Groceries', 'Miscellaneous']);
  assert.deepEqual(house.subcategoryBudgets, { Groceries: 180, Miscellaneous: 50 });
  assert.equal(months[0].categories.length, 2);
  assert.equal(travel.subcategoryBudgets?.['Day trips'], 120, 'the plan follows the line to where it lives');
});

test('a month sheet wins: payments go where it files them, and plans are its lines', () => {
  const yearly = month(
    [cat('l', 'Lifestyle and Flex', 463.5, ['Haircuts'], 'lifestyle-flex'), cat('h', 'Health & Wellness', 230, ['Supplements'], 'supplements'), cat('f', 'Family Support', 334, ['Father’s insurance', 'India transfer'], 'family-support')],
    [{ ...tx('hc', 'l', 22.5, 'Haircuts'), importId: 'y1' }, { ...tx('fi', 'f', 154, 'Father’s insurance'), importId: 'y2' }],
  );
  const sheet = month([
    { ...cat('w', 'Health & Wellness', 260.94, ['Massage', 'Supplements', 'Haircut']), subcategoryBudgets: { Massage: 170, Supplements: 68.44, Haircut: 22.5 } },
    { ...cat('s', 'Family Support', 180, ['India monthly transfer']), subcategoryBudgets: { 'India monthly transfer': 180 } },
    { ...cat('p', 'Planned Expenses & Goals', 960, ['Father’s insurance']), subcategoryBudgets: { 'Father’s insurance': 154 } },
  ], [tx('hc2', 'w', 22.5, 'Haircut'), tx('fi2', 'p', 154, 'Father’s insurance')]);
  const { months } = mergeBookMonths([yearly], [sheet], 'add');
  const dec = months[0];
  const by = (id: string) => dec.categories.find((c) => c.id === id)!;
  assert.equal(dec.transactions.length, 2, 'nothing doubled');
  assert.equal(dec.transactions.find((t) => t.id === 'hc')?.categoryId, 'h', 'the haircut moves to Health, as the sheet has it');
  assert.equal(by('h').planned, 260.94);
  assert.equal(by('f').planned, 334, 'its own line plus the insurance line from the mixed category');
  assert.equal(by('l').planned, 463.5, 'untouched by the sheet');
  assert.equal(by('h').subcategoryBudgets?.Haircut, 22.5);
});
