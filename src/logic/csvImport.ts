import { createEmptyMonth, createId, isValidMonthId, INCOME_CATEGORY_ID, UNCATEGORIZED_CATEGORY_ID, type Goal, type MonthRecord, type Transaction } from '../../budgetModel';
import { applyGoalContribution } from './goals';
import { t } from '../i18n';

export type CsvField = 'date' | 'amount' | 'debit' | 'credit' | 'type' | 'category' | 'note' | 'currency';
export type CsvMapping = Record<CsvField, number | null>;
export type CsvDateOrder = 'mdy' | 'dmy' | null;
export type CsvDecimal = 'dot' | 'comma';
export type CsvWorksheet = { monthId: string; incomeGoal: number; categories: { name: string; planned: number; reportedSpent: number }[]; reportedIncome: number };
export type CsvTable = { headers: string[]; rows: string[][]; rowNumbers?: number[]; worksheet?: CsvWorksheet };
export type CsvImportRow = { date: string; amount: number; kind: 'income' | 'expense'; category: string; note: string; monthId: string };

/** Recognises the specific Numbers budget worksheet, rather than treating its totals as transactions. */
function parseNumbersWorksheet(rows: string[][], sourceLines: number[]): CsvTable | null {
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const title = rows[0]?.[0]?.trim().match(/^([a-z]+)\s*(\d{4})$/i);
  const monthIndex = title ? months.findIndex((m) => m === title[1].toLowerCase() || m.slice(0, 3) === title[1].toLowerCase()) : -1;
  const expenseHeader = rows.findIndex((r) => r[0]?.trim().toLowerCase() === 'date' && r[3]?.trim().toLowerCase() === 'budget spent' && r[4]?.trim().toLowerCase() === 'actual budget' && r[5]?.trim().toLowerCase() === 'remaining');
  const incomeHeader = rows.findIndex((r) => r[0]?.trim().toLowerCase() === 'date' && r[3]?.trim().toLowerCase() === 'goal' && r[4]?.trim().toLowerCase() === 'actual income');
  if (!title || monthIndex < 0 || expenseHeader < 0 || incomeHeader < 0) return null;
  const invalid = () => new Error(t('This budget worksheet contains values that need manual review.'));
  const number = (value: string | undefined) => {
    const raw = (value ?? '').trim();
    if (!raw) return 0;
    if (!/^-?\d+(?:\.\d{1,2})?$/.test(raw)) throw invalid();
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) throw invalid();
    return n;
  };
  const income = rows[incomeHeader + 1];
  if (!income || incomeHeader >= expenseHeader) throw invalid();
  const categories: CsvWorksheet['categories'] = [];
  const transactions: string[][] = [];
  const rowNumbers: number[] = [];
  let current: (typeof categories)[number] | undefined;
  let totalFound = false;
  for (let rowIndex = expenseHeader + 1; rowIndex < rows.length; rowIndex++) {
    const r = rows[rowIndex];
    const first = (r[0] ?? '').trim(), name = (r[1] ?? '').trim();
    if (/^total\s+expenditure$/i.test(first)) { totalFound = true; break; }
    if (!first && name) {
      if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw invalid();
      current = { name, planned: number(r[4]), reportedSpent: number(r[3]) };
      categories.push(current);
    } else if (/^\d{1,2}[\/-]\d{1,2}[\/-]\d{4}$/.test(first) || /^\d{4}-\d{2}-\d{2}$/.test(first)) {
      if (!current) throw invalid();
      const amount = number(r[3]);
      if (amount <= 0 || Math.abs(amount - number(r[4])) > 0.005) throw invalid();
      transactions.push([first, String(amount), 'Expense', current.name, [r[1]?.trim(), r[2]?.trim()].filter(Boolean).join(' · ')]);
      rowNumbers.push(sourceLines[rowIndex]);
    } else if (r.some((cell) => cell.trim())) throw invalid();
  }
  if (!totalFound || !categories.length || !transactions.length) throw invalid();
  for (const category of categories) {
    const actual = transactions.filter((row) => row[3] === category.name).reduce((sum, row) => sum + Number(row[1]), 0);
    if (Math.abs(actual - category.reportedSpent) > 0.02) throw invalid();
  }
  return { headers: ['Date', 'Amount', 'Type', 'Category', 'Note'], rows: transactions, rowNumbers, worksheet: { monthId: `${title[2]}-${String(monthIndex + 1).padStart(2, '0')}`, incomeGoal: number(income[3]), reportedIncome: number(income[4]), categories } };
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
  if (rows.length < 2 || rows.length > 10001) throw new Error(t('CSV must contain a header and 1–10,000 rows.'));
  const worksheet = parseNumbersWorksheet(rows, rowNumbers);
  if (worksheet) return worksheet;
  const headers = rows.shift()!.map((h, i) => h.trim() || `Column ${i + 1}`);
  rowNumbers.shift();
  if (rows.some((r) => r.slice(headers.length).some((value) => value.trim()))) throw new Error(t('Each CSV row must have the same number of columns.'));
  rows.forEach((r) => { r.length = headers.length; for (let i = 0; i < headers.length; i++) r[i] ??= ''; });
  return { headers, rows, rowNumbers };
}

export function suggestCsvMapping(headers: string[]): CsvMapping {
  const find = (...names: string[]) => { const i = headers.findIndex((h) => names.includes(h.trim().toLowerCase())); return i < 0 ? null : i; };
  return { date: find('date', 'transaction date', 'booking date', 'posted date'), amount: find('amount', 'value'), debit: find('debit', 'withdrawal', 'money out'), credit: find('credit', 'deposit', 'money in'), type: find('type', 'transaction type'), category: find('category'), note: find('note', 'description', 'payee', 'merchant', 'details'), currency: find('currency', 'currency code') };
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
  let date = raw.trim();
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
  month.categories = worksheet.categories.map((category) => ({ id: createId('cat'), name: category.name, planned: category.planned, subcategories: [], bucket: 'needs', themeId: 'citrus', recurring: false }));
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
    return { date, amount: Math.abs(amount), kind, category: value('category'), note: value('note'), monthId };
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

/** Appends only; no budgets, category plans, or existing transactions are replaced. */
export function appendCsvTransactions(months: MonthRecord[], rows: CsvImportRow[]): MonthRecord[] {
  return months.map((month) => {
    const items = rows.filter((r) => r.monthId === month.id);
    if (!items.length) return month;
    const transactions: Transaction[] = items.map((r) => ({
      id: createId('txn'), kind: r.kind,
      categoryId: r.kind === 'income' ? INCOME_CATEGORY_ID : month.categories.find((c) => c.name.trim().toLowerCase() === r.category.toLowerCase())?.id ?? UNCATEGORIZED_CATEGORY_ID,
      amount: r.amount, note: r.note, happenedAt: new Date(Number(r.date.slice(0, 4)), Number(r.date.slice(5, 7)) - 1, Number(r.date.slice(8, 10)), 12).toISOString(), recurring: false,
    }));
    return { ...month, transactions: [...month.transactions, ...transactions], updatedAt: Date.now() };
  });
}
