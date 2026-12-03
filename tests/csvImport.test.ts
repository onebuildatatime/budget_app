import test from 'node:test';
import assert from 'node:assert/strict';
import { type MonthRecord, UNCATEGORIZED_CATEGORY_ID } from '../budgetModel';
import { addMissingCsvMonths, appendCsvTransactions, applyCsvImport, createCsvStarterBudget, createWorksheetBudget, csvStarterMonths, inferCsvDateOrder, inferWorksheetMonth, parseCsv, parseCsvRows, planWorksheetMonths, prepareCsvImport, splitWorksheets, suggestCsvMapping, tableFromRows } from '../src/logic/csvImport';
import { useImportNavigation } from '../src/store/useImportNavigation';
import { transactionsCsv } from '../src/logic/backup';

const month: MonthRecord = { id: '2026-11', currencyCode: 'EUR', monthlyLimit: '1000', updatedAt: 0, categories: [{ id: 'groceries', name: 'Groceries', planned: 300, subcategories: [], bucket: 'needs', themeId: 'citrus', recurring: false }], transactions: [{ id: 'existing', kind: 'expense', categoryId: 'groceries', amount: 5, note: '', happenedAt: '2026-11-01T12:00:00.000Z', recurring: false }] };

test('CSV import parses quoted notes and appends to the selected month without changing the budget', () => {
  const table = parseCsv('\uFEFFDate,Amount,Type,Category,Note,Currency\r\n2026-11-05,-12.50,Expense,groceries,"Shop, ""local""\nmarket",EUR\r\n2026-11-06,100,Income,,Pay,EUR');
  const rows = prepareCsvImport(table, suggestCsvMapping(table.headers), [month], 'EUR', true);
  assert.equal(rows[0].note, 'Shop, "local"\nmarket');
  assert.equal(rows[0].kind, 'expense');
  assert.equal(rows[1].kind, 'income');
  const updated = appendCsvTransactions([month], rows)[0];
  assert.equal(updated.monthlyLimit, '1000');
  assert.equal(updated.categories, month.categories);
  assert.equal(updated.transactions.length, 3);
  assert.equal(updated.transactions[0].id, 'existing');
  assert.equal(updated.transactions[1].categoryId, 'groceries');
  assert.equal(month.transactions.length, 1);
});

test('amount direction is explicit and unknown categories are not invented', () => {
  const table = parseCsv('Date,Amount,Category\n2026-11-05,12,Unknown\n2026-11-06,-20,');
  const map = suggestCsvMapping(table.headers);
  const rows = prepareCsvImport(table, map, [month], 'EUR', false);
  assert.deepEqual(rows.map((r) => r.kind), ['expense', 'income']);
  assert.equal(appendCsvTransactions([month], rows)[0].transactions[1].categoryId, UNCATEGORIZED_CATEGORY_ID);
});

test('invalid rows, missing months, mixed currencies and malformed CSV are rejected before writing', () => {
  for (const row of ['2026-02-30,10,EUR', '2026-12-01,10,EUR', '2026-11-01,10,USD', '2026-11-01,not-a-number,EUR']) {
    const table = parseCsv(`Date,Amount,Currency\n${row}`);
    assert.throws(() => prepareCsvImport(table, suggestCsvMapping(table.headers), [month], 'EUR', true));
  }
  assert.throws(() => parseCsv('Date,Amount\n"unfinished,10'));
  const multi = parseCsv('Date,Amount,Budget\n2026-11-01,-1,Home\n2026-11-02,-2,Trip');
  assert.throws(() => prepareCsvImport(multi, suggestCsvMapping(multi.headers), [month], 'EUR', true));
});

test('an exported transaction can be imported back with the same local date and amount', () => {
  const csv = transactionsCsv([{ id: 'a', name: 'Home', currencyCode: 'EUR', months: [month] }], []);
  const table = parseCsv(csv);
  const rows = prepareCsvImport(table, suggestCsvMapping(table.headers), [month], 'EUR', true);
  assert.equal(rows[0].amount, 5);
  assert.equal(rows[0].kind, 'expense');
  assert.equal(rows[0].category, 'Groceries');
});

test('imported expenses update linked savings goals', () => {
  const linked = { ...month, categories: [{ ...month.categories[0], goalId: 'goal' }] };
  const table = parseCsv('Date,Amount,Category\n2026-11-05,-25,Groceries');
  const rows = prepareCsvImport(table, suggestCsvMapping(table.headers), [linked], 'EUR', true);
  const result = applyCsvImport([linked], [{ id: 'goal', name: 'Save', target: 500, saved: 10, themeId: 'citrus' }], rows);
  assert.equal(result.goals[0].saved, 35);
  assert.equal(result.months[0].transactions.length, 2);
});

test('first-time import creates zero-allocation months and retains CSV category names', () => {
  const table = parseCsv('Date,Amount,Category,Currency\n2026-10-05,-10,Food,EUR\n2026-11-06,-25,Food,EUR');
  const map = suggestCsvMapping(table.headers);
  const virtual = csvStarterMonths(table, map, 'EUR');
  const rows = prepareCsvImport(table, map, virtual, 'EUR', true);
  const created = createCsvStarterBudget(rows, 'EUR');
  assert.deepEqual(created.map((m) => m.id), ['2026-10', '2026-11']);
  assert.equal(created[0].monthlyLimit, '0');
  assert.equal(created[0].categories[0].planned, 0);
  assert.equal(created[0].categories[0].name, 'Food');
  assert.equal(created[0].transactions[0].categoryId, created[0].categories[0].id);
  assert.equal(created[1].transactions[0].amount, 25);
});

test('importing creates only missing months and keeps existing plans and transactions', () => {
  const table = parseCsv('Date,Amount,Category\n2026-10-05,-10,Food\n2026-11-06,-25,Groceries');
  const map = suggestCsvMapping(table.headers);
  const virtual = [...[month], ...csvStarterMonths(table, map, 'EUR').filter((m) => m.id !== month.id)];
  const rows = prepareCsvImport(table, map, virtual, 'EUR', true);
  const ready = addMissingCsvMonths([month], rows, 'EUR');
  assert.equal(ready.find((m) => m.id === '2026-11'), month);
  assert.equal(ready.find((m) => m.id === '2026-10')!.transactions.length, 0);
  const result = applyCsvImport(ready, [], rows);
  assert.equal(result.months.find((m) => m.id === '2026-11')!.monthlyLimit, '1000');
  assert.equal(result.months.find((m) => m.id === '2026-11')!.transactions.length, 2);
  assert.equal(result.months.find((m) => m.id === '2026-10')!.transactions.length, 1);
});

test('semicolon files can use comma decimals and separate debit and credit columns', () => {
  const table = parseCsv('Date;Debit;Credit;Description\n06/11/2026;12,50;;Shop\n07/11/2026;;20,00;Refund');
  const map = suggestCsvMapping(table.headers);
  assert.throws(() => prepareCsvImport(table, map, [month], 'EUR', true, null, 'comma'));
  const rows = prepareCsvImport(table, map, [month], 'EUR', true, 'dmy', 'comma');
  assert.deepEqual(rows.map((row) => [row.date, row.kind, row.amount]), [['2026-11-06', 'expense', 12.5], ['2026-11-07', 'income', 20]]);
  const both = parseCsv('Date;Debit;Credit\n06/11/2026;1,00;2,00');
  assert.throws(() => prepareCsvImport(both, suggestCsvMapping(both.headers), [month], 'EUR', true, 'dmy', 'comma'));
});

test('ambiguous dates require an explicit order and errors identify the original file line', () => {
  const table = parseCsv('Date,Amount,Note\n\n"11/06/2026",-1,"two\nlines"\n2026-11-07,not-a-number,');
  const map = suggestCsvMapping(table.headers);
  assert.throws(() => prepareCsvImport(table, map, [month], 'EUR', true), /Row 3:/);
  assert.throws(() => prepareCsvImport(table, map, [month], 'EUR', true, 'mdy'), /Row 5:/);
  const one = parseCsv('Date,Amount\n11/06/2026,-1');
  const rows = prepareCsvImport(one, suggestCsvMapping(one.headers), [month], 'EUR', true, 'mdy');
  assert.equal(rows[0].date, '2026-11-06');
});

test('date order is inferred only when the data is unambiguous', () => {
  const mdy = parseCsv('Date,Amount\n05/14/2026,-1\n05/02/2026,-2');
  const dmy = parseCsv('Date,Amount\n14/05/2026,-1');
  const ambiguous = parseCsv('Date,Amount\n05/06/2026,-1');
  const conflicting = parseCsv('Date,Amount\n05/14/2026,-1\n14/05/2026,-2');
  assert.equal(inferCsvDateOrder(mdy, suggestCsvMapping(mdy.headers)), 'mdy');
  assert.equal(inferCsvDateOrder(dmy, suggestCsvMapping(dmy.headers)), 'dmy');
  assert.equal(inferCsvDateOrder(ambiguous, suggestCsvMapping(ambiguous.headers)), null);
  assert.equal(inferCsvDateOrder(conflicting, suggestCsvMapping(conflicting.headers)), null);
});

test('worksheet month inference requires a dominant matching month and preserves ambiguous titles', () => {
  const base = { headers: ['Date'], worksheet: { monthId: '2024-11', incomeGoal: 0, reportedIncome: 0, categories: [] } };
  const table = { ...base, rows: [['11/05/2026'], ['11/14/2026'], ['10/29/2026']] };
  assert.equal(inferWorksheetMonth(table, 'mdy'), '2026-11');
  assert.equal(inferWorksheetMonth({ ...table, rows: [['11/05/2026'], ['10/29/2026']] }, 'mdy'), null);
  assert.equal(inferWorksheetMonth(table, null), null);
  assert.equal(inferWorksheetMonth({ ...table, worksheet: { ...base.worksheet, monthId: '2024-12' } }, 'mdy'), null);
});

test('import navigation retains the imported budget and month until consumed', () => {
  useImportNavigation.getState().showImport({ budgetId: 'imported', monthId: '2026-05' });
  assert.deepEqual(useImportNavigation.getState().destination, { budgetId: 'imported', monthId: '2026-05' });
  useImportNavigation.getState().clear();
  assert.equal(useImportNavigation.getState().destination, null);
});

test('worksheet line items become subcategories, with budgets only where the category is fully spent', () => {
  const text = [
    'Dec2026', '11/30/2026 12/30/2026',
    'Date,,,Goal,Actual Income,Remaining', 'Net Disposable Income,,,0.00,0.00,0.00',
    'Date,,,Budget Spent,Actual Budget,Remaining',
    ',Planned,,270.00,270.00,0.00',
    '12/01/2026,Planned,Christmas,120.00,120.00,0.00,,,,',
    '12/01/2026,Planned,Anniversary ,150.00,150.00,0.00,,,,',
    ',Lifestyle,,15.30,275.00,259.70',
    '12/01/2026,Groceries,Small unexpected,12.15,12.15,0.00,,,,',
    '11/24/2026,fruits,small unexpected ,3.15,3.15,0.00,,,,',
    'Total Expenditure,,,285.30,545.00,259.70',
  ].join('\n');
  const table = parseCsv(text);
  const map = suggestCsvMapping(table.headers);
  const rows = prepareCsvImport(table, map, csvStarterMonths(table, map, 'EUR', 'mdy'), 'EUR', true, 'mdy');
  const month = createWorksheetBudget(rows, 'EUR', table.worksheet!)[0];
  const [planned, lifestyle] = month.categories;
  assert.deepEqual(planned.subcategories, ['Christmas', 'Anniversary']);
  assert.deepEqual(planned.subcategoryBudgets, { Christmas: 120, Anniversary: 150 });
  assert.deepEqual(lifestyle.subcategories, ['Small unexpected'], 'names are matched without case or spaces');
  assert.equal(lifestyle.subcategoryBudgets, undefined, 'a category still being spent: its lines are spending, not a plan');
  assert.deepEqual(month.transactions.map((tx) => [tx.note, tx.subcategory]), [
    ['', 'Christmas'], ['', 'Anniversary'], ['Groceries', 'Small unexpected'], ['fruits', 'Small unexpected'],
  ]);
});

test('Numbers worksheet imports plans without counting subtotals or income summaries as transactions', () => {
  const text = ['May 2026', 'Budget', 'Date,,,Goal,Actual Income,Remaining', 'Net Disposable Income,,,3000,2800,200', 'Date,,,Budget Spent,Actual Budget,Remaining', ',Food,,30,200,170', '5/12/2026,Store,Groceries,10,10,0,,,,', '4/30/2026,Cafe,,20,20,0,,,,', ',Travel,,0,50,50', 'Total Expenditure,,,30,250,220', ',Saving,,50,100,50'].join('\n');
  const table = parseCsv(text);
  assert.equal(table.worksheet?.monthId, '2026-05');
  assert.equal(table.worksheet?.categories.length, 2);
  assert.equal(table.rows.length, 2);
  const map = suggestCsvMapping(table.headers);
  const virtual = csvStarterMonths(table, map, 'EUR', 'mdy');
  assert.throws(() => prepareCsvImport(table, map, virtual, 'EUR', true));
  const rows = prepareCsvImport(table, map, virtual, 'EUR', true, 'mdy');
  assert.equal(rows[1].date, '2026-04-30');
  assert.equal(rows[1].monthId, '2026-05');
  const result = createWorksheetBudget(rows, 'EUR', table.worksheet!)[0];
  assert.equal(result.monthlyLimit, '3000');
  assert.deepEqual(result.categories.map((c) => [c.name, c.planned]), [['Food', 200], ['Travel', 50]]);
  assert.equal(result.transactions.length, 2);
  assert.equal(result.transactions.reduce((sum, tx) => sum + tx.amount, 0), 30);
  const target = csvStarterMonths(table, map, 'EUR', 'mdy', '2026-11');
  const movedRows = prepareCsvImport(table, map, target, 'EUR', true, 'mdy', 'dot', '2026-11');
  const november = createWorksheetBudget(movedRows, 'EUR', table.worksheet!, '2026-11')[0];
  assert.equal(november.id, '2026-11');
  assert.equal(november.transactions.length, 2);
  assert.equal(movedRows[1].date, '2026-04-30', 'transaction dates are not rewritten');
  const planOnly = createWorksheetBudget([], 'EUR', table.worksheet!, '2026-11')[0];
  assert.equal(planOnly.id, '2026-11');
  assert.equal(planOnly.monthlyLimit, '3000');
  assert.deepEqual(planOnly.categories.map((c) => c.planned), [200, 50]);
  assert.deepEqual(planOnly.transactions, [], 'a fresh plan must not include past spending');
  assert.throws(() => prepareCsvImport(table, map, [], 'EUR', true, 'mdy', 'dot', '2026-13'));
  assert.throws(() => parseCsv(text.replace(',Food,,30,200,170', ',Food,,40,200,160')));
});

test('a yearly file with worksheets one after another imports as its months', () => {
  const month = (title: string, period: string, day: string) => [title, period, 'Incomes', 'Date,,,Goal,Actual Income,Remaining', 'Net Disposable Income,,,2000,2000,0', 'Expenditures', 'Date,,,Budget Spent,Actual Budget,Remaining', ',Food,,40,200,160', `${day},Store,Groceries,30,30,0`, `${day},Cafe,Select a value,10,10,0`, 'Total Expenditure,,,40,200,160', ',Saving,,-30,-200,-170'];
  const text = [...month('January', '12/31/2024 01/30/2025', '01/05/2025'), '', ...month('February', '01/31/2025 02/27/2025', '02/03/2025')].join('\n');
  const { rows, rowNumbers } = parseCsvRows(text);
  const parts = splitWorksheets(rows, rowNumbers);
  assert.deepEqual(parts.map((p) => p.title), ['January', 'February']);
  const files = parts.map((p) => ({ name: p.title, table: tableFromRows(p.rows, p.rowNumbers) }));
  const plans = planWorksheetMonths(files, [], 'EUR');
  assert.deepEqual(plans.map((p) => [p.monthId, p.rows.length, p.skipped ?? '']), [['2025-01', 2, ''], ['2025-02', 2, '']]);
  assert.deepEqual(plans[0].worksheet!.categories[0].subcategories, ['Groceries'], 'an empty pop-up choice is not a subcategory');
  assert.equal(splitWorksheets(parseCsvRows(month('March', '02/28/2025 03/30/2025', '03/02/2025').join('\n')).rows).length, 1);
});

test('a worksheet\'s dated income lines become income, and its plan stays the expected income', () => {
  // iSaveMoney layout: column D is what came in, E what was expected; Remaining = E − D.
  const text = ['Feb 2025', '01/31/2025 02/27/2025', 'Incomes', 'Date,,,Goal,Actual Income,Remaining', 'Total,,,0.00,5500.00,5500.00', 'Partner share,,,781.00,781.00,0.00', '02/03/2025,Partner gave,,781.00,781.00,0.00', 'Salary,,,637.00,637.00,0.00', '02/03/2025,Salary,,637.00,637.00,0.00', 'Net Disposable Income,,,1418.00,6918.00,5500.00', 'Expenditures', 'Date,,,Budget Spent,Actual Budget,Remaining', ',Food,,30,200,170', '02/12/2025,Store,Groceries,30,30,0', 'Total Expenditure,,,30,200,170'].join('\n');
  const plans = planWorksheetMonths([{ name: 'Feb2025.csv', table: parseCsv(text) }], [], 'EUR');
  const month = createWorksheetBudget(plans[0].rows, 'EUR', plans[0].worksheet!)[0];
  assert.equal(month.monthlyLimit, '6918', 'the plan is the expected income, not what came in');
  const income = month.transactions.filter((x) => x.kind === 'income');
  assert.deepEqual(income.map((x) => [x.note, x.amount]), [['Partner gave', 781], ['Salary', 637]]);
  assert.equal(month.transactions.filter((x) => x.kind === 'expense').length, 1);
  assert.deepEqual(month.transactions.find((x) => x.note === 'Store')!.raw, { source_id: 'Feb2025.csv', source_location: 'row 14' }, 'each line remembers where it came from');
});

test('a worksheet finds its budget month from its name and where most payments fall', async () => {
  const { worksheetBudgetMonth } = await import('../src/logic/csvImport');
  const { setMonthStartDay } = await import('../src/logic/period');
  const sheet = (monthId: string, dates: string[]) => ({ headers: ['Date'], rows: dates.map((d) => [d]), worksheet: { monthId, incomeGoal: 0, reportedIncome: 0, categories: [] } });
  const payday = ['2026-11-23', '2026-11-24', '2026-11-28', '2026-12-02', '2026-12-10'];
  assert.equal(worksheetBudgetMonth(sheet('2026-12', payday), null)?.monthId, '2026-12');
  setMonthStartDay(23);
  try {
    assert.deepEqual(worksheetBudgetMonth(sheet('2026-12', payday), null), { monthId: '2026-12', named: '2026-12', fromDates: '2026-12', agree: true });
  } finally {
    setMonthStartDay(1);
  }
  const misnamed = worksheetBudgetMonth(sheet('2025-12', payday.slice(0, 3)), null);
  assert.deepEqual([misnamed?.monthId, misnamed?.agree], ['2026-11', false], 'the dates win over a wrong name');
  assert.equal(worksheetBudgetMonth(sheet('2026-07', []), null)?.monthId, '2026-07', 'no dates: the name');
});

test('lines adding up exactly to a category’s plan become its budgets', async () => {
  const { linesMakingPlan } = await import('../src/logic/csvImport');
  assert.deepEqual(linesMakingPlan([['Spare change perfume', 11.53], ['Spare change Investments', 12.85], ['VWCE Investment', 150], ['Emergency Fund', 42.93]], 192.93), [['VWCE Investment', 150], ['Emergency Fund', 42.93]]);
  assert.equal(linesMakingPlan([['Rent', 742.13], ['Gym', 29.99]], 936.41), null, 'nothing adds up');
  assert.equal(linesMakingPlan([['A', 10], ['B', 10]], 10), null, 'two ways to make it: no guess');
});
