import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createEmptyMonth,
  createInitialBudgetState,
  type Category,
  type Goal,
  type MonthRecord,
  type Transaction,
} from '../budgetModel';
import { loadBooks, materializeBooks, removeBook, switchBook, type BooksState } from '../src/logic/books';
import { copyMonth, rollForward } from '../src/logic/rollover';
import { applyGoalContribution, goalIdFor, keepOpenGoalLinks, monthlyNeeded, relinkGoals, withoutTransaction } from '../src/logic/goals';
import { buildBackup, parseBackup, transactionsCsv } from '../src/logic/backup';
import { buildTemplateCategories, buildTripCategories, monthlyTemplates, tripTemplates } from '../src/budgetTemplate';
import { daysLeftInPeriod, formatTripRange, monthPeriod, tripLength } from '../src/logic/period';
import { dailyPlan } from '../src/logic/daily';

const category = (o: Partial<Category> = {}): Category => ({
  id: 'cat-1',
  name: 'Household',
  planned: 500,
  subcategories: ['Groceries'],
  bucket: 'needs',
  themeId: 'citrus',
  recurring: false,
  ...o,
});

const tx = (o: Partial<Transaction> = {}): Transaction => ({
  id: 'txn-1',
  kind: 'expense',
  categoryId: 'cat-1',
  amount: 10,
  note: '',
  happenedAt: '2026-11-05T12:00:00.000Z',
  recurring: false,
  ...o,
});

const month = (id: string, o: Partial<MonthRecord> = {}): MonthRecord => ({
  id,
  currencyCode: 'EUR',
  monthlyLimit: '1000',
  categories: [category()],
  transactions: [],
  updatedAt: 0,
  ...o,
});

const booksState = (): BooksState => {
  const preferences = { ...createInitialBudgetState().preferences, currencyCode: 'EUR' };
  return {
    budgets: [
      { id: 'a', name: 'Personal', currencyCode: 'USD', months: [] },
      { id: 'b', name: 'Trip', currencyCode: 'JPY', months: [month('2026-12')], kind: 'trip' },
    ],
    activeBudgetId: 'a',
    months: [month('2026-11')],
    activeMonthId: '2026-11',
    preferences,
  };
};

test('switchBook swaps months and currency and stores the old active budget', () => {
  const state = booksState();
  const next = { ...state, ...switchBook(state, 'b') };
  assert.equal(next.activeBudgetId, 'b');
  assert.deepEqual(next.months.map((m) => m.id), ['2026-12']);
  assert.equal(next.preferences.currencyCode, 'JPY');
  const personal = next.budgets.find((b) => b.id === 'a')!;
  assert.deepEqual(personal.months.map((m) => m.id), ['2026-11']);
  assert.equal(personal.currencyCode, 'EUR');

  const back = { ...next, ...switchBook(next, 'a') };
  assert.deepEqual(back.months.map((m) => m.id), ['2026-11']);
  assert.equal(back.preferences.currencyCode, 'EUR');
  assert.deepEqual(back.budgets.find((b) => b.id === 'b')!.months.map((m) => m.id), ['2026-12']);
});

test('switchBook is a no-op for the active or an unknown budget', () => {
  assert.equal(switchBook(booksState(), 'a'), null);
  assert.equal(switchBook(booksState(), 'nope'), null);
});

test('removeBook switches away from the active budget before deleting it', () => {
  const next = { ...booksState(), ...removeBook(booksState(), 'a') };
  assert.equal(next.activeBudgetId, 'b');
  assert.deepEqual(next.budgets.map((b) => b.id), ['b']);
  assert.deepEqual(next.months.map((m) => m.id), ['2026-12']);
  const empty = removeBook({ ...next } as BooksState, 'b')!;
  assert.equal(empty.months?.length, 0, 'deleting the last budget leaves an empty workspace');
  assert.notEqual(empty.activeBudgetId, 'b');
  assert.equal(empty.budgets?.length, 1);
  assert.equal(removeBook(booksState(), 'missing'), null);
});

test('materializeBooks and loadBooks round-trip every budget', () => {
  const state = booksState();
  const all = materializeBooks(state);
  assert.deepEqual(all.map((b) => b.months.length), [1, 1]);
  const loaded = loadBooks(all, 'b', state.preferences);
  assert.equal(loaded.activeBudgetId, 'b');
  assert.equal(loaded.preferences.currencyCode, 'JPY');
  assert.deepEqual(loaded.budgets.find((b) => b.id === 'b')!.months, []);
  assert.equal(loaded.budgets.find((b) => b.id === 'a')!.months.length, 1);
});

test('copyMonth gives categories new ids and remaps recurring transactions', () => {
  const source = month('2026-10', {
    transactions: [
      tx({ id: 'rent', recurring: true, happenedAt: new Date(2026, 9, 31, 12).toISOString() }),
      tx({ id: 'coffee', recurring: false }),
      tx({ id: 'salary', kind: 'income', categoryId: '__income__', recurring: true }),
    ],
  });
  const copy = copyMonth(source, '2026-11');
  assert.equal(copy.id, '2026-11');
  assert.notEqual(copy.categories[0].id, 'cat-1');
  assert.equal(copy.transactions.length, 2);
  const rent = copy.transactions.find((t) => t.kind === 'expense')!;
  assert.equal(rent.categoryId, copy.categories[0].id);
  assert.equal(new Date(rent.happenedAt).getDate(), 30, 'Oct 31 clamps to Nov 30');
  assert.equal(copy.transactions.find((t) => t.kind === 'income')!.categoryId, '__income__');
  assert.equal(copyMonth(source, '2026-11', false).transactions.length, 0);
});

test('rollForward creates only the next month and never fabricates missing history', () => {
  const months = [month('2026-09', { transactions: [tx({ recurring: true })] })];
  assert.equal(rollForward(months, '2026-11'), null, 'a gap does not create past or current months');
  const result = rollForward(months, '2026-10')!;
  assert.deepEqual(result.months.map((m) => m.id), ['2026-09', '2026-10']);
  assert.equal(result.created.length, 1);
  assert.equal(result.created[0].transactions.length, 1, 'recurring items carry forward once');
  assert.equal(rollForward(result.months, '2026-10'), null);
  assert.equal(rollForward([month('2026-12')], '2026-11'), null, 'never creates from future months');
});

test('goal contributions follow add, edit and delete, with subcategory links winning', () => {
  const goals: Goal[] = [
    { id: 'g1', name: 'Emergency', target: 1000, saved: 100, themeId: 'clay' },
    { id: 'g2', name: 'House', target: 1000, saved: 0, themeId: 'clay' },
  ];
  const cats = [category({ goalId: 'g1', subcategories: ['House'], subcategoryGoals: { House: 'g2' } })];
  assert.equal(goalIdFor(cats[0], tx()), 'g1');
  assert.equal(goalIdFor(cats[0], tx({ subcategory: 'House' })), 'g2');
  assert.equal(goalIdFor(cats[0], tx({ kind: 'income' })), undefined);

  const added = applyGoalContribution(goals, cats, undefined, tx({ amount: 50 }));
  assert.equal(added[0].saved, 150);
  const moved = applyGoalContribution(added, cats, tx({ amount: 50 }), tx({ amount: 20, subcategory: 'House' }));
  assert.deepEqual(moved.map((g) => g.saved), [100, 20]);
  const deleted = applyGoalContribution(moved, cats, tx({ amount: 20, subcategory: 'House' }));
  assert.deepEqual(deleted.map((g) => g.saved), [100, 0]);
  assert.equal(applyGoalContribution(goals, [category()], undefined, tx()), goals, 'unlinked is untouched');
});

test('backups round-trip and reject bad files', () => {
  const state = { ...booksState(), accounts: [{ id: 'acc', name: 'Bank', kinds: ['spending' as const], customKinds: [] }], goals: [] };
  const text = JSON.stringify(buildBackup(state));
  const data = parseBackup(text);
  assert.equal(data.budgets.length, 2);
  assert.equal(data.budgets.find((b) => b.id === 'a')!.months.length, 1, 'active budget months are included');
  assert.equal(data.activeBudgetId, 'a');
  assert.throws(() => parseBackup('not json'), /not valid JSON/);
  assert.throws(() => parseBackup('{"app":"other"}'), /isn't a Budget Buddy backup/);
  assert.throws(() => parseBackup(text.replace('"version":1', '"version":99')), /newer version/);
  assert.throws(() => parseBackup(text.replace('"months":[{"id":"2026-11"', '"months":[{"id":"bad"')), /damaged/);
  const invalidCategory = JSON.parse(text);
  invalidCategory.data.budgets[0].months[0].categories[0] = null;
  assert.throws(() => parseBackup(JSON.stringify(invalidCategory)), /damaged/);
  const invalidTransaction = JSON.parse(text);
  invalidTransaction.data.budgets[0].months[0].transactions = [{ id: 'broken', amount: '12' }];
  assert.throws(() => parseBackup(JSON.stringify(invalidTransaction)), /damaged/);
  const invalidAccount = JSON.parse(text);
  invalidAccount.data.accounts[0].kinds = null;
  assert.throws(() => parseBackup(JSON.stringify(invalidAccount)), /damaged/);
  const duplicateBudget = JSON.parse(text);
  duplicateBudget.data.budgets[1].id = duplicateBudget.data.budgets[0].id;
  assert.throws(() => parseBackup(JSON.stringify(duplicateBudget)), /damaged/);
});

test('transactionsCsv escapes cells and signs amounts', () => {
  const books = [
    {
      id: 'a',
      name: 'Personal',
      currencyCode: 'EUR',
      months: [
        month('2026-11', {
          transactions: [
            tx({ note: 'Lidl, "big" shop', accountId: 'acc', subcategory: 'Groceries' }),
            tx({ id: 't2', kind: 'income', categoryId: '__income__', amount: 2000, note: 'Salary' }),
          ],
        }),
      ],
    },
  ];
  const lines = transactionsCsv(books, [{ id: 'acc', name: 'Bank', kinds: ['spending'], customKinds: [] }]).trim().split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[1], '2026-11-05,Personal,2026-11,Expense,Household,Groceries,Bank,-10,EUR,"Lidl, ""big"" shop",');
  assert.match(lines[2], /,Income,,,,2000,EUR,Salary,$/);
});

test('templates assign exactly the whole amount', () => {
  for (const tpl of [...monthlyTemplates, ...tripTemplates]) {
    assert.equal(Math.round(tpl.items.reduce((s, i) => s + i.share, 0) * 100), 100, tpl.id);
  }
  for (const tpl of tripTemplates) {
    assert.equal(tpl.items.at(-1)?.name, 'Buffer', tpl.id);
  }
  for (const amount of [3296.84, 1234.57, 300000]) {
    const sum = (cs: Category[]) => Math.round(cs.reduce((s, c) => s + c.planned, 0) * 100) / 100;
    for (const tpl of monthlyTemplates) assert.equal(sum(buildTemplateCategories(amount, tpl.id)), amount, tpl.id);
    for (const tpl of tripTemplates) assert.equal(sum(buildTripCategories(amount, tpl.id)), amount, tpl.id);
  }
});

test('daily plan sets bills and saving aside and spreads the rest over the days left', () => {
  const cat = (id: string, planned: number, bucket: 'needs' | 'wants' | 'savings', recurring = false) =>
    ({ id, name: id, planned, subcategories: [], bucket, themeId: 'sun' as const, recurring });
  const tx = (categoryId: string, amount: number, day: number) =>
    ({ id: `${categoryId}${day}`, categoryId, amount, note: '', happenedAt: new Date(2026, 10, day, 12).toISOString(), recurring: false });
  const month = {
    ...createEmptyMonth('2026-11', '2100', 'EUR'),
    categories: [cat('rent', 1000, 'needs', true), cat('food', 300, 'needs'), cat('fun', 300, 'wants'), cat('save', 200, 'savings')],
    transactions: [tx('rent', 1000, 1), tx('food', 30, 1), tx('fun', 10, 2), tx('food', 5, 3)],
  };
  const plan = dailyPlan(month, monthPeriod('2026-11'), new Date(2026, 10, 3, 9))!;
  assert.equal(plan.daysLeft, 28);
  assert.equal(plan.baseAllowance, 20);
  assert.equal(plan.allowanceToday, 20);
  assert.equal(plan.safeToday, 15);
  assert.deepEqual(plan.days.slice(0, 4), [30, 10, 5, null]);
  assert.equal(plan.daysUnder, 1);
  assert.equal(plan.flexibleLeft, 555);
  assert.equal(plan.setAside, 200);
  assert.equal(plan.forecast, 0);
  assert.deepEqual(plan.envelopes.map((e) => [e.category.id, e.left]), [['food', 265], ['fun', 290]]);
  assert.deepEqual(plan.bills.map((b) => b.category.id), ['rent', 'save']);
  assert.equal(dailyPlan(month, monthPeriod('2026-11'), new Date(2026, 11, 1)), null);
});

test('period helpers', () => {
  const nov = monthPeriod('2026-11');
  assert.equal(nov.end.getDate(), 30);
  assert.equal(daysLeftInPeriod(nov, new Date(2026, 10, 30)), 1);
  assert.equal(daysLeftInPeriod(nov, new Date(2026, 9, 30)), null);
  const trip = { start: '2026-12-20', end: '2027-01-05' };
  assert.equal(tripLength(trip), 17);
  assert.equal(formatTripRange(trip, 'en-US'), 'Dec 20, 2026 – Jan 5, 2027');
});

test('trends: monthly totals, category changes and shares', async () => {
  const { monthlyTotals, categoryChanges, categoryShares, dailyTotals } = await import('../src/logic/trends');
  const oct = month('2026-10', { transactions: [tx({ amount: 100 }), tx({ id: 't2', amount: 50 })] });
  const nov = month('2026-11', {
    categories: [category({ id: 'n1' }), category({ id: 'n2', name: 'Fun' })],
    transactions: [tx({ categoryId: 'n1', amount: 90 }), tx({ id: 't3', categoryId: 'n2', amount: 30 }), tx({ id: 'i', kind: 'income', amount: 999 })],
  });
  const dec = month('2026-12');
  assert.deepEqual(
    monthlyTotals([dec, nov, oct], '2026-11').map((m) => [m.monthId, m.spent]),
    [['2026-10', 150], ['2026-11', 120]],
  );
  const changes = categoryChanges(nov, oct);
  assert.deepEqual(changes.map((c) => [c.name, c.change, c.percent]), [['Household', -60, -40], ['Fun', 30, null]]);
  const shares = categoryShares(nov);
  assert.equal(shares[0].name, 'Household');
  assert.equal(shares[0].share, 0.75);
  const days = dailyTotals(nov, { start: new Date(2026, 10, 4, 12), end: new Date(2026, 10, 6, 12) });
  assert.deepEqual(days.map((d) => d.spent), [0, 120, 0]);
});

test('budget alerts fire only when crossing 85% or 100%', async () => {
  const { budgetAlert } = await import('../src/logic/alerts');
  assert.equal(budgetAlert('Food', 100, 50, 80), null);
  assert.match(budgetAlert('Food', 100, 80, 90)!.message, /90% of its budget/);
  assert.equal(budgetAlert('Food', 100, 86, 95), null, 'already past 85%');
  assert.equal(budgetAlert('Food', 100, 95, 101)!.tone, 'over');
  assert.equal(budgetAlert('Food', 100, 50, 120)!.tone, 'over', 'jumping straight past 100% says over');
  assert.equal(budgetAlert('Food', 100, 120, 130), null, 'already over');
  assert.equal(budgetAlert('Food', 0, 0, 10), null, 'no budget');
  assert.equal(budgetAlert('Food', 100, 90, 80), null, 'spending went down');
});

test('Siri and Shortcuts links prefill an expense and ignore everything else', async () => {
  const { parseAddLink } = await import('../src/logic/links');
  assert.deepEqual(parseAddLink('budgetbuddy://add?amount=12.499&note=Flat%20white'), { amount: '12.5', note: 'Flat white' });
  assert.deepEqual(parseAddLink('budgetbuddy://add?note=Lunch+out'), { amount: '', note: 'Lunch out' });
  assert.deepEqual(parseAddLink('budgetbuddy://add?amount=-3&note=%E0%A4%'), { amount: '', note: '' });
  assert.equal(parseAddLink('budgetbuddy://expo-development-client/?url=http%3A%2F%2Flocalhost'), null);
  assert.equal(parseAddLink('https://example.com/add?amount=1'), null);
});

test('linking a subcategory to a goal counts this month, unlinking takes it back, and copies drop reached goals', () => {
  const goals = [{ id: 'g', name: 'Anniversary', target: 500, saved: 0, themeId: 'citrus' as const }];
  const plain = { id: 'c', name: 'Planned', planned: 300, subcategories: ['Anniversary', 'Gifts'], bucket: 'wants' as const, themeId: 'citrus' as const, recurring: false };
  const linked = { ...plain, subcategoryGoals: { Anniversary: 'g' } };
  const txs = [
    { id: 't1', kind: 'expense' as const, categoryId: 'c', subcategory: 'Anniversary', amount: 150, note: '', happenedAt: '2026-12-01T12:00:00.000Z', recurring: false },
    { id: 't2', kind: 'expense' as const, categoryId: 'c', subcategory: 'Gifts', amount: 40, note: '', happenedAt: '2026-12-02T12:00:00.000Z', recurring: false },
  ];
  const afterLink = relinkGoals(goals, txs, plain, linked);
  assert.equal(afterLink[0].saved, 150, 'only the linked subcategory pays in');
  assert.equal(relinkGoals(afterLink, txs, linked, plain)[0].saved, 0);
  assert.deepEqual(keepOpenGoalLinks(linked, afterLink).subcategoryGoals, { Anniversary: 'g' }, 'an open goal stays linked');
  assert.equal(keepOpenGoalLinks(linked, [{ ...afterLink[0], saved: 500 }]).subcategoryGoals, undefined, 'a reached goal is unlinked');
  assert.equal(keepOpenGoalLinks({ ...plain, goalId: 'gone' }, afterLink).goalId, undefined, 'a deleted goal is unlinked');
  const source = { id: '2026-12', currencyCode: 'EUR', monthlyLimit: '300', categories: [linked], transactions: txs, updatedAt: 0 };
  assert.deepEqual(copyMonth(source, '2027-01', true, afterLink).categories[0].subcategoryGoals, { Anniversary: 'g' });
});

test('deleting a transaction takes it out of its month and out of the goal it paid into', () => {
  const goals = [{ id: 'g', name: 'Trip', target: 500, saved: 200, themeId: 'citrus' as const }];
  const category = { id: 'c', name: 'Saving', planned: 100, subcategories: [], goalId: 'g', bucket: 'savings' as const, themeId: 'citrus' as const, recurring: false };
  const tx = { id: 't', kind: 'expense' as const, categoryId: 'c', amount: 80, note: '', happenedAt: '2026-12-01T12:00:00.000Z', recurring: false };
  const months = [
    { id: '2026-12', currencyCode: 'EUR', monthlyLimit: '100', categories: [category], transactions: [tx], updatedAt: 0 },
    { id: '2027-01', currencyCode: 'EUR', monthlyLimit: '100', categories: [category], transactions: [tx], updatedAt: 0 },
  ];
  const next = withoutTransaction(months, goals, '2026-12', tx);
  assert.equal(next.months[0].transactions.length, 0);
  assert.equal(next.months[1].transactions.length, 1, 'other months are untouched');
  assert.equal(next.goals[0].saved, 120);
});

test('a goal with a target date shows what it still needs each month', () => {
  const goal = { id: 'g', name: 'Trip', target: 1200, saved: 300, themeId: 'citrus' as const, targetDate: '2027-05-15' };
  const today = new Date(2026, 11, 10); // 10 Dec 2026: Dec to May is 6 months
  assert.equal(monthlyNeeded(goal, today), 150);
  assert.equal(monthlyNeeded({ ...goal, targetDate: undefined }, today), null, 'no date, no monthly amount');
  assert.equal(monthlyNeeded({ ...goal, saved: 1200 }, today), null, 'reached goals need nothing');
  assert.equal(monthlyNeeded({ ...goal, targetDate: '2026-11-30' }, today), null, 'a passed date needs a new one');
  assert.equal(monthlyNeeded({ ...goal, targetDate: '2026-12-31' }, today), 900, 'this month only');
});

test('daily plan leaves planned payments out of day-to-day spending', async () => {
  const { dailyPlan } = await import('../src/logic/daily');
  const { monthPeriod } = await import('../src/logic/period');
  const cat = (id: string, name: string, planned: number, subcategoryBudgets?: Record<string, number>) =>
    ({ id, name, planned, subcategories: Object.keys(subcategoryBudgets ?? {}), ...(subcategoryBudgets ? { subcategoryBudgets } : {}), bucket: 'needs' as const, themeId: 'citrus' as const, recurring: false });
  const pay = (id: string, categoryId: string, amount: number, subcategory?: string) =>
    ({ id, categoryId, amount, note: '', happenedAt: new Date(2026, 10, 1, 10).toISOString(), recurring: false, ...(subcategory ? { subcategory } : {}) });
  const m = { id: '2026-11', currencyCode: 'EUR', monthlyLimit: '1000', updatedAt: 0,
    categories: [cat('h', 'House', 500, { Cleaning: 82 }), cat('f', 'Food', 300)],
    transactions: [pay('a', 'h', 300), pay('b', 'h', 82, 'Cleaning'), pay('c', 'f', 12)] };
  const plan = dailyPlan(m, monthPeriod('2026-11'), new Date(2026, 10, 2, 9))!;
  assert.equal(plan.days[0], 12, 'the rent-sized payment and the planned cleaning are not day-to-day spending');
  assert.equal(Math.round(plan.baseAllowance * 30), 800 - 382, 'the daily share is what is left after them');
});

test('pace counts day-to-day money only: bills, savings and planned payments are left out', async () => {
  const { everydayPace } = await import('../src/logic/daily');
  const c = (id: string, name: string, planned: number, extra = {}) => ({ id, name, planned, subcategories: [], bucket: 'wants' as const, themeId: 'citrus' as const, recurring: false, ...extra });
  const tx = (id: string, categoryId: string, amount: number) => ({ id, categoryId, amount, note: '', happenedAt: '2026-12-01T12:00:00Z', recurring: false });
  const month = {
    id: '2026-12', currencyCode: 'EUR' as const, monthlyLimit: '0', updatedAt: 0,
    categories: [c('e', 'Events', 270), c('l', 'Lifestyle', 432.56), c('r', 'Recurring', 936), c('s', 'Savings', 193, { bucket: 'savings' })],
    transactions: [tx('1', 'e', 120), tx('2', 'e', 150), tx('3', 'l', 166), tx('4', 'l', 20), tx('5', 'r', 742), tx('6', 's', 193)],
  };
  const pace = everydayPace(month);
  assert.deepEqual([pace.spent, pace.planned], [20, 266.56]);
  assert.equal(pace.ratio.get('e'), null, 'Christmas and the anniversary paid in one go aren’t ahead of pace');
  assert.equal(pace.ratio.get('r'), null);
});
