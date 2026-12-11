import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';

import { applyWorksheetMonths, isTripSheet, parseCsv, planWorksheetMonths, prepareCsvImport, suggestCsvMapping, tableFromRows } from '../src/logic/csvImport';
import { pdfWorksheetRows, type PdfWord } from '../src/logic/pdfImport';
import { xlsxRows } from '../src/logic/xlsxImport';
import { createEmptyMonth } from '../budgetModel';

const worksheet = (title: string, period: string, expenses: string[], income = ['Net Disposable Income,,,0.00,0.00,0.00']) =>
  [title, period, 'Incomes,,,,,', 'Date,,,Goal,Actual Income,Remaining', ...income, 'Expenditures,,,,,', 'Date,,,Budget Spent,Actual Budget,Remaining', ...expenses, 'Total Expenditure,,,0,0,0', ',Saving,,-1,-1,0'].join('\n');

test('worksheet titles without a year, with day ranges or extra words still give the budget month', () => {
  const expenses = [',Food,,10.00,50.00,40.00', '09/03/2025,Shop,,10.00,10.00,0.00'];
  const month = (title: string, period = '08/31/2025 09/29/2025') => parseCsv(worksheet(title, period, expenses)).worksheet?.monthId;
  assert.equal(month('September'), '2025-09');
  assert.equal(month('Sep2025'), '2025-09');
  assert.equal(month('"Sep 01-30, 2024"'), '2024-09');
  assert.equal(month('October budget 2023'), '2023-10');
  assert.equal(month('November trips and others', '10/31/2025 12/11/2025'), '2025-11');
  assert.equal(month('Côte d’Ivoire Trip', '05/14/2026 05/22/2026'), '2026-05', 'no month in the title: the period end decides');
});

test('worksheets import refunds, skip placeholders, repair broken formulas and read Excel dates', () => {
  const table = parseCsv(worksheet('Aug 2024', '07/31/2024 08/30/2024', [
    ',Recurring,,40.00,60.00,20.00',
    '08/08/2024,Gym,,50.00,50.00,0.00,shared',
    '08/09/2024,Gym refund,,-10.00,-10.00,0.00',
    '08/10/2024,Placeholder,,0.00,0.00,0.00',
    ',Wifi,,39.99,40.00,0.01',
    '45512,Proximus,,39.99+D9D14:D90,39.99,0.00',
    ',Trips,,5.00,-300.52,-305.52',
    '08/20/2024,Coffee,,5.00,5.00,0.00',
  ]));
  const ws = table.worksheet!;
  assert.deepEqual(ws.categories.map((c) => [c.name, c.planned]), [['Recurring', 60], ['Wifi', 40], ['Trips', 0]], 'a negative budget becomes 0');
  assert.equal(ws.incomeGoal, 100, 'without an income goal the categories add up to the budget');
  assert.deepEqual(table.rows.map((r) => [r[0], r[1], r[2]]), [
    ['08/08/2024', '50', 'Expense'], ['08/09/2024', '-10', 'Expense'], ['2024-08-08', '39.99', 'Expense'], ['08/20/2024', '5', 'Expense'],
  ]);
  const rows = prepareCsvImport(table, suggestCsvMapping(table.headers), [createEmptyMonth('2024-08', '0', 'EUR')], 'EUR', true, 'mdy');
  assert.deepEqual(rows.map((r) => [r.kind, r.amount, r.category]), [['expense', 50, 'Recurring'], ['expense', -10, 'Recurring'], ['expense', 39.99, 'Wifi'], ['expense', 5, 'Trips']], 'a refund is a minus payment in its category');
});

test('a worksheet with a plan but no spending yet can be imported', () => {
  const table = parseCsv(worksheet('Dec2026', '11/30/2026 12/30/2026', [',Household,,0.00,500.00,500.00', ',Health,,0.00,142.50,142.50']));
  assert.equal(table.rows.length, 0);
  assert.equal(table.worksheet?.incomeGoal, 642.5);
});

test('worksheets whose subtotals disagree with their lines still need manual review', () => {
  assert.throws(() => parseCsv(worksheet('May 2026', '04/30/2026 05/30/2026', [',Food,,30.00,50.00,20.00', '05/03/2026,Shop,,10.00,10.00,0.00'])), /manual review/);
});

test('bank exports with a time after the date import by day', () => {
  const table = parseCsv('Type,Started Date,Description,Amount\nCARD_PAYMENT,2026-07-17 10:11:12,Amazon,-6.42');
  assert.equal(suggestCsvMapping(table.headers).type, 0);
  const rows = prepareCsvImport(table, suggestCsvMapping(table.headers, table.rows), [createEmptyMonth('2026-07', '0', 'EUR')], 'EUR', true);
  assert.equal(rows[0].date, '2026-07-17');
  assert.equal(rows[0].kind, 'expense');
});

// Words laid out like a budget PDF export: date at x=40, name 120, detail 224, numbers 325/384/444.
type Put = (page: number, y: number, x: number, text: string) => void;
function pdf(extra?: (put: Put, amounts: (page: number, y: number, a: string, b: string, c: string) => void) => void): PdfWord[] {
  const words: PdfWord[] = [];
  const put = (page: number, y: number, x: number, text: string) =>
    text.split(' ').forEach((word, i) => words.push([page, x + i * 30, y, x + i * 30 + 25, word]));
  put(0, 15, 35, 'Generated from iSaveMoney App');
  put(0, 50, 40, 'September');
  put(0, 68, 40, '08/31/2025');
  put(0, 68, 130, '09/29/2025');
  put(0, 110, 40, 'Incomes');
  put(0, 127, 40, 'Date');
  [[192, 'Goal'], [228, 'Actual'], [259, 'Income'], [309, 'Remaining']].forEach(([x, w]) => put(0, 127, x as number, w as string));
  put(0, 144, 40, 'Net Disposable Income');
  [[192, '0.00'], [228, '0.00'], [309, '0.00']].forEach(([x, w]) => put(0, 144, x as number, w as string));
  put(0, 186, 40, 'Expenditures');
  [[40, 'Date'], [325, 'Budget'], [384, 'Actual'], [444, 'Remaining']].forEach(([x, w]) => put(0, 202, x as number, w as string));
  [[325, 'Spent'], [384, 'Budget']].forEach(([x, w]) => put(0, 214, x as number, w as string));
  const amounts = (page: number, y: number, a: string, b: string, c: string) => { put(page, y, 325, a); put(page, y, 384, b); put(page, y, 444, c); };
  put(0, 230, 120, 'Shared'); amounts(0, 230, '210.00', '500.00', '290.00'); put(0, 242, 120, 'household and living');
  put(0, 260, 40, '09/01/2025'); put(0, 260, 120, 'Shared'); put(0, 260, 224, 'Groceries'); amounts(0, 260, '60.00', '60.00', '0.00');
  put(0, 272, 120, 'household');
  put(0, 290, 40, '09/03/2025'); put(0, 290, 120, 'Phone and'); amounts(0, 290, '150.00', '150.00', '0.00');
  put(0, 290, 525, 'total'); put(0, 302, 525, '31.80');
  extra?.(put, amounts);
  put(0, 421, 222, 'iSaveMoneyGo');
  put(0, 820, 35, 'From 01/02/2026');
  put(1, 15, 35, 'Generated from iSaveMoney App');
  put(1, 40, 120, 'internet');
  put(1, 60, 40, '09/04/2025'); put(1, 60, 120, 'Decathlon'); amounts(1, 60, '0.00', '0.00', '0.00');
  put(1, 80, 40, 'Total'); amounts(1, 80, '210.00', '500.00', '290.00'); put(1, 92, 40, 'Expenditure');
  put(1, 110, 56, 'Saving -210.00 -500.00 -290.00');
  return words;
}

test('budget PDFs are rebuilt into worksheet rows from word positions', () => {
  const rows = pdfWorksheetRows(pdf())!;
  assert.ok(rows);
  const table = tableFromRows(rows);
  assert.equal(table.worksheet?.monthId, '2025-09');
  assert.deepEqual(table.worksheet?.categories.map((c) => [c.name, c.planned]), [['Shared household and living', 500]]);
  assert.deepEqual(table.rows, [
    ['09/01/2025', '60', 'Expense', 'Shared household and living', 'Shared household', 'Groceries'],
    ['09/03/2025', '150', 'Expense', 'Shared household and living', 'Phone and internet', ''],
  ]);
});

test("a wide gap inside a category's name isn't taken for the detail column", () => {
  const rows = pdfWorksheetRows(pdf((put, amounts) => {
    // "Spent by" … "- to repay": the category's name has a wide gap of its own.
    put(1, 46, 120, 'Spent by'); put(1, 46, 190, '- to repay'); amounts(1, 46, '6.00', '0.00', '-6.00');
    put(1, 53, 40, '09/05/2025'); put(1, 53, 120, 'Decathlon Slippers for rain'); amounts(1, 53, '6.00', '6.00', '0.00');
  }))!;
  const decathlon = rows.find((r) => r[0] === '09/05/2025')!;
  assert.deepEqual(decathlon.slice(1, 3), ['Decathlon Slippers for rain', ''], 'the whole name, no made-up detail');
  assert.deepEqual(rows.find((r) => r[0] === '09/01/2025')!.slice(1, 3), ['Shared household', 'Groceries'], 'a real detail column is still found');
});

test('PDFs without budget tables are not mistaken for worksheets', () => {
  assert.equal(pdfWorksheetRows([[0, 40, 20, 100, 'Statement'], [0, 40, 40, 100, 'Balance']]), null);
});

test('xlsx sheets are read with shared strings, inline strings, numbers and gaps', () => {
  const sheet = `<worksheet><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c></row>
    <row r="2"><c r="A2" t="inlineStr"><is><t>Fish &amp; chips</t></is></c><c r="C2"><v>21.599999999999998</v></c><c r="D2" t="s"><v>1</v></c></row>
  </sheetData></worksheet>`;
  const bytes = zipSync({
    'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="Sep" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
    'xl/sharedStrings.xml': strToU8('<sst><si><t>Sep 01-30, 2024</t></si><si><r><t>rich </t></r><r><t>text</t></r></si></sst>'),
  });
  assert.deepEqual(xlsxRows(bytes), [['Sep 01-30, 2024'], ['Fish & chips', '', '21.6', 'rich text']]);
  assert.throws(() => xlsxRows(strToU8('not a zip')), /Excel/);
});

test('several worksheets become months of one budget, skipping clashes and files that are not worksheets', () => {
  const sheet = (title: string, period: string, day: string) => parseCsv(worksheet(title, period, [',Food,,10.00,50.00,40.00', `${day},Shop,,10.00,10.00,0.00`]));
  const existing = createEmptyMonth('2025-07', '0', 'EUR');
  existing.categories = [{ id: 'c1', name: 'Rent', planned: 900, subcategories: [], bucket: 'needs', themeId: 'citrus', recurring: false }];
  const months = [existing, createEmptyMonth('2025-08', '0', 'EUR')];
  const plans = planWorksheetMonths([
    { name: 'Sep2025.pdf', table: sheet('Sep2025', '08/31/2025 09/29/2025', '09/03/2025') },
    { name: 'Aug2025.csv', table: sheet('Aug2025', '07/31/2025 08/30/2025', '08/03/2025') },
    { name: 'Sep copy.csv', table: sheet('September 2025', '08/31/2025 09/29/2025', '09/04/2025') },
    { name: 'Jul2025.csv', table: sheet('Jul2025', '06/30/2025 07/30/2025', '07/03/2025') },
    { name: 'bank.csv', table: parseCsv('Date,Amount\n2025-09-01,-5') },
    { name: 'broken.pdf', error: 'This PDF couldn\'t be opened.' },
  ], months, 'EUR');
  assert.deepEqual(plans.map((plan) => [plan.name, plan.monthId, !!plan.skipped]), [
    ['Jul2025.csv', '2025-07', true], ['Aug2025.csv', '2025-08', false], ['Sep copy.csv', '2025-09', true], ['Sep2025.pdf', '2025-09', false], ['bank.csv', undefined, true], ['broken.pdf', undefined, true],
  ]);
  assert.equal(plans[2].duplicate, true, 'on a tie the first file picked wins; the other can be chosen instead');
  const picked = planWorksheetMonths([{ name: 'Sep2025.pdf', table: sheet('Sep2025', '08/31/2025 09/29/2025', '09/03/2025') }, { name: 'Sep copy.csv', table: sheet('September 2025', '08/31/2025 09/29/2025', '09/04/2025') }], [], 'EUR', { '2025-09': 'Sep copy.csv' });
  assert.deepEqual(picked.map((plan) => [plan.name, !!plan.skipped]), [['Sep copy.csv', false], ['Sep2025.pdf', true]]);
  const fuller = planWorksheetMonths([{ name: 'a.pdf', table: sheet('Sep2025', '08/31/2025 09/29/2025', '09/03/2025') }, { name: 'b.pdf', table: parseCsv(worksheet('Sep2025', '08/31/2025 09/29/2025', [',Food,,0.00,50.00,50.00'])) }], [], 'EUR');
  assert.deepEqual(fuller.map((plan) => [plan.name, !!plan.skipped]), [['a.pdf', false], ['b.pdf', true]], 'the export with the most transactions wins');
  const next = applyWorksheetMonths(months, plans, 'EUR');
  assert.deepEqual(next.map((month) => [month.id, month.categories.map((c) => c.name), month.transactions.length]), [
    ['2025-07', ['Rent'], 0], ['2025-08', ['Food'], 1], ['2025-09', ['Food'], 1],
  ]);
  assert.equal(next[1].transactions[0].categoryId, next[1].categories[0].id);
});

test('known bank exports are converted: signs, fees, decimals, dates and skipped rows', () => {
  const months = ['2026-07', '2026-08'].map((id) => createEmptyMonth(id, '0', 'EUR'));
  const run = (csv: string) => {
    const table = parseCsv(csv);
    return { bank: table.bank, rows: prepareCsvImport(table, suggestCsvMapping(table.headers, table.rows), months, 'EUR', true).map((r) => [r.date, r.kind, r.amount, r.note]) };
  };
  assert.deepEqual(run([
    'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance',
    'CARD_PAYMENT,Current,2026-07-17 10:11:12,2026-07-18 09:00:00,Amazon,-6.42,0.50,EUR,COMPLETED,100',
    'CARD_PAYMENT,Current,2026-07-19 10:11:12,,Shop,-3.00,0.00,EUR,PENDING,97',
    'CARD_PAYMENT,Current,2026-07-19 10:11:12,2026-07-20 10:00:00,Refunded,-9.00,0.00,EUR,REVERTED,97',
    'EXCHANGE,Current,2026-07-20 10:00:00,2026-07-20 10:00:00,Exchanged to USD,-50.00,0.00,EUR,COMPLETED,47',
    'TOPUP,Current,2026-08-01 08:00:00,2026-08-01 08:00:00,Salary,2500.00,0.00,EUR,COMPLETED,2547',
  ].join('\n')), { bank: 'Revolut', rows: [['2026-07-18', 'expense', 6.92, 'Amazon'], ['2026-08-01', 'income', 2500, 'Salary']] });
  assert.deepEqual(run('"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)"\n2026-07-02,2026-07-02,Lidl,,Presentment,"Groceries",Main,-23.5'), { bank: 'N26', rows: [['2026-07-02', 'expense', 23.5, 'Lidl · Groceries']] });
  assert.deepEqual(run('"TransferWise ID",Date,Amount,Currency,Description,"Payment Reference","Running Balance",Merchant\nCARD-1,03-08-2026,-12.00,EUR,"Card transaction",,88,Delhaize'), { bank: 'Wise', rows: [['2026-08-03', 'expense', 12, 'Delhaize']] });
  assert.deepEqual(run('Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency\ntx_1,04/07/2026,10:00:00,Card payment,Pret,,eating_out,-4.25,EUR'), { bank: 'Monzo', rows: [['2026-07-04', 'expense', 4.25, 'Pret']] });
  assert.deepEqual(run('"Datum";"Naam / Omschrijving";"Rekening";"Tegenrekening";"Code";"Af Bij";"Bedrag (EUR)";"Mutatiesoort";"Mededelingen"\n"20260705";"Albert Heijn";"NL01";"";"BA";"Af";"1.234,56";"Betaalautomaat";"Pas 123"\n"20260725";"Werkgever";"NL01";"NL02";"OV";"Bij";"3000,00";"Overschrijving";"Salaris"'), { bank: 'ING', rows: [['2026-07-05', 'expense', 1234.56, 'Albert Heijn · Pas 123'], ['2026-07-25', 'income', 3000, 'Werkgever · Salaris']] });
});

test('several picked files are each imported: yearly files one by one, then the sheets together', async () => {
  const { importSteps } = await import('../src/logic/csvImport');
  const year = (name: string) => ({ name, year: { rows: [], rowNumbers: [] } });
  const table = (name: string) => ({ name, table: { headers: [], rows: [] } as never });
  const steps = importSteps([table('Dec_2026.csv'), year('2025.csv'), year('2026.csv'), table('Nov_2026.csv')]);
  assert.deepEqual(steps.map((s) => s.kind), ['year', 'year', 'batch']);
  assert.equal(steps[2].label, 'Dec_2026.csv, Nov_2026.csv');
  assert.deepEqual(importSteps([year('2026.csv'), table('Dec_2026.csv')]).map((s) => s.kind), ['year', 'table']);
});

test('in a bills category, each paid bill gets what was paid as its budget', () => {
  const table = parseCsv(worksheet('Dec 2026', '11/30/2026 12/30/2026', [
    ',Fixed and Recurring,,798.13,801.63,3.50',
    '12/01/2026,Stib,Transport,56.00,56.00,0.00',
    '12/03/2026,Rent,Home/Rent,742.13,742.13,0.00',
    ',Food,,30.00,100.00,70.00',
    '12/04/2026,Shop,Lidl,30.00,30.00,0.00',
  ]));
  const [fixed, food] = table.worksheet!.categories;
  assert.deepEqual(fixed.subcategoryBudgets, { Transport: 56, 'Home/Rent': 742.13 }, 'the €3.50 not yet paid stays on the category');
  assert.equal(food.subcategoryBudgets, undefined, 'spending lines get no budget');
});

test('a trip sheet is recognised, with its title and dates', () => {
  const trip = parseCsv(worksheet('Côte d’Ivoire Trip', '05/14/2026 05/22/2026', [',Food,,13.15,0.00,-13.15', '05/15/2026,Pasta,,6.50,6.50,0.00', '05/15/2026,Noodles,,6.65,6.65,0.00'])).worksheet!;
  assert.deepEqual([trip.title, trip.period], ['Côte d’Ivoire Trip', { start: '2026-05-14', end: '2026-05-22' }]);
  assert.ok(isTripSheet(trip));
  assert.ok(isTripSheet({ title: 'UK trip', period: { start: '2026-06-30', end: '2026-07-30' } }), 'named a trip, even a month long');
  assert.ok(!isTripSheet({ title: 'Dec2026', period: { start: '2026-11-30', end: '2026-12-30' } }), 'a month is not a trip');
});
