import test from 'node:test';
import assert from 'node:assert/strict';
import { INCOME_CATEGORY_ID } from '../budgetModel';
import { parseCsvRows } from '../src/logic/csvImport';
import { buildYearImport, exportYearFile, isYearFile, parseYearFile, YEAR_FILE_HEADER, type ParsedYearFile } from '../src/logic/yearFile';

const H = YEAR_FILE_HEADER;
const line = (fields: Partial<Record<(typeof H)[number], string>>) => H.map((f) => {
  const v = fields[f] ?? (f === 'schema_version' ? '1' : '');
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}).join(',');

const FILE = [
  H.join(','),
  line({ record_type: 'month', record_id: 'm1', budget_month: '2026-01', period_start: '2025-12-31', period_end: '2026-01-30', name: 'January', amount: '3000', currency: 'EUR', source_id: 'jan.pdf', source_location: 'page 1, line 1' }),
  line({ record_type: 'month', record_id: 'm2', budget_month: '2026-02', currency: 'EUR' }),
  line({ record_type: 'income', record_id: 'i1', budget_month: '2026-01', date: '2026-01-02', name: 'Salary', amount: '2500.00', source_fields_json: '{"goal":"2600.00","actual":"2500.00"}' }),
  line({ record_type: 'income', record_id: 'i2', budget_month: '2026-02', name: 'Salary', amount: '2500' }),
  line({ record_type: 'category_budget', record_id: 'c1', budget_month: '2026-01', category_id: 'fun', name: 'Discretionary Spending', amount: '500', bucket: 'wants' }),
  line({ record_type: 'subcategory_budget', record_id: 's1', budget_month: '2026-01', category_id: 'fun', subcategory_id: 'fun/wellbeing', name: 'Wellbeing', amount: '150' }),
  line({ record_type: 'subcategory_budget', record_id: 's2', budget_month: '2026-01', category_id: 'fun', subcategory_id: 'fun/hair', name: 'Haircut' }),
  line({ record_type: 'category_budget', record_id: 'c2', budget_month: '2026-02', category_id: 'fun', name: 'Discretionary and Flex', amount: '450.50', bucket: 'wants', goal_id: 'g1' }),
  line({ record_type: 'category_budget', record_id: 'c3', budget_month: '2026-01', category_id: 'save', name: 'Emergency Fund', amount: '300' }),
  line({ record_type: 'transaction', record_id: 't1', budget_month: '2026-01', date: '2026-01-12', amount: '110', category_id: 'fun', subcategory_id: 'fun/wellbeing', note: 'massage', tags_json: '["self-care"]', source_id: 'jan.pdf', source_location: 'page 2, line 7', source_text: '01/12/2026 massage 110.00', review_status: 'verified' }),
  line({ record_type: 'transaction', record_id: 't2', budget_month: '2026-01', date: '2025-12-31', amount: '38', category_id: 'fun', subcategory_id: 'fun/hair', note: 'Barber', review_status: 'needs_review' }),
  line({ record_type: 'transaction', record_id: 't3', budget_month: '2026-01', date: '2026-01-20', amount: '20', transaction_kind: 'refund', category_id: 'fun', note: 'Returned shoes' }),
  line({ record_type: 'transaction', record_id: 't4', budget_month: '2026-01', date: '2026-01-05', amount: '300', transaction_kind: 'transfer', category_id: 'save', account_id: 'acc1', note: 'To savings' }),
  line({ record_type: 'transaction', record_id: 't5', budget_month: '2026-02', date: '2026-02-03', amount: '45.5', category_id: 'save', note: 'Late top-up' }),
  line({ record_type: 'transaction', record_id: 't6', budget_month: '2026-02', date: '2026-02-14', amount: '12.50', category_id: 'fun', subcategory_id: 'fun/wellbeing', name: 'Sauna' }),
  line({ record_type: 'account', record_id: 'a1', account_id: 'acc1', name: 'Savings account' }),
  line({ record_type: 'goal', record_id: 'g', goal_id: 'g1', name: 'Massage fund', amount: '600', date: '2026-12-31' }),
  line({ record_type: 'source', record_id: 'src1', budget_month: '2026-01', source_id: 'jan.pdf', source_fields_json: '{"sha256":"abc"}' }),
  line({ record_type: 'annotation', record_id: 'n1', budget_month: '2026-02', note: 'Snapshot 2 of 2 used' }),
].join('\n');

const parse = (text: string): ParsedYearFile => {
  const { rows, rowNumbers } = parseCsvRows(text);
  assert.ok(isYearFile(rows));
  return parseYearFile(rows, rowNumbers);
};
const empty = { months: [], goals: [], accounts: [] };

test('a yearly file imports several months with plans kept apart from what happened', () => {
  const parsed = parse(FILE);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.currency, 'EUR');
  assert.equal(parsed.warnings.length, 1, 'Emergency Fund has no budget in February');
  const result = buildYearImport(parsed.records, empty, 'EUR');
  assert.deepEqual(result.months.map((m) => m.id), ['2026-01', '2026-02']);
  const [jan, feb] = result.months;
  assert.equal(jan.monthlyLimit, '3000', 'the month row plans the month');
  assert.equal(feb.monthlyLimit, '450.5', 'without one, the month plans what its categories add up to');

  const fun = jan.categories.find((c) => c.key === 'fun')!;
  assert.equal(fun.planned, 500);
  assert.deepEqual(fun.subcategories, ['Wellbeing', 'Haircut']);
  assert.deepEqual(fun.subcategoryBudgets, { Wellbeing: 150 }, 'an unknown subcategory budget stays unknown');
  assert.equal(fun.bucket, 'wants');
  assert.equal(feb.categories.find((c) => c.key === 'fun')!.name, 'Discretionary and Flex', 'renamed, same key');
  assert.equal(feb.categories.find((c) => c.key === 'fun')!.goalId, result.goals[0].id);
  assert.equal(feb.categories.find((c) => c.key === 'save')!.planned, 0, 'added to February without a budget');

  const salary = jan.transactions.find((x) => x.importId === 'i1')!;
  assert.deepEqual([salary.kind, salary.categoryId, salary.amount, salary.note], ['income', INCOME_CATEGORY_ID, 2500, 'Salary']);
  const barber = jan.transactions.find((x) => x.importId === 't2')!;
  assert.equal(barber.happenedAt.slice(0, 7), '2025-12', 'a date outside the month is kept, never moved');
  const refund = jan.transactions.find((x) => x.importId === 't3')!;
  assert.deepEqual([refund.kind, refund.categoryId, refund.amount], ['expense', jan.categories.find((c) => c.key === 'fun')!.id, -20], 'a refund takes money off its category');
  const transfer = jan.transactions.find((x) => x.importId === 't4')!;
  assert.deepEqual([transfer.kind, transfer.accountId], ['expense', result.accounts[0].id]);
  assert.equal(jan.transactions.find((x) => x.importId === 't1')!.raw!.source_text, '01/12/2026 massage 110.00', 'source evidence is kept');
  assert.equal(feb.transactions.find((x) => x.importId === 't6')!.note, 'Sauna', 'name is the note when there is none');

  assert.deepEqual(result.summary.map((s) => [s.monthId, s.transactions, s.income, s.expenses, s.outside, s.review]), [
    ['2026-01', 5, 2500, 428, 1, 1],
    ['2026-02', 3, 2500, 58, 0, 0],
  ]);
  assert.deepEqual(result.notes.mapped, { transfer: 1 });
  assert.equal(result.notes.unknownBudgets, 1);
  assert.equal(result.notes.kept, 2, 'source and annotation rows are kept with their month');
  assert.equal(jan.archive![0].source_fields_json, '{"sha256":"abc"}');
});

test('importing the same file again adds nothing', () => {
  const parsed = parse(FILE);
  const first = buildYearImport(parsed.records, empty, 'EUR');
  const again = buildYearImport(parsed.records, first, 'EUR');
  assert.equal(again.added, 0);
  assert.equal(again.notes.duplicates, 8);
  assert.equal(again.months.flatMap((m) => m.transactions).length, 8);
  assert.equal(again.goals.length, 1, 'goals match by name');
  assert.equal(again.accounts.length, 1);
  assert.equal(again.months[0].archive!.length, 1, 'kept rows are not added twice');
  assert.ok(again.summary.every((s) => s.existing));
});

test('exporting an imported file gives back every record and field', () => {
  const parsed = parse(FILE);
  const built = buildYearImport(parsed.records, empty, 'EUR');
  const exported = exportYearFile(built.months, built.goals, built.accounts, 'EUR');
  const back = parse(exported);
  assert.deepEqual(back.errors, []);
  const byId = (records: ParsedYearFile['records']) => Object.fromEntries(records.map((r) => [r.raw.record_id, r.raw]));
  assert.deepEqual(byId(back.records), byId(parsed.records));
  // And once more through the app: still the same.
  const rebuilt = buildYearImport(back.records, empty, 'EUR');
  assert.equal(exportYearFile(rebuilt.months, rebuilt.goals, rebuilt.accounts, 'EUR'), exported);
});

test('a yearly file with mistakes is refused with the rows to fix', () => {
  const bad = [
    H.join(','),
    line({ record_type: 'month', record_id: 'm1', budget_month: '2026-13' }),
    line({ record_type: 'transaction', record_id: 'x', budget_month: '2026-01', date: '01/02/2026', amount: '12,50', category_id: 'nope' }),
    line({ record_type: 'transaction', record_id: 'x', budget_month: '2026-01', date: '2026-01-02', amount: '-5', category_id: 'nope', transaction_kind: 'gift' }),
    line({ schema_version: '2', record_type: 'month', record_id: 'v2' }),
    line({ record_type: 'income', record_id: 'i', budget_month: '2026-01', amount: '10', currency: 'USD', tags_json: 'not json' }),
    line({ record_type: 'income', record_id: 'j', budget_month: '2026-01', amount: '10', currency: 'EUR' }),
  ].join('\n');
  const parsed = parse(bad);
  const rows = (text: string) => parsed.errors.filter((e) => e.message.includes(text)).map((e) => e.row);
  assert.deepEqual(rows('budget_month must be a month'), [2]);
  assert.deepEqual(rows('date must be a date'), [3]);
  assert.deepEqual(rows('amount must be a number'), [3]);
  assert.deepEqual(rows('doesn\'t match any category_budget'), [3, 4]);
  assert.deepEqual(rows('record_id is missing or repeats'), [4]);
  assert.deepEqual(rows('more than 0'), [4]);
  assert.deepEqual(rows('transaction_kind can\'t be'), [4]);
  assert.deepEqual(rows('schema version 2'), [5]);
  assert.deepEqual(rows('tags_json must be valid JSON'), [6]);
  assert.ok(parsed.errors.some((e) => e.message.includes('more than one currency')));
});

test('trips and tags join spending across categories, and copied months are new records', async () => {
  const { yearTags, tagLabel, categoryYears } = await import('../src/logic/yearInsights');
  const { copyMonth } = await import('../src/logic/rollover');
  const trip = [
    H.join(',') + ',original_category',
    line({ record_type: 'category_budget', record_id: 'c1', budget_month: '2026-03', category_id: 'travel', name: 'Travel', amount: '600' }) + ',',
    line({ record_type: 'category_budget', record_id: 'c2', budget_month: '2026-03', category_id: 'food', name: 'Food', amount: '400' }) + ',',
    line({ record_type: 'transaction', record_id: 'h', budget_month: '2026-03', date: '2026-03-02', amount: '300', category_id: 'travel', note: 'Hotel', tags_json: '["trip:cote-divoire-2026"]' }) + ',Abidjan trip',
    line({ record_type: 'transaction', record_id: 'r', budget_month: '2026-03', date: '2026-03-03', amount: '45', category_id: 'food', note: 'Maquis', tags_json: '["trip:cote-divoire-2026","eating-out"]' }) + ',Abidjan trip',
    line({ record_type: 'transaction', record_id: 'g', budget_month: '2026-03', date: '2026-03-10', amount: '60', category_id: 'food', note: 'Groceries' }) + ',Groceries',
  ].join('\n');
  const parsed = parse(trip);
  assert.deepEqual(parsed.errors, []);
  const { months } = buildYearImport(parsed.records, empty, 'EUR');
  const tags = yearTags(months, 2026);
  assert.deepEqual(tags.map((x) => [x.tag, x.trip, x.spent, x.count]), [['trip:cote-divoire-2026', true, 345, 2], ['eating-out', false, 45, 1]]);
  assert.deepEqual(tags[0].categories.map((c) => [c.name, c.spent]), [['Travel', 300], ['Food', 45]]);
  assert.equal(tagLabel('trip:cote-divoire-2026'), 'Cote divoire 2026');
  assert.equal(tagLabel('event:anniversary-2026'), 'Anniversary 2026');
  assert.equal(tagLabel('one-off'), 'One-off');
  assert.equal(tagLabel('trip:ghent-antwerp-2025'), 'Ghent antwerp 2025');
  assert.equal(categoryYears(months, 2026, '2026-03').find((c) => c.name === 'Food')!.spent, 105, 'a tagged payment still counts once in its category');
  assert.equal(months[0].transactions.find((x) => x.importId === 'h')!.raw!.original_category, 'Abidjan trip', 'extra columns are kept');

  const next = copyMonth({ ...months[0], transactions: months[0].transactions.map((x) => ({ ...x, recurring: true })) }, '2026-04');
  assert.ok(next.categories.every((c) => c.key && !c.raw && !c.subRaw), 'copies keep the stable key but not the imported row');
  assert.ok(next.transactions.every((x) => !x.importId && !x.raw), 'repeated payments are new records');
  const exported = exportYearFile([months[0], next], [], [], 'EUR');
  const ids = parse(exported).records.map((r) => r.raw.record_id);
  assert.equal(new Set(ids).size, ids.length, 'no record ID appears twice after copying a month');
});

test('a blank imported budget is unknown, so its month is not counted as over the plan', async () => {
  const { categoryYears } = await import('../src/logic/yearInsights');
  const text = [
    H.join(','),
    line({ record_type: 'category_budget', record_id: 'a', budget_month: '2026-01', category_id: 'food', name: 'Food', amount: '100' }),
    line({ record_type: 'category_budget', record_id: 'b', budget_month: '2026-02', category_id: 'food', name: 'Food' }),
    line({ record_type: 'transaction', record_id: 't1', budget_month: '2026-01', date: '2026-01-05', amount: '80', category_id: 'food' }),
    line({ record_type: 'transaction', record_id: 't2', budget_month: '2026-02', date: '2026-02-05', amount: '300', category_id: 'food' }),
  ].join('\n');
  const { months } = buildYearImport(parse(text).records, empty, 'EUR');
  const food = categoryYears(months, 2026, '2026-02').find((c) => c.name === 'Food')!;
  assert.deepEqual([food.spent, food.plannedToDate, food.spentPlanned, food.unknownSpent], [380, 100, 80, 300]);
});

test('a note that only repeats its original category shows the item recorded with it', async () => {
  const { transactionLabel } = await import('../budgetModel');
  assert.equal(transactionLabel({ note: 'Recurring', raw: { original_category: 'Recurring', original_subcategory: 'Basicfit Gym Membership' } }), 'Basicfit Gym Membership');
  assert.equal(transactionLabel({ note: '', raw: { original_description: 'Massage Rahul' } }), 'Massage Rahul');
  assert.equal(transactionLabel({ note: 'Intermarché', raw: { original_category: 'Discretionary and Flex' } }), 'Intermarché');
  assert.equal(transactionLabel({ note: 'Coffee' }), 'Coffee');
});

test('Home shows pinned categories first and leaves out empty leftovers', async () => {
  const { homeCategories } = await import('../src/logic/yearInsights');
  const cat = (id: string, name: string, planned: number) => ({ id, name, planned, subcategories: [], bucket: 'needs' as const, themeId: 'citrus' as const, recurring: false });
  const month = { id: '2026-12', currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0,
    categories: [cat('a', 'Recurring', 900), cat('b', 'Planned Expenses & Goals', 0), cat('c', 'Lifestyle and Flex', 300), cat('d', 'Travel', 0)],
    transactions: [{ id: 't', categoryId: 'd', amount: 5, note: '', happenedAt: '2026-12-02T12:00:00Z', recurring: false }] };
  assert.deepEqual(homeCategories(month, []).map((c) => c.name), ['Recurring', 'Lifestyle and Flex', 'Travel'], 'empty with no spending is hidden');
  assert.deepEqual(homeCategories(month, ['lifestyle and flex']).map((c) => c.name), ['Lifestyle and Flex', 'Recurring', 'Travel']);
  const tx = (id: string, categoryId: string, amount: number) => ({ id, categoryId, amount, note: '', happenedAt: '2026-12-02T12:00:00Z', recurring: false });
  const busy = { ...month, categories: [cat('e', 'Events', 270), cat('f', 'Family Support', 334), cat('h', 'Health', 230), cat('l', 'Lifestyle', 400)],
    transactions: [tx('1', 'e', 270), tx('2', 'f', 334), tx('3', 'h', 238.44), tx('4', 'l', 120)] };
  assert.deepEqual(homeCategories(busy, []).map((c) => c.name), ['Health', 'Lifestyle', 'Events', 'Family Support'], 'over budget first, finished last');
});

test('a subcategory planned in one month is not compared against the whole year', async () => {
  const { categoryYears } = await import('../src/logic/yearInsights');
  const cat = (subcategoryBudgets?: Record<string, number>) => ({ id: 'r', key: 'recurring', name: 'Recurring', planned: 900, subcategories: ['Transport'], ...(subcategoryBudgets ? { subcategoryBudgets } : {}), bucket: 'needs' as const, themeId: 'citrus' as const, recurring: false });
  const tx = (id: string, amount: number, day: string) => ({ id, categoryId: 'r', amount, note: 'Stib', subcategory: 'Transport', happenedAt: `${day}T12:00:00Z`, recurring: false });
  const months = [
    { id: '2026-11', currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0, categories: [cat()], transactions: [tx('a', 49, '2026-11-02')] },
    { id: '2026-12', currencyCode: 'EUR', monthlyLimit: '0', updatedAt: 0, categories: [cat({ Transport: 56 })], transactions: [tx('b', 56, '2026-12-01')] },
  ];
  const [row] = categoryYears(months, 2026, '2026-12');
  const transport = row.subcategories.find((s) => s.name === 'Transport')!;
  assert.deepEqual([transport.spent, transport.planned, transport.unplannedSpent], [105, 56, 49]);
});
