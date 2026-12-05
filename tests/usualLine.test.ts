import test from 'node:test';
import assert from 'node:assert/strict';
import { usualSubcategory } from '../src/logic/smart';
import type { MonthRecord } from '../budgetModel';

const month = (id: string): MonthRecord => ({
  id, currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0,
  categories: [
    { id: `l-${id}`, key: 'lifestyle', name: 'Lifestyle', planned: 300, subcategories: ['Groceries'], bucket: 'wants', themeId: 'citrus', recurring: false },
    { id: `h-${id}`, key: 'household', name: 'Household', planned: 500, subcategories: ['Groceries'], bucket: 'needs', themeId: 'citrus', recurring: false },
  ],
  transactions: [
    { id: `a-${id}`, kind: 'expense', categoryId: `l-${id}`, subcategory: 'Groceries', amount: 12.15, note: '', happenedAt: `${id}-05T12:00:00Z`, recurring: false },
    { id: `c-${id}`, kind: 'expense', categoryId: `h-${id}`, subcategory: 'Groceries', amount: 172, note: '', happenedAt: `${id}-01T12:00:00Z`, recurring: false },
  ],
} as MonthRecord);

test('a line’s usual amount comes from its own category, not a same-named line elsewhere', () => {
  const months = [month('2026-10'), month('2026-11')];
  assert.equal(usualSubcategory(months, 'Groceries', '2026-12', 6, '#lifestyle'), 12.15);
  assert.equal(usualSubcategory(months, 'Groceries', '2026-12', 6, '#household'), 172);
});

test('importing a corrected file again moves payments filed elsewhere before, and drops the empty old line', async () => {
  const { parseCsvRows } = await import('../src/logic/csvImport');
  const { parseYearFile, buildYearImport } = await import('../src/logic/yearFile');
  const head = 'schema_version,record_type,record_id,budget_month,date,name,amount,currency,category_id,subcategory_id,transaction_kind';
  const file = (cat: string, sub: string) => [
    head,
    '1,month,month-2026-10,2026-10,,October,500,EUR,,,',
    '1,category_budget,cb-l,2026-10,,Lifestyle,100,EUR,lifestyle,,',
    '1,category_budget,cb-h,2026-10,,Household,400,EUR,household,,',
    '1,subcategory_budget,sb-l,2026-10,,Groceries,,EUR,lifestyle,lifestyle/groceries,',
    '1,subcategory_budget,sb-h,2026-10,,Groceries,,EUR,household,household/groceries,',
    `1,transaction,tx-1,2026-10,2026-10-05,Bananas,1.85,EUR,${cat},${sub},expense`,
  ].join('\n');
  const build = (text: string, months: MonthRecord[]) => {
    const { rows, rowNumbers } = parseCsvRows(text);
    return buildYearImport(parseYearFile(rows, rowNumbers).records, { months, goals: [], accounts: [] }, 'EUR');
  };
  const first = build(file('lifestyle', 'lifestyle/groceries'), []);
  const fixed = file('household', 'household/groceries').split('\n').filter((l) => !l.includes('sb-l')).join('\n');
  const again = build(fixed, first.months);
  assert.equal(again.added, 0);
  assert.equal(again.notes.corrected, 1);
  const [oct] = again.months;
  const life = oct.categories.find((c) => c.key === 'lifestyle')!;
  const house = oct.categories.find((c) => c.key === 'household')!;
  assert.deepEqual(oct.transactions.map((x) => [x.categoryId, x.subcategory]), [[house.id, 'Groceries']]);
  assert.deepEqual(life.subcategories, []);
});

test('a file that only plans lines for a month already here adds them with their budgets, and counts as new', async () => {
  const { parseCsvRows } = await import('../src/logic/csvImport');
  const { parseYearFile, buildYearImport } = await import('../src/logic/yearFile');
  const head = 'schema_version,record_type,record_id,budget_month,date,name,amount,currency,category_id,subcategory_id,transaction_kind';
  const text = [
    head,
    '1,subcategory_budget,sb-r,2026-10,,Groceries,172,EUR,household,household/groceries,',
    '1,subcategory_budget,sb-e,2026-10,,Electricity,39,EUR,household,household/electricity,',
  ].join('\n');
  const { rows, rowNumbers } = parseCsvRows(text);
  const plan = buildYearImport(parseYearFile(rows, rowNumbers).records, { months: [month('2026-10')], goals: [], accounts: [] }, 'EUR');
  const house = plan.months[0].categories.find((c) => c.key === 'household')!;
  assert.equal(plan.added, 0);
  assert.equal(plan.notes.linesPlanned, 2);
  assert.deepEqual(house.subcategoryBudgets, { Groceries: 172, Electricity: 39 });
  assert.deepEqual(house.subcategories, ['Groceries', 'Electricity']);
  assert.equal(house.planned, 500);
});
