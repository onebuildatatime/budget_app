import test from 'node:test';
import assert from 'node:assert/strict';
import { learnCategories, suggestCategory, usualSpending, paceForecast, noteKey } from '../src/logic/smart';
import type { MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number, subcategories: string[] = []) => ({ id, name, planned, subcategories, bucket: 'wants' as const, themeId: 'citrus' as const, recurring: false });
const tx = (id: string, categoryId: string, amount: number, note: string, subcategory?: string) => ({ id, categoryId, amount, note, happenedAt: '2026-01-05T12:00:00Z', recurring: false, ...(subcategory ? { subcategory } : {}) });
const month = (id: string, spentFun: number, extra: ReturnType<typeof tx>[] = []): MonthRecord => ({
  id, currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0,
  categories: [cat(`fun-${id}`, 'Lifestyle and Flex', 300, ['Eating out']), cat(`rec-${id}`, 'Recurring', 900, ['Transport'])],
  transactions: [tx(`a-${id}`, `fun-${id}`, spentFun, 'Emirdag', 'Eating out'), ...extra.map((x) => ({ ...x, id: `${x.id}-${id}`, categoryId: `${x.categoryId}-${id}` }))],
});

test('a note is filed where it usually goes', () => {
  const history = [month('2026-01', 12), month('2026-02', 14, [tx('s', 'rec', 18.9, 'Stib', 'Transport')]), month('2026-03', 11, [tx('s', 'rec', 18.9, 'STIB!', 'Transport')])];
  const learned = learnCategories(history);
  const now = month('2026-04', 0);
  assert.deepEqual(suggestCategory('emirdag', now, learned), { categoryId: 'fun-2026-04', subcategory: 'Eating out', count: 3, sure: true });
  assert.equal(suggestCategory('emi', now, learned)?.categoryId, 'fun-2026-04', 'a few letters are enough');
  assert.equal(suggestCategory('stib', now, learned)?.categoryId, 'rec-2026-04');
  assert.equal(suggestCategory('zz', now, learned), null);
  assert.equal(noteKey('Café  Émirdag!'), 'cafe emirdag');
});

test('a category usually takes the median of its last months, and the pace tells where it ends', () => {
  const history = [month('2026-01', 280), month('2026-02', 420), month('2026-03', 390), month('2026-04', 0)];
  const usual = usualSpending(history, { name: 'Lifestyle and Flex' }, '2026-04');
  assert.deepEqual(usual, { typical: 390, months: 3, over: 2, under: 0 });
  assert.equal(usualSpending(history, { name: 'Lifestyle and Flex' }, '2026-02'), null, 'one month is not a habit');
  assert.deepEqual(paceForecast(150, 300, 0.4), { projected: 375, over: 75 });
  assert.equal(paceForecast(150, 300, 0.1), null, 'too early to tell');
  assert.equal(paceForecast(334, 334, 0.3, [334]), null, 'a transfer paid once has no pace');
  assert.deepEqual(paceForecast(240, 400, 0.4, [200, 20, 20]), { projected: 300, over: -100 }, 'only the everyday part is projected');
});

import { recurringPayments, unusualPayments, yearOverYear, goalReachedBy, favourites, yearPlanFromHistory, weeklySummaryText } from '../src/logic/smart';
import { appendCsvTransactions } from '../src/logic/csvImport';

const months12 = () => Array.from({ length: 6 }, (_, i) => {
  const id = `2026-0${i + 1}`;
  return month(id, 40, [tx('r', 'rec', i < 5 ? 29.99 : 34.99, 'Basicfit'), ...(i === 5 ? [tx('b', 'rec', 900, 'Bed and sofa')] : [tx('g', 'rec', 60, 'Groceries run')])]);
});

test('bills that repeat are found, with a price change', () => {
  const found = recurringPayments(months12(), '2026-06').find((r) => r.name === 'Basicfit');
  assert.equal(found?.months, 6);
  assert.equal(found?.change, 5);
  assert.equal(found?.typical, 29.99);
});

test('a payment far above its usual is unusual; a repeated one is not', () => {
  const unusual = unusualPayments(months12(), '2026-06');
  assert.deepEqual(unusual.map((u) => u.note), ['Bed and sofa']);
});

test('year over year, goals, favourites, a year plan and the weekly text', () => {
  const last = [month('2025-01', 100), month('2025-02', 100)];
  const now = [month('2026-01', 300), month('2026-02', 200)];
  assert.deepEqual(yearOverYear([...last, ...now], 2026, '2026-02').map((y) => [y.name, y.change]), [['Lifestyle and Flex', 150]]);
  assert.equal(goalReachedBy(300, 100, new Date(2026, 0, 15))?.getMonth(), 3);
  assert.equal(goalReachedBy(300, 0), null);
  assert.ok(favourites(months12(), '2026-06').some((f) => f.note === 'Basicfit' && f.amount === 29.99));
  const plan = yearPlanFromHistory([...last, ...now], 2027);
  assert.equal(plan.length, 12);
  assert.equal(plan[0].categories.find((c) => c.name === 'Lifestyle and Flex')?.planned, 200, 'January: the median of the Januaries');
  const text = weeklySummaryText(now[1], new Date(2026, 1, 20), (n) => `€${n}`, (k, v) => k.replace(/\{(\w+)\}/g, (_, x) => String(v?.[x])));
  assert.equal(text, '€1000 left with 9 days to go. Lifestyle and Flex: €100 left.');
});

test('a bank line without a category goes where its note usually went', () => {
  const history = [month('2026-01', 12), month('2026-02', 14), month('2026-03', 0)];
  const next = appendCsvTransactions(history, [{ date: '2026-03-04', amount: 11, kind: 'expense', category: '', note: 'EMIRDAG', monthId: '2026-03' }]);
  const added = next[2].transactions.at(-1)!;
  assert.equal(added.categoryId, 'fun-2026-03');
  assert.equal(added.subcategory, 'Eating out');
});

import { budgetMonthFor, monthPeriod, setMonthStartDay, suggestedStartDay } from '../src/logic/period';

test('a budget month can start on payday', () => {
  setMonthStartDay(23);
  try {
    assert.equal(budgetMonthFor(new Date(2026, 10, 30)), '2026-12');
    assert.equal(budgetMonthFor(new Date(2026, 10, 22)), '2026-11');
    assert.equal(budgetMonthFor(new Date(2026, 11, 23)), '2027-01', 'December 23 is already January');
    const p = monthPeriod('2026-12');
    assert.deepEqual([p.start.getMonth(), p.start.getDate(), p.end.getMonth(), p.end.getDate()], [10, 23, 11, 22]);
  } finally {
    setMonthStartDay(1);
  }
  assert.equal(budgetMonthFor(new Date(2026, 10, 30)), '2026-11');
  const at = (d: string) => ({ happenedAt: `${d}T12:00:00` });
  const history = [
    { id: '2026-11', transactions: [at('2026-10-23'), at('2026-10-24'), at('2026-11-02')] },
    { id: '2026-12', transactions: [at('2026-11-23'), at('2026-11-25')] },
    { id: '2026-10', transactions: [at('2026-10-01')] },
  ];
  assert.equal(suggestedStartDay(history), 23);
});
