import test from 'node:test';
import assert from 'node:assert/strict';
import { repairSheetLineBudgets } from '../src/logic/sheetRepair';
import type { MonthRecord } from '../budgetModel';

const plan = (name: string, budget: number, spent: number) => ({
  schema_version: '1', record_type: 'annotation', original_category: name,
  source_fields_json: JSON.stringify({ original_category_budget: budget.toFixed(2), original_reported_spend: spent.toFixed(2) }),
});
const pay = (id: string, categoryId: string, subcategory: string, amount: number, from: string) => ({
  id, kind: 'expense' as const, categoryId, subcategory, amount, note: '', happenedAt: '2026-12-01T11:00:00Z', recurring: false,
  raw: { source_id: 'December.csv', original_category: from, original_subcategory: subcategory },
});
const cat = (id: string, name: string, planned: number, subcategoryBudgets: Record<string, number>) => ({
  id, key: name.toLowerCase(), name, planned, subcategories: Object.keys(subcategoryBudgets), subcategoryBudgets, bucket: 'wants' as const, themeId: 'citrus' as const, recurring: false,
});

test('line budgets made up from a sheet’s spending are removed, real plans stay', () => {
  const dec: MonthRecord = {
    id: '2026-12', currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0,
    archive: [plan('Lifestyle & Personal', 266.56, 36.82), plan('Planned Expenses & Goals', 960, 960)],
    categories: [cat('l', 'Lifestyle', 432.56, { 'Small unexpected': 31.02, 'Eating out': 5.8, Styling: 166, Groceries: 80 }), cat('e', 'Events', 270, { Christmas: 120 })],
    transactions: [pay('1', 'l', 'Small unexpected', 31.02, 'Lifestyle & Personal'), pay('2', 'l', 'Eating out', 5.8, 'Lifestyle & Personal'), pay('3', 'l', 'Styling', 166, 'Planned Expenses & Goals'), pay('4', 'e', 'Christmas', 120, 'Planned Expenses & Goals')],
  };
  const feb: MonthRecord = { id: '2027-02', currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0, transactions: [], categories: [cat('e2', 'Events', 70, { Christmas: 120 }), cat('l2', 'Lifestyle', 400, { Groceries: 80 })] };
  const [d, f] = repairSheetLineBudgets([dec, feb]);
  assert.deepEqual(d.categories[0].subcategoryBudgets, { Styling: 166, Groceries: 80 }, 'a typed-in budget and a planned item stay');
  assert.deepEqual(d.categories[1].subcategoryBudgets, { Christmas: 120 });
  assert.deepEqual(f.categories[0].subcategoryBudgets, {}, 'Christmas isn’t copied into February');
  assert.deepEqual(f.categories[1].subcategoryBudgets, { Groceries: 80 });
  const again = repairSheetLineBudgets([d, f]);
  assert.equal(again[0], d);
  assert.equal(again[1], f);
});

test('empty, unbudgeted lines leave the month under way; lines with payments, a budget or a goal stay', async () => {
  const { dropEmptyLines } = await import('../src/logic/sheetRepair');
  const m = {
    id: '2026-12', currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0,
    categories: [{ id: 'l', name: 'Lifestyle', planned: 275, subcategories: ['Eating out', 'Clothing', 'Swimming', 'Styling', 'Trip'], subcategoryBudgets: { Styling: 166 }, subcategoryGoals: { Trip: 'g1' }, bucket: 'wants', themeId: 'citrus', recurring: false }],
    transactions: [{ id: 't', kind: 'expense', categoryId: 'l', subcategory: 'eating out', amount: 5.8, note: '', happenedAt: '2026-12-01T12:00:00Z', recurring: false }],
  } as unknown as import('../budgetModel').MonthRecord;
  const nov = { ...m, id: '2026-11' };
  const [dec, before] = dropEmptyLines([m, nov], '2026-12');
  assert.deepEqual(dec.categories[0].subcategories, ['Eating out', 'Styling', 'Trip']);
  assert.equal(before, nov, 'other months are left alone');
});
