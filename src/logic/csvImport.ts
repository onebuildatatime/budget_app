import { createEmptyMonth, createId, isValidMonthId, INCOME_CATEGORY_ID, UNCATEGORIZED_CATEGORY_ID, type Category, type Goal, type ImportRaw, type MonthRecord, type Transaction } from '../../budgetModel';
import { applyGoalContribution } from './goals';
import { applyBankPreset } from './bankPresets';
import { t } from '../i18n';
import { learnCategories, suggestCategory } from './smart';
import { budgetMonthFor } from './period';
import { isBillsCategory, rememberBillBudgets } from './bills';

export type CsvField = 'date' | 'amount' | 'debit' | 'credit' | 'type' | 'category' | 'subcategory' | 'note' | 'currency';
export type CsvMapping = Record<CsvField, number | null>;
export type CsvDateOrder = 'mdy' | 'dmy' | null;
export type CsvDecimal = 'dot' | 'comma';
/** `subcategories` are the worksheet's line items, with each line's budget. */
export type CsvWorksheet = {
  monthId: string;
  incomeGoal: number;
  categories: { name: string; planned: number; reportedSpent: number; subcategories: string[]; subcategoryBudgets?: Record<string, number> }[];
  reportedIncome: number;
  /** The sheet's own title ("Côte d’Ivoire Trip") and the dates it covers, YYYY-MM-DD. */
  title?: string;
  period?: { start: string; end: string };
};
/** `bank`: the bank whose export was recognised and converted to standard columns. */
export type CsvTable = { headers: string[]; rows: string[][]; rowNumbers?: number[]; worksheet?: CsvWorksheet; bank?: string };
export type CsvImportRow = { date: string; amount: number; kind: 'income' | 'expense'; category: string; subcategory?: string; note: string; monthId: string; sourceRow?: number; raw?: ImportRaw };

/** Category names that mean money put aside, so imported plans count them as savings. */
const SAVINGS_NAME = /sav|invest|emergency|pension|retire|spar|ahorro|épargne|epargne|poupan/i;
const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SLASH_DATE = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/;

/** A sheet's period line, "05/14/2026 05/22/2026" (month first), as YYYY-MM-DD dates. */
function sheetPeriod(line: string): { start: string; end: string } | null {
  const [a, b] = line.split(/\s+/).map((x) => x.match(SLASH_DATE));
  if (!a || !b) return null;
  const iso = (m: RegExpMatchArray) => `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return iso(a) <= iso(b) ? { start: iso(a), end: iso(b) } : null;
}

/**
 * Whether a sheet is a trip's budget rather than a month's: its title says so ("UK trip", "Côte d’Ivoire Trip"),
 * or it covers three weeks or less.
 */
export function isTripSheet(ws: Pick<CsvWorksheet, 'title' | 'period'>): boolean {
  if (ws.title && /\b(trip|travel|holiday|vacation|getaway|voyage|viaje|reise|viagem|urlaub)\b/i.test(ws.title)) return true;
  if (!ws.period) return false;
  const days = (Date.parse(ws.period.end) - Date.parse(ws.period.start)) / 86400000 + 1;
  return days <= 21;
}

/** Excel stores dates as days since 1899-12-30 when a cell is formatted as a date. */
const excelSerialDate = (value: string) => {
  if (!/^\d{5}$/.test(value) || Number(value) < 20000 || Number(value) > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Number(value) * 86400000).toISOString().slice(0, 10);
};

/**
 * Recognises a budget worksheet export (title, Incomes table, Expenditures table with category subtotals),
 * rather than treating its totals as transactions. The same layout arrives from CSV, Excel and PDF exports.
 */
function parseNumbersWorksheet(rows: string[][], sourceLines: number[]): CsvTable | null {
  const cell = (r: string[] | undefined, i: number) => (r?.[i] ?? '').trim();
  const expenseHeader = rows.findIndex((r) => cell(r, 0).toLowerCase() === 'date' && cell(r, 3).toLowerCase() === 'budget spent' && cell(r, 4).toLowerCase() === 'actual budget' && cell(r, 5).toLowerCase() === 'remaining');
  const incomeHeader = rows.findIndex((r) => cell(r, 0).toLowerCase() === 'date' && cell(r, 3).toLowerCase() === 'goal' && cell(r, 4).toLowerCase() === 'actual income');
  if (expenseHeader < 0 || incomeHeader < 0) return null;

  // Titles look like "May 2026", "Dec2026", "Sep 01-30, 2024", "October budget 2023", "September" or
  // "Côte d'Ivoire Trip". The line below gives the period ("08/31/2025 09/29/2025"); it ends in the
  // budget's month, which fills in whatever the title leaves out.
  const title = cell(rows[0], 0).toLowerCase();
  const periodEnd = cell(rows[1], 0).split(/\s+/).at(-1)?.match(SLASH_DATE);
  const titleMonth = MONTH_NAMES.findIndex((m) => title.startsWith(m.slice(0, 3)) && m.startsWith(title.match(/^[a-z]+/)?.[0] ?? ''));
  const monthIndex = titleMonth >= 0 ? titleMonth : periodEnd ? Number(periodEnd[1]) - 1 : -1;
  const year = title.match(/\b(\d{4})\b|(\d{4})$/)?.slice(1).find(Boolean) ?? periodEnd?.[3];
  if (monthIndex < 0 || monthIndex > 11 || !year) return null;

  const invalid = () => new Error(t('This budget worksheet contains values that need manual review.'));
  const number = (value: string | undefined) => {
    const raw = (value ?? '').trim().replace(/,/g, '');
    if (!raw) return 0;
    if (!/^-?\d+(?:\.\d+)?$/.test(raw)) throw invalid();
    return Math.round(Number(raw) * 100) / 100;
  };
  // Individual income lines (bonus, rollover…) may come before the summary row.
  const incomeRows = rows.slice(incomeHeader + 1, expenseHeader);
  const income = incomeRows.find((r) => /^net disposable income\b/i.test(cell(r, 0))) ?? incomeRows[0];
  if (!income || incomeHeader >= expenseHeader) throw invalid();
  const categories: CsvWorksheet['categories'] = [];
  const transactions: string[][] = [];
  const rowNumbers: number[] = [];
  // The headings say "Goal, Actual Income", but some exports (iSaveMoney) put what came in first and what was
  // expected second, like the spending table. Remaining tells them apart: E − D means D is what came in.
  const [d, e, f] = [number(income[3]), number(income[4]), cell(income, 5) ? number(income[5]) : null];
  const receivedFirst = f === null || Math.abs(f - (d - e)) > 0.005 || Math.abs(f - (e - d)) <= 0.005;
  const receivedColumn = receivedFirst ? 3 : 4;
  // Dated lines in the income table are money that came in; group rows above them
  // ("Salary", "Total") only add up. They're imported as income, so the month's plan isn't mistaken for income.
  let incomeGroup = '';
  for (let rowIndex = incomeHeader + 1; rowIndex < expenseHeader; rowIndex++) {
    const r = rows[rowIndex];
    const first = cell(r, 0);
    const date = excelSerialDate(first) ?? first;
    if (!(SLASH_DATE.test(date) || /^\d{4}-\d{2}-\d{2}$/.test(date))) {
      if (first && !/^(total|net disposable income|incomes?|expenditures?)\b/i.test(first)) incomeGroup = first;
      continue;
    }
    const received = number(r[receivedColumn]);
    if (received <= 0) continue;
    transactions.push([date, String(received), 'Income', '', cell(r, 1) || cell(r, 2) || incomeGroup, '']);
    rowNumbers.push(sourceLines[rowIndex]);
  }
  let current: (typeof categories)[number] | undefined;
  // Each line's budget, per category and subcategory, to tell a line-by-line plan from a plain total.
  const lineBudgets = new Map<(typeof categories)[number], Map<string, number>>();
  let totalFound = false;
  for (let rowIndex = expenseHeader + 1; rowIndex < rows.length; rowIndex++) {
    const r = rows[rowIndex];
    const first = cell(r, 0), name = cell(r, 1);
    if (/^total\s+expenditure\b/i.test(first)) { totalFound = true; break; }
    const date = excelSerialDate(first) ?? first;
    if (!first && name) {
      // A category's budget can be negative after overspending; a plan can't.
      current = categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (!current) {
        current = { name, planned: Math.max(0, number(r[4])), reportedSpent: 0, subcategories: [] };
        categories.push(current);
      }
      current.reportedSpent += number(r[3]);
    } else if (SLASH_DATE.test(date) || /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      if (!current) throw invalid();
      // A spent cell can hold a broken formula ("39.99+D9D14:D90"); the next column has its value.
      const spent = /^-?[\d,]+(?:\.\d+)?$/.test(cell(r, 3)) ? number(r[3]) : number(r[4]);
      if (spent === 0) continue; // placeholder lines with nothing spent
      if (Math.abs(spent - number(r[4])) > 0.005) throw invalid();
      // Lines read "date, description, item": the item becomes a subcategory. A description that only repeats
      // the category name ("Household, Ikea") adds nothing, so it's dropped.
      const description = cell(r, 1).toLowerCase() === current.name.toLowerCase() ? '' : cell(r, 1);
      // "Select a value" is the empty choice of a Numbers pop-up menu, not an item.
      const item = /^select a value$/i.test(cell(r, 2)) ? '' : cell(r, 2);
      if (item) {
        const known = current.subcategories.find((s) => s.toLowerCase() === item.toLowerCase());
        if (!known) current.subcategories.push(item);
      }
      if (item && spent > 0) {
        const known = current.subcategories.find((s) => s.toLowerCase() === item.toLowerCase());
        const budgets = lineBudgets.get(current) ?? new Map<string, number>();
        const key = known ?? item;
        budgets.set(key, Math.round(((budgets.get(key) ?? 0) + number(r[4])) * 100) / 100);
        lineBudgets.set(current, budgets);
      }
      const subcategory = item ? current.subcategories.find((s) => s.toLowerCase() === item.toLowerCase()) ?? item : '';
      // Negative lines are refunds or money moved back: minus payments in their category and line, which they reduce.
      transactions.push([date, String(spent), 'Expense', current.name, description, subcategory]);
      rowNumbers.push(sourceLines[rowIndex]);
    } else if (r.some((value) => value.trim())) throw invalid();
  }
  if (!totalFound || !categories.length) throw invalid();
  // A sheet lists only what each line spent. In a fully spent category (planned items paid in full) that is the
  // plan, so a bill paid in full shows as done; in one still being spent it isn't, and the lines get no budget.
  // Otherwise, lines that add up exactly to the category's plan are that plan (VWCE €150 + Emergency fund €42.93 =
  // €192.93; the spare change on top of it is extra).
  for (const [category, budgets] of lineBudgets) {
    if (Math.abs(category.reportedSpent - category.planned) < 0.005) category.subcategoryBudgets = Object.fromEntries(budgets);
    else {
      const plan = linesMakingPlan([...budgets], category.planned);
      if (plan) category.subcategoryBudgets = Object.fromEntries(plan);
      // A bill costs what was paid for it: in a bills category, each paid line's budget is its payment, and the
      // rest of the plan (a bill still to come, a ticket not yet bought) stays on the category.
      else if (isBillsCategory({ name: category.name, recurring: false })) category.subcategoryBudgets = Object.fromEntries(budgets);
    }
  }
  for (const category of categories) {
    const actual = transactions.filter((row) => row[3] === category.name).reduce((sum, row) => sum + (row[2] === 'Income' ? -1 : 1) * Number(row[1]), 0);
    if (Math.abs(actual - category.reportedSpent) > 0.02) throw invalid();
  }
  // The month's plan is the expected income, then what came in, then what the categories add up to.
  const expected = receivedFirst ? e : d, received = receivedFirst ? d : e;
  const incomeGoal = expected > 0 ? expected : received > 0 ? received : Math.round(categories.reduce((sum, c) => sum + c.planned, 0) * 100) / 100;
  return { headers: ['Date', 'Amount', 'Type', 'Category', 'Note', 'Subcategory'], rows: transactions, rowNumbers, worksheet: { monthId: `${year}-${String(monthIndex + 1).padStart(2, '0')}`, incomeGoal, reportedIncome: received, categories, ...(cell(rows[0], 0) ? { title: cell(rows[0], 0) } : {}), ...(sheetPeriod(cell(rows[1], 0)) ? { period: sheetPeriod(cell(rows[1], 0))! } : {}) } };
}

/** RFC-style CSV, including escaped quotes and line breaks within quoted fields. */
function csvDelimiter(input: string): ',' | ';' | '\t' {
  const counts = [',', ';', '\t'].map((delimiter) => {
    const lineCounts: number[] = [];
    let quote = false, count = 0;
    for (let i = 0; i < input.length && lineCounts.length < 30; i++) {
      const c = input[i];
      if (c === '"' && quote && input[i + 1] === '"') { i++; continue; }
      if (c === '"') quote = !quote;
      else if (!quote && c === delimiter) count++;
      else if (!quote && c === '\n') { if (count) lineCounts.push(count); count = 0; }
    }
    if (count) lineCounts.push(count);
    return lineCounts.length;
  });
  return ([',', ';', '\t'] as const)[counts.indexOf(Math.max(...counts))];
}

export function parseCsv(text: string): CsvTable {
  const { rows, rowNumbers } = parseCsvRows(text);
  return tableFromRows(rows, rowNumbers);
}

/** The CSV's non-empty rows, with the line each one starts on. */
export function parseCsvRows(text: string): { rows: string[][]; rowNumbers: number[] } {
  if (text.length > 5_000_000) throw new Error(t('CSV file is too large (maximum 5 MB).'));
  const input = text.replace(/^\uFEFF/, '');
  const delimiter = csvDelimiter(input);
  const rows: string[][] = [];
  const rowNumbers: number[] = [];
  let row: string[] = [], cell = '', quoted = false, closed = false;
  let physicalLine = 1, rowStart = 1;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else { cell += c; if (c === '\n' || (c === '\r' && input[i + 1] !== '\n')) physicalLine++; }
    } else if (c === '"' && cell === '' && !closed) quoted = true;
    else if (c === delimiter || c === '\n' || c === '\r') {
      row.push(cell); cell = ''; closed = false;
      if (c !== delimiter) {
        if (c === '\r' && input[i + 1] === '\n') i++;
        if (row.some((x) => x.trim())) { rows.push(row); rowNumbers.push(rowStart); }
        row = []; physicalLine++; rowStart = physicalLine;
      }
    } else if (closed || c === '"') throw new Error(t('The CSV contains invalid quotation marks.'));
    else cell += c;
  }
  if (quoted) throw new Error(t('The CSV contains an unfinished quoted field.'));
  if (cell || row.length) { row.push(cell); if (row.some((x) => x.trim())) { rows.push(row); rowNumbers.push(rowStart); } }
  return { rows, rowNumbers };
}

/**
 * A yearly file holds several monthly worksheets one after another. Each starts with its title and period,
 * two lines above its "Incomes" heading. Returns one part per worksheet, or the whole file when there's one.
 */
export function splitWorksheets(rows: string[][], rowNumbers = rows.map((_, i) => i + 1)): { title: string; rows: string[][]; rowNumbers: number[] }[] {
  const starts = rows.flatMap((r, i) => ((r[0] ?? '').trim().toLowerCase() === 'incomes' && i >= 2 ? [i - 2] : []));
  if (starts.length < 2) return [{ title: '', rows, rowNumbers }];
  return starts.map((start, k) => {
    const from = k === 0 ? 0 : start, to = starts[k + 1] ?? rows.length;
    return { title: (rows[start]?.[0] ?? '').trim(), rows: rows.slice(from, to), rowNumbers: rowNumbers.slice(from, to) };
  });
}

/** Turns parsed rows (from CSV, Excel or PDF) into a table: a budget worksheet, or a header plus data rows. */
export function tableFromRows(rows: string[][], rowNumbers = rows.map((_, i) => i + 1)): CsvTable {
  if (rows.length < 2 || rows.length > 10001) throw new Error(t('CSV must contain a header and 1–10,000 rows.'));
  const worksheet = parseNumbersWorksheet(rows, rowNumbers);
  if (worksheet) return worksheet;
  const headers = rows.shift()!.map((h, i) => h.trim() || `Column ${i + 1}`);
  rowNumbers.shift();
  if (rows.some((r) => r.slice(headers.length).some((value) => value.trim()))) throw new Error(t('Each CSV row must have the same number of columns.'));
  rows.forEach((r) => { r.length = headers.length; for (let i = 0; i < headers.length; i++) r[i] ??= ''; });
  return applyBankPreset({ headers, rows, rowNumbers });
}

/** `rows`, when given, rule out a type column that isn't Income/Expense (bank types like CARD_PAYMENT). */
export function suggestCsvMapping(headers: string[], rows?: string[][]): CsvMapping {
  const find = (...names: string[]) => { const i = headers.findIndex((h) => names.includes(h.trim().toLowerCase())); return i < 0 ? null : i; };
  const typeColumn = find('type', 'transaction type');
  const typeUsable = typeColumn === null || !rows || rows.every((r) => ['income', 'expense'].includes((r[typeColumn] ?? '').trim().toLowerCase()));
  return { date: find('date', 'transaction date', 'booking date', 'posted date', 'completed date', 'started date'), amount: find('amount', 'value'), debit: find('debit', 'withdrawal', 'money out'), credit: find('credit', 'deposit', 'money in'), type: typeUsable ? typeColumn : null, category: find('category'), subcategory: find('subcategory', 'sub category', 'sub-category'), note: find('note', 'description', 'payee', 'merchant', 'details'), currency: find('currency', 'currency code') };
}

/** Only infer a slash-date order when at least one date rules out the other order. */
export function inferCsvDateOrder(table: CsvTable, map: CsvMapping): CsvDateOrder {
  if (map.date === null) return null;
  let mdy = false, dmy = false;
  for (const row of table.rows) {
    const match = row[map.date]?.trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    if (!match) continue;
    const first = Number(match[1]), second = Number(match[2]);
    if (first < 1 || first > 31 || second < 1 || second > 31) return null;
    if (first > 12 && second <= 12) dmy = true;
    if (second > 12 && first <= 12) mdy = true;
    if ((first > 12 && second > 12) || (mdy && dmy)) return null;
  }
  return mdy ? 'mdy' : dmy ? 'dmy' : null;
}

/** Temporary months used only to validate a first-time import; never written until confirmation. */
function csvDate(raw: string, order: CsvDateOrder): string {
  // Bank exports (e.g. Revolut) add a time: "2026-07-17 10:11:12".
  let date = raw.trim().replace(/^(\d{4}-\d{2}-\d{2})[ T]\d{1,2}:\d{2}(?::\d{2})?$/, '$1');
  const slash = date.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (slash) {
    if (!order) throw new Error(t('Choose the date order for slash or dash dates.'));
    const month = order === 'mdy' ? Number(slash[1]) : Number(slash[2]);
    const day = order === 'mdy' ? Number(slash[2]) : Number(slash[1]);
    date = `${slash[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(t('Use dates in YYYY-MM-DD, MM/DD/YYYY or DD/MM/YYYY format.'));
  const parsed = new Date(`${date}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new Error(t('Invalid date.'));
  return date;
}

/** Prefer a clearly dominant transaction month only if it matches the worksheet's named month. */
export function inferWorksheetMonth(table: CsvTable, order: CsvDateOrder): string | null {
  if (!table.worksheet || !order) return null;
  const counts = new Map<string, number>();
  for (const row of table.rows) {
    try {
      const month = csvDate(row[0], order).slice(0, 7);
      counts.set(month, (counts.get(month) ?? 0) + 1);
    } catch { return null; }
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const best = ranked[0];
  if (!best || best[1] <= table.rows.length / 2 || best[0].slice(5) !== table.worksheet.monthId.slice(5)) return null;
  return best[0];
}

/**
 * The budget month a worksheet belongs to, without asking: the month its name says, checked against where most of
 * its payments fall (counted in budget months, so a payday start is respected). A month apart is a payday cycle and
 * the name wins; further apart (a wrong year, say), the dates win.
 */
export function worksheetBudgetMonth(table: CsvTable, order: CsvDateOrder): { monthId: string; named: string; fromDates: string | null; agree: boolean } | null {
  if (!table.worksheet) return null;
  const named = table.worksheet.monthId;
  const counts = new Map<string, number>();
  for (const row of table.rows) {
    try {
      const day = csvDate(row[0], order);
      const month = budgetMonthFor(new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), 12));
      counts.set(month, (counts.get(month) ?? 0) + 1);
    } catch {
      // A date that can't be read doesn't vote.
    }
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const fromDates = best && best[1] >= Math.max(2, Math.ceil([...counts.values()].reduce((x, y) => x + y, 0) * 0.4)) ? best[0] : null;
  const validName = isValidMonthId(named);
  if (!fromDates) return validName ? { monthId: named, named, fromDates: null, agree: true } : null;
  if (!validName || fromDates === named) return { monthId: fromDates, named, fromDates, agree: validName };
  // A month either side is a payday cycle (payments start before the month the sheet is named after): the name wins.
  const gap = (Number(fromDates.slice(0, 4)) - Number(named.slice(0, 4))) * 12 + Number(fromDates.slice(5, 7)) - Number(named.slice(5, 7));
  if (Math.abs(gap) === 1) return { monthId: named, named, fromDates, agree: true };
  return { monthId: fromDates, named, fromDates, agree: false };
}

export function csvStarterMonths(table: CsvTable, map: CsvMapping, currency: string, order: CsvDateOrder = null, targetMonth?: string): MonthRecord[] {
  if (table.worksheet) return isValidMonthId(targetMonth ?? table.worksheet.monthId) ? [createEmptyMonth(targetMonth ?? table.worksheet.monthId, '0', currency)] : [];
  if (map.date === null || map.date < 0 || map.date >= table.headers.length) return [];
  const ids = new Set(table.rows.flatMap((r) => { try { return [csvDate(r[map.date!], order).slice(0, 7)]; } catch { return []; } }));
  return [...ids].sort().map((id) => createEmptyMonth(id, '0', currency));
}

/** Builds an unplanned starter budget, retaining named CSV categories at zero allocation. */
export function createCsvStarterBudget(rows: CsvImportRow[], currency: string): MonthRecord[] {
  const ids = [...new Set(rows.map((r) => r.monthId))].sort();
  const months = ids.map((id) => {
    const month = createEmptyMonth(id, '0', currency);
    const names = new Map<string, string>();
    rows.filter((r) => r.monthId === id && r.kind === 'expense' && r.category).forEach((r) => {
      const key = r.category.toLowerCase();
      if (!names.has(key)) names.set(key, r.category);
    });
    month.categories = [...names.values()].map((name) => ({ id: createId('cat'), name, planned: 0, subcategories: [], bucket: 'needs', themeId: 'citrus', recurring: false }));
    return month;
  });
  return appendCsvTransactions(months, rows);
}

export function createWorksheetBudget(rows: CsvImportRow[], currency: string, worksheet: CsvWorksheet, targetMonth = worksheet.monthId): MonthRecord[] {
  if (!isValidMonthId(targetMonth) || rows.some((row) => row.monthId !== targetMonth)) throw new Error(t('Enter a valid budget month in YYYY-MM format.'));
  const month = createEmptyMonth(targetMonth, String(worksheet.incomeGoal), currency);
  month.categories = worksheet.categories.map((category) => ({
    id: createId('cat'),
    name: category.name,
    planned: category.planned,
    subcategories: [...category.subcategories],
    ...(category.subcategoryBudgets ? { subcategoryBudgets: { ...category.subcategoryBudgets } } : {}),
    bucket: SAVINGS_NAME.test(category.name) ? 'savings' : 'needs',
    themeId: 'citrus',
    recurring: false,
  }));
  return appendCsvTransactions([month], rows);
}

/** Creates only missing months, without overwriting any existing plan or transaction. */
export function addMissingCsvMonths(months: MonthRecord[], rows: CsvImportRow[], currency: string): MonthRecord[] {
  const existing = new Set(months.map((month) => month.id));
  const missingRows = rows.filter((row) => !existing.has(row.monthId));
  const missing = createCsvStarterBudget(missingRows, currency).map((month) => ({ ...month, transactions: [] }));
  return [...months, ...missing].sort((a, b) => a.id.localeCompare(b.id));
}

export function prepareCsvImport(table: CsvTable, map: CsvMapping, months: MonthRecord[], currency: string, positiveIsIncome: boolean, order: CsvDateOrder = null, decimal: CsvDecimal = 'dot', targetMonth?: string): CsvImportRow[] {
  if (table.worksheet && !isValidMonthId(targetMonth ?? table.worksheet.monthId)) throw new Error(t('Enter a valid budget month in YYYY-MM format.'));
  if (map.date === null || (map.amount === null && (map.debit === null || map.credit === null))) throw new Error(t('Choose a date column and an amount column, or debit and credit columns.'));
  if (map.amount !== null && (map.debit !== null || map.credit !== null)) throw new Error(t('Use either an amount column or debit and credit columns.'));
  if (map.amount === null && map.type !== null) throw new Error(t('Remove the type column when using debit and credit.'));
  const chosen = Object.values(map).filter((i): i is number => i !== null);
  if (chosen.some((i) => !Number.isInteger(i) || i < 0 || i >= table.headers.length) || new Set(chosen).size !== chosen.length) throw new Error(t('Choose a different column for each field.'));
  const budgetColumn = table.headers.findIndex((h) => h.trim().toLowerCase() === 'budget');
  if (budgetColumn >= 0 && new Set(table.rows.map((r) => r[budgetColumn].trim()).filter(Boolean)).size > 1) throw new Error(t('This file contains multiple budgets. Import one budget at a time.'));
  return table.rows.map((r, index) => {
    const value = (field: CsvField) => map[field] === null ? '' : r[map[field]!]!.trim();
    const fail = (message: string): never => { throw new Error(t('Row {row}: {message}', { row: table.rowNumbers?.[index] ?? index + 2, message })); };
    let date: string;
    try { date = csvDate(value('date'), order); } catch (e) { return fail(e instanceof Error ? e.message : t('Invalid date.')); }
    const monthId = table.worksheet ? (targetMonth ?? table.worksheet.monthId) : date.slice(0, 7);
    const month = months.find((m) => m.id === monthId);
    if (!month) return fail(t('Set up this month in the selected budget before importing.'));
    if (month.currencyCode.toUpperCase() !== currency.toUpperCase()) return fail(t('This month uses a different currency.'));
    const debit = value('debit'), credit = value('credit');
    if (map.amount === null && ((!debit && !credit) || (!!debit && !!credit))) return fail(t('Each row needs either a debit or a credit.'));
    const raw = map.amount === null ? debit || credit : value('amount');
    const pattern = decimal === 'dot' ? /^[+-]?\d+(?:\.\d{1,2})?$/ : /^[+-]?\d+(?:,\d{1,2})?$/;
    if (!pattern.test(raw)) return fail(t('Check the amount and selected decimal separator.'));
    const amount = Number(decimal === 'comma' ? raw.replace(',', '.') : raw);
    if (!Number.isFinite(amount) || amount === 0) return fail(t('Amount must be non-zero.'));
    if (map.amount === null && amount < 0) return fail(t('Debit and credit amounts must be positive.'));
    const type = value('type').toLowerCase();
    if (map.type !== null && type !== 'income' && type !== 'expense') return fail(t('Type must be Income or Expense.'));
    const rowCurrency = value('currency').toUpperCase();
    if (rowCurrency && rowCurrency !== currency.toUpperCase()) return fail(t('Currency must match {currency}.', { currency }));
    const kind = map.amount === null ? (debit ? 'expense' : 'income') : type ? type as 'income' | 'expense' : (amount > 0) === positiveIsIncome ? 'income' : 'expense';
    const subcategory = kind === 'expense' ? value('subcategory') : '';
    const sourceRow = table.rowNumbers?.[index];
    // A worksheet's minus line is a refund: it stays minus, in its category.
    const refund = !!table.worksheet && kind === 'expense' && amount < 0;
    return { date, amount: refund ? amount : Math.abs(amount), kind, category: value('category'), ...(subcategory ? { subcategory } : {}), note: value('note'), monthId, ...(sourceRow ? { sourceRow } : {}) };
  });
}

export function applyCsvImport(months: MonthRecord[], goals: Goal[], rows: CsvImportRow[]) {
  const nextMonths = appendCsvTransactions(months, rows);
  let nextGoals = goals;
  nextMonths.forEach((month, i) => {
    for (const tx of month.transactions.slice(months[i].transactions.length)) {
      nextGoals = applyGoalContribution(nextGoals, month.categories, undefined, tx);
    }
  });
  return { months: nextMonths, goals: nextGoals };
}

/**
 * Appends only; no budgets, category plans, or existing transactions are replaced. Subcategories a row names
 * that its category doesn't have yet are added to it.
 */
export function appendCsvTransactions(months: MonthRecord[], rows: CsvImportRow[]): MonthRecord[] {
  // A row without a category (a bank export) goes where the same note usually went before.
  const learned = rows.some((r) => r.kind === 'expense' && !r.category && r.note) ? learnCategories(months) : null;
  return months.map((month) => {
    const items = rows.filter((r) => r.monthId === month.id);
    if (!items.length) return month;
    // Copied only when a row brings a new subcategory, so the plan is otherwise left untouched.
    let categories = month.categories;
    const withSubcategory = (category: Category, name: string) => {
      const known = category.subcategories.find((s) => s.toLowerCase() === name.toLowerCase());
      if (known) return known;
      categories = categories.map((c) => (c.id === category.id ? { ...c, subcategories: [...c.subcategories, name] } : c));
      return name;
    };
    const transactions: Transaction[] = items.map((r) => {
      let category = r.kind === 'income' ? undefined : categories.find((c) => c.name.trim().toLowerCase() === r.category.toLowerCase());
      let learnedSub: string | undefined;
      if (!category && !r.category && r.kind === 'expense' && learned) {
        const guess = suggestCategory(r.note, { ...month, categories }, learned);
        if (guess?.sure) {
          category = categories.find((c) => c.id === guess.categoryId);
          learnedSub = guess.subcategory;
        }
      }
      const subcategory = category && r.subcategory ? withSubcategory(category, r.subcategory) : learnedSub;
      return {
        id: createId('txn'), kind: r.kind,
        categoryId: r.kind === 'income' ? INCOME_CATEGORY_ID : category?.id ?? UNCATEGORIZED_CATEGORY_ID,
        ...(subcategory ? { subcategory } : {}),
        amount: r.amount, note: r.note, happenedAt: new Date(Number(r.date.slice(0, 4)), Number(r.date.slice(5, 7)) - 1, Number(r.date.slice(8, 10)), 12).toISOString(), recurring: false,
        ...(r.raw ? { raw: r.raw } : {}),
      };
    });
    return { ...month, categories, transactions: [...month.transactions, ...transactions], updatedAt: Date.now() };
  });
}

export type ImportedFile = { name: string; table?: CsvTable; error?: string; year?: { rows: string[][]; rowNumbers: number[] } };

/** Where an imported worksheet line came from: the file, and its row (a line of text, for a PDF). */
export function worksheetSource(fileName: string, row?: number): ImportRaw {
  const file = fileName.split(' · ')[0];
  const pdf = /\.pdf$/i.test(file);
  return { source_id: fileName, ...(row ? { source_location: pdf ? `line ${row}` : `row ${row}` } : {}) };
}
/** `duplicate`: skipped only because another file covers the same month, so it can be chosen instead. */
export type WorksheetMonth = { name: string; monthId?: string; rows: CsvImportRow[]; worksheet?: CsvWorksheet; skipped?: string; duplicate?: boolean };

const hasContent = (month: MonthRecord) => month.categories.length > 0 || month.transactions.length > 0 || Number(month.monthlyLimit) > 0;

/**
 * Plans importing several worksheet exports as months of one budget. Files that can't be used are kept with a reason.
 * When several files cover the same month, the one in `chosen` wins, otherwise the one with the most transactions.
 */
export function planWorksheetMonths(files: ImportedFile[], months: MonthRecord[], currency: string, chosen: Record<string, string> = {}): WorksheetMonth[] {
  const taken = new Set(months.filter(hasContent).map((month) => month.id));
  const plans = files.map((file): WorksheetMonth => {
    if (file.error) return { name: file.name, rows: [], skipped: file.error };
    const worksheet = file.table?.worksheet;
    if (!file.table || !worksheet) return { name: file.name, rows: [], skipped: t('Not a budget worksheet. Import this file on its own.') };
    const map = suggestCsvMapping(file.table.headers, file.table.rows);
    // Dates like 08/03 are ambiguous on their own; the order that puts most of them in the worksheet's month wins.
    const order = inferCsvDateOrder(file.table, map) ?? (['mdy', 'dmy'] as const).find((o) => inferWorksheetMonth(file.table!, o)) ?? null;
    try {
      const rows = prepareCsvImport(file.table, map, csvStarterMonths(file.table, map, currency, order, worksheet.monthId), currency, true, order, 'dot', worksheet.monthId)
        .map((row) => ({ ...row, raw: worksheetSource(file.name, row.sourceRow) }));
      return { name: file.name, monthId: worksheet.monthId, rows, worksheet };
    } catch (e) {
      return { name: file.name, monthId: worksheet.monthId, rows: [], skipped: e instanceof Error ? e.message : t('Something went wrong.') };
    }
  });
  const rank = (plan: WorksheetMonth) => (chosen[plan.monthId!] === plan.name ? 1e9 : 0) + plan.rows.length;
  const winners = new Map<string, WorksheetMonth>();
  for (const plan of plans) {
    if (plan.skipped || !plan.monthId) continue;
    const best = winners.get(plan.monthId);
    if (!best || rank(plan) > rank(best)) winners.set(plan.monthId, plan);
  }
  return plans.map((plan) => {
    if (plan.skipped || !plan.monthId) return plan;
    if (taken.has(plan.monthId)) return { ...plan, skipped: t('{month} already has a budget.', { month: plan.monthId }) };
    if (winners.get(plan.monthId) !== plan) return { ...plan, skipped: t('Another file for this month is imported instead.'), duplicate: true };
    return plan;
  }).sort((a, b) => (a.monthId ?? '9999').localeCompare(b.monthId ?? '9999') || a.name.localeCompare(b.name));
}

/** Adds each planned worksheet as its own month; empty existing months are replaced, others never are. */
export function applyWorksheetMonths(months: MonthRecord[], plans: WorksheetMonth[], currency: string): MonthRecord[] {
  const added = plans.filter((plan) => !plan.skipped && plan.worksheet && plan.monthId)
    .map((plan) => createWorksheetBudget(plan.rows, currency, plan.worksheet!, plan.monthId)[0]);
  if (added.some((month) => months.some((m) => m.id === month.id && hasContent(m)))) throw new Error(t('The selected budget changed. Please choose the file again.'));
  const all = [...months.filter((m) => !added.some((month) => month.id === m.id)), ...added].sort((a, b) => a.id.localeCompare(b.id));
  return rememberBillBudgets(all, added.map((m) => m.id));
}

/**
 * The lines whose amounts add up exactly to `planned`, when exactly one such set exists (more than one would be a
 * guess). Only for a handful of lines, which is what a month's category holds.
 */
export function linesMakingPlan(lines: [string, number][], planned: number): [string, number][] | null {
  const items = lines.filter(([, v]) => v > 0);
  if (!items.length || items.length > 14 || planned <= 0) return null;
  const cents = Math.round(planned * 100);
  let found: number | null = null;
  for (let mask = 1; mask < 1 << items.length; mask++) {
    let sum = 0;
    for (let i = 0; i < items.length; i++) if (mask & (1 << i)) sum += Math.round(items[i][1] * 100);
    if (sum !== cents) continue;
    if (found !== null) return null;
    found = mask;
  }
  return found === null ? null : items.filter((_, i) => found! & (1 << i));
}

export type ImportStep = { kind: 'year' | 'table'; file: ImportedFile; label: string } | { kind: 'batch'; files: ImportedFile[]; label: string };

/** The order picked files are imported in: yearly files first, each on its own, then the other files together. */
export function importSteps(files: ImportedFile[]): ImportStep[] {
  const years = files.filter((f) => f.year);
  const rest = files.filter((f) => !f.year);
  const steps: ImportStep[] = years.map((file) => ({ kind: 'year', file, label: file.name }));
  if (rest.length === 1 && rest[0].table) steps.push({ kind: 'table', file: rest[0], label: rest[0].name });
  else if (rest.length) steps.push({ kind: 'batch', files: rest, label: rest.length === 1 ? rest[0].name : rest.map((f) => f.name.split(' · ')[0]).filter((n, i, all) => all.indexOf(n) === i).join(', ') });
  return steps;
}
