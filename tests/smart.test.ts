import test from 'node:test';
import assert from 'node:assert/strict';
import { learnCategories, suggestCategory, usualSpending, noteKey } from '../src/logic/smart';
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

test('a category usually takes the median of its last months, ', () => {
  const history = [month('2026-01', 280), month('2026-02', 420), month('2026-03', 390), month('2026-04', 0)];
  const usual = usualSpending(history, { name: 'Lifestyle and Flex' }, '2026-04');
  assert.deepEqual(usual, { typical: 390, months: 3, over: 2, under: 0 });
  assert.equal(usualSpending(history, { name: 'Lifestyle and Flex' }, '2026-02'), null, 'one month is not a habit');
});

import { recurringPayments, unusualPayments, yearOverYear, goalReachedBy, favourites, weeklySummaryText } from '../src/logic/smart';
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

test('year over year, goals, favourites and the weekly text', () => {
  const last = [month('2025-01', 100), month('2025-02', 100)];
  const now = [month('2026-01', 300), month('2026-02', 200)];
  assert.deepEqual(yearOverYear([...last, ...now], 2026, '2026-02').map((y) => [y.name, y.change]), [['Lifestyle and Flex', 150]]);
  assert.equal(goalReachedBy(300, 100, new Date(2026, 0, 15))?.getMonth(), 3);
  assert.equal(goalReachedBy(300, 0), null);
  assert.ok(favourites(months12(), '2026-06').some((f) => f.note === 'Basicfit' && f.amount === 29.99));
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

test('an amount alone suggests the category it usually goes to', async () => {
  const { guessByAmount, categoriesByUse } = await import('../src/logic/smart');
  const cats = [
    { id: 'g', name: 'Groceries', planned: 400, subcategories: ['Lidl'], bucket: 'needs' as const, themeId: 'citrus' as const, recurring: false },
    { id: 'f', name: 'Fun', planned: 100, subcategories: [], bucket: 'wants' as const, themeId: 'citrus' as const, recurring: false },
  ];
  const t = (id: string, c: string, amount: number, day: string, sub?: string) => ({ id, categoryId: c, amount, note: '', happenedAt: `${day}T12:00:00`, recurring: false, ...(sub ? { subcategory: sub } : {}) });
  const oct = { id: '2026-10', currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0, categories: cats, transactions: [t('1', 'g', 42.1, '2026-10-03', 'Lidl'), t('2', 'g', 39.5, '2026-10-10', 'Lidl'), t('3', 'g', 44, '2026-10-17', 'Lidl'), t('4', 'f', 12, '2026-10-05'), t('5', 'f', 13, '2026-10-06')] };
  const nov = { ...oct, id: '2026-11', transactions: [t('6', 'f', 11, '2026-11-02')] };
  const g = guessByAmount([oct, nov], nov, 41, new Date(2026, 10, 7))!;
  assert.equal(g.categoryId, 'g');
  assert.equal(g.subcategory, 'Lidl');
  assert.equal(guessByAmount([oct, nov], nov, 12, new Date(2026, 10, 7))!.categoryId, 'f');
  assert.equal(guessByAmount([oct], oct, 12, new Date(2026, 10, 7)), null, 'two alike payments are not enough');
  assert.equal(guessByAmount([oct, nov], nov, 250, new Date(2026, 10, 7)), null);
  assert.deepEqual(categoriesByUse([oct, nov], nov).map((c) => c.id), ['g', 'f'], 'a tie keeps the budget order');
  const busy = { ...nov, transactions: [...nov.transactions, t('7', 'f', 5, '2026-11-03')] };
  assert.deepEqual(categoriesByUse([oct, busy], busy).map((c) => c.id), ['f', 'g']);
});

test('the add sheet offers subcategories the category had in recent months', async () => {
  const { subcategoriesWithHistory } = await import('../src/logic/smart');
  const m = (id: string, subs: string[]): MonthRecord => ({ ...month(id, 10), categories: [cat(`rec-${id}`, 'Recurring', 900, subs)] });
  const nov = m('2026-11', ['Rent', 'Insurance', 'Gym']);
  const dec = m('2026-12', ['Gym', 'Transport']);
  assert.deepEqual(subcategoriesWithHistory([nov, dec], dec, 'rec-2026-12'), ['Gym', 'Transport', 'Rent', 'Insurance']);
});
