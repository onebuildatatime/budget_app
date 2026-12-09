import { createEmptyMonth, createId, INCOME_CATEGORY_ID, isValidMonthId, type BankAccount, type Category, type CategoryBucket, type Goal, type ImportRaw, type MonthRecord, type Transaction } from '../../budgetModel';
import { t } from '../i18n';

/**
 * Budget Buddy's yearly file (schema version 1): one CSV row per record, for any number of months. Plans
 * (category_budget, subcategory_budget) are kept apart from what happened (income, transaction), every row names
 * its budget month, and IDs are stable so a file can be imported again without adding anything twice. Each row's
 * fields are kept on the record it creates, so exporting gives the same records back.
 */
export const YEAR_FILE_HEADER = [
  'schema_version', 'record_type', 'record_id', 'budget_month', 'period_start', 'period_end', 'date', 'date_precision',
  'name', 'amount', 'currency', 'category_id', 'subcategory_id', 'parent_id', 'bucket', 'account_id', 'goal_id',
  'transaction_kind', 'note', 'tags_json', 'source_id', 'source_location', 'source_text', 'source_fields_json', 'review_status',
] as const;
export const YEAR_FILE_VERSION = '1';

const RECORD_TYPES = ['month', 'income', 'category_budget', 'subcategory_budget', 'transaction', 'account', 'goal', 'source', 'annotation'] as const;
type RecordType = (typeof RECORD_TYPES)[number];
const KINDS = ['expense', 'income', 'refund', 'transfer', 'investment'] as const;
const BUCKETS: CategoryBucket[] = ['needs', 'wants', 'savings'];
const STATUSES = ['verified', 'needs_review', 'unresolved'];
const MONTHLY: RecordType[] = ['month', 'income', 'category_budget', 'subcategory_budget', 'transaction'];

export type YearRecord = { row: number; raw: ImportRaw };
export type YearIssue = { row?: number; message: string };
export type ParsedYearFile = { records: YearRecord[]; errors: YearIssue[]; warnings: YearIssue[]; currency?: string };

/** True when the first row is a yearly file's header. */
export const isYearFile = (rows: string[][]) => rows[0]?.[0]?.trim() === 'schema_version' && rows[0]?.[1]?.trim() === 'record_type';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
const validDate = (value: string) => ISO_DATE.test(value) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
const isJsonOf = (value: string, test: (v: unknown) => boolean) => {
  try { return test(JSON.parse(value)); } catch { return false; }
};

/** Reads and checks a yearly file's rows. Nothing may be imported while `errors` isn't empty. */
export function parseYearFile(rows: string[][], rowNumbers = rows.map((_, i) => i + 1)): ParsedYearFile {
  const header = rows[0].map((h) => h.trim());
  const errors: YearIssue[] = [], warnings: YearIssue[] = [];
  const fail = (row: number, message: string) => errors.push({ row, message });
  const records: YearRecord[] = rows.slice(1).map((cells, i) => {
    const raw: ImportRaw = {};
    header.forEach((field, column) => {
      const value = cells[column] ?? '';
      if (field && value !== '') raw[field] = value;
    });
    return { row: rowNumbers[i + 1], raw };
  });

  const ids = new Set<string>();
  const currencies = new Set<string>();
  const monthRows = new Set<string>();
  const categoryIds = new Set<string>(); // every category_id with a budget row, in any month
  const categoryInMonth = new Set<string>();
  const subIds = new Set<string>();
  const accountIds = new Set<string>(), goalIds = new Set<string>();
  for (const { row, raw } of records) {
    const type = raw.record_type as RecordType;
    if (raw.record_type === 'account' && raw.account_id) accountIds.add(raw.account_id);
    if (raw.record_type === 'goal' && raw.goal_id) goalIds.add(raw.goal_id);
    if (type === 'category_budget' && raw.category_id && raw.budget_month) {
      if (categoryInMonth.has(`${raw.budget_month}|${raw.category_id}`)) fail(row, t('Row {row}: category {value} appears twice in {month}.', { row, value: raw.category_id, month: raw.budget_month }));
      categoryInMonth.add(`${raw.budget_month}|${raw.category_id}`);
      categoryIds.add(raw.category_id);
    }
    if (type === 'subcategory_budget' && raw.subcategory_id) subIds.add(raw.subcategory_id);
  }

  for (const { row, raw } of records) {
    const type = raw.record_type as RecordType;
    const required = (field: string) => {
      if (raw[field] === undefined) { fail(row, t('Row {row}: {field} is required.', { row, field })); return false; }
      return true;
    };
    if (raw.schema_version !== YEAR_FILE_VERSION) { fail(row, t("Row {row}: schema version {version} isn't supported.", { row, version: raw.schema_version ?? '' })); continue; }
    if (!RECORD_TYPES.includes(type)) { fail(row, t('Row {row}: unknown record type "{type}".', { row, type: raw.record_type ?? '' })); continue; }
    if (!raw.record_id || ids.has(raw.record_id)) fail(row, t('Row {row}: record_id is missing or repeats an earlier row.', { row }));
    else ids.add(raw.record_id);
    if (MONTHLY.includes(type) && required('budget_month') && !isValidMonthId(raw.budget_month)) fail(row, t('Row {row}: {field} must be a month like 2026-04.', { row, field: 'budget_month' }));
    for (const field of ['period_start', 'period_end', 'date']) {
      if (raw[field] !== undefined && !validDate(raw[field])) fail(row, t('Row {row}: {field} must be a date like 2026-04-15.', { row, field }));
    }
    if (raw.amount !== undefined && !NUMBER.test(raw.amount)) fail(row, t('Row {row}: {field} must be a number with a dot for decimals.', { row, field: 'amount' }));
    const enumOf = (field: string, values: readonly string[]) => {
      if (raw[field] !== undefined && !values.includes(raw[field])) fail(row, t('Row {row}: {field} can\'t be "{value}".', { row, field, value: raw[field] }));
    };
    enumOf('transaction_kind', KINDS);
    enumOf('bucket', BUCKETS);
    enumOf('review_status', STATUSES);
    if (raw.currency !== undefined) {
      if (!/^[A-Z]{3}$/.test(raw.currency)) fail(row, t('Row {row}: {field} can\'t be "{value}".', { row, field: 'currency', value: raw.currency }));
      else currencies.add(raw.currency);
    }
    if (raw.tags_json !== undefined && !isJsonOf(raw.tags_json, (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'))) fail(row, t('Row {row}: {field} must be valid JSON.', { row, field: 'tags_json' }));
    if (raw.source_fields_json !== undefined && !isJsonOf(raw.source_fields_json, (v) => typeof v === 'object' && v !== null)) fail(row, t('Row {row}: {field} must be valid JSON.', { row, field: 'source_fields_json' }));
    const refers = (field: string, known: Set<string>, kind: string) => {
      if (raw[field] !== undefined && !known.has(raw[field])) fail(row, t('Row {row}: {field} "{value}" doesn\'t match any {type} row.', { row, field, value: raw[field], type: kind }));
    };
    refers('account_id', type === 'account' ? new Set([raw.account_id ?? '']) : accountIds, 'account');
    refers('goal_id', type === 'goal' ? new Set([raw.goal_id ?? '']) : goalIds, 'goal');

    if (type === 'month') {
      if (raw.budget_month && monthRows.has(raw.budget_month)) fail(row, t('Row {row}: {month} already has a month row.', { row, month: raw.budget_month }));
      if (raw.budget_month) monthRows.add(raw.budget_month);
    } else if (type === 'category_budget') {
      required('category_id');
      required('name');
    } else if (type === 'subcategory_budget') {
      required('subcategory_id');
      required('name');
      const parent = raw.category_id ?? raw.parent_id;
      if (!parent) fail(row, t('Row {row}: {field} is required.', { row, field: 'category_id' }));
      else if (!categoryInMonth.has(`${raw.budget_month}|${parent}`)) fail(row, t('Row {row}: {field} "{value}" doesn\'t match any {type} row.', { row, field: 'category_id', value: parent, type: `category_budget (${raw.budget_month})` }));
    } else if (type === 'transaction' || type === 'income') {
      required('amount');
      if (type === 'transaction') required('date');
      if (raw.amount !== undefined && NUMBER.test(raw.amount) && Number(raw.amount) <= 0) fail(row, t('Row {row}: amount must be more than 0; transaction_kind says whether money came in or went out.', { row }));
      const kind = type === 'income' ? 'income' : raw.transaction_kind ?? 'expense';
      if (kind !== 'income' && type === 'transaction') {
        if (required('category_id')) refers('category_id', categoryIds, 'category_budget');
        if (raw.category_id && categoryIds.has(raw.category_id) && raw.budget_month && !categoryInMonth.has(`${raw.budget_month}|${raw.category_id}`)) {
          warnings.push({ row, message: t('Row {row}: {value} has no budget in {month}; it is added there without one.', { row, value: raw.category_id, month: raw.budget_month }) });
        }
      }
      refers('subcategory_id', subIds, 'subcategory_budget');
    } else if (type === 'account') {
      required('account_id');
      required('name');
    } else if (type === 'goal') {
      required('goal_id');
      required('name');
    }
  }
  if (currencies.size > 1) errors.push({ message: t('The file uses more than one currency.') });
  return { records, errors, warnings, currency: [...currencies][0] };
}

export type YearMonthSummary = {
  monthId: string;
  categories: number;
  transactions: number;
  income: number;
  expenses: number;
  planned: number;
  /** Transactions dated outside their budget month. */
  outside: number;
  /** Records marked needs_review or unresolved. */
  review: number;
  /** Already imported (same record_id), so skipped. */
  duplicates: number;
  /** The month already had content; its plan is kept and only new records are added. */
  existing: boolean;
};
export type YearImportNotes = {
  duplicates: number;
  /** Transactions already in the budget with the same date, amount and category, but no record_id: added, worth a look. */
  candidates: number;
  unknownBudgets: number;
  /** Original kinds the app stores as income (a refund without a category) or expense (transfer, investment). */
  mapped: Record<string, number>;
  /** Source and annotation rows: kept with the month, not shown. */
  kept: number;
  plansKept: number;
  /** Payments imported before whose category or line the file now gives differently: moved to match the file. */
  corrected: number;
  /** Lines in months already here that the file adds, or gives a budget they didn't have. */
  linesPlanned: number;
};
export type YearImport = { months: MonthRecord[]; goals: Goal[]; accounts: BankAccount[]; summary: YearMonthSummary[]; notes: YearImportNotes; added: number };

const round2 = (n: number) => Math.round(n * 100) / 100;
const key = (s: string) => s.trim().toLowerCase();
const noon = (date: string) => new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), 12).toISOString();
const SAVINGS = /sav|invest|emergency|pension|retire/i;

/**
 * Builds what a checked yearly file adds to a budget. `months` is the budget it goes into ([] for a new budget):
 * months that already exist keep their plan, and records imported before (same record_id) are skipped.
 */
export function buildYearImport(records: YearRecord[], into: { months: MonthRecord[]; goals: Goal[]; accounts: BankAccount[] }, currency: string): YearImport {
  const of = (type: RecordType) => records.filter((r) => r.raw.record_type === type).map((r) => r.raw);
  const notes: YearImportNotes = { duplicates: 0, candidates: 0, unknownBudgets: 0, mapped: {}, kept: 0, plansKept: 0, corrected: 0, linesPlanned: 0 };

  // Goals and accounts are matched by name, so a file never adds a second "Holiday".
  const goals = [...into.goals];
  const goalFor = new Map<string, string>();
  for (const raw of of('goal')) {
    let goal = goals.find((g) => key(g.name) === key(raw.name));
    if (!goal) {
      goal = { id: createId('goal'), name: raw.name.trim(), target: Number(raw.amount ?? 0), saved: 0, themeId: 'citrus', ...(raw.date ? { targetDate: raw.date } : {}), raw };
      goals.push(goal);
    }
    goalFor.set(raw.goal_id, goal.id);
  }
  const accounts = [...into.accounts];
  const accountFor = new Map<string, string>();
  for (const raw of of('account')) {
    let account = accounts.find((a) => key(a.name) === key(raw.name));
    if (!account) {
      account = { id: createId('account'), name: raw.name.trim(), kinds: ['spending'], customKinds: [], raw };
      accounts.push(account);
    }
    accountFor.set(raw.account_id, account.id);
  }

  const imported = new Set(into.months.flatMap((m) => m.transactions.map((x) => x.importId).filter(Boolean)));
  const monthIds = [...new Set(records.map((r) => r.raw.budget_month).filter((id): id is string => !!id))].sort();
  const firstSeen = new Map<string, ImportRaw>(); // a category's first budget row, to add it to months without one
  for (const raw of of('category_budget')) if (!firstSeen.has(raw.category_id)) firstSeen.set(raw.category_id, raw);
  const subName = new Map(of('subcategory_budget').map((raw) => [raw.subcategory_id, raw.name.trim()]));
  const summary: YearMonthSummary[] = [];
  let added = 0;
  let months = [...into.months];
  // Lines a correction left empty, by category key and line.
  const emptied = new Set<string>();

  for (const monthId of monthIds) {
    const inMonth = (type: RecordType) => of(type).filter((raw) => raw.budget_month === monthId);
    const monthRaw = inMonth('month')[0];
    const before = months.find((m) => m.id === monthId);
    const existing = !!before && (before.categories.length > 0 || before.transactions.length > 0);
    const plannedSum = inMonth('category_budget').reduce((s, raw) => s + Number(raw.amount ?? 0), 0);
    const month: MonthRecord = existing
      ? { ...before!, categories: [...before!.categories], transactions: [...before!.transactions] }
      : { ...createEmptyMonth(monthId, String(round2(monthRaw?.amount !== undefined ? Number(monthRaw.amount) : plannedSum)), currency), ...(monthRaw ? { raw: monthRaw } : {}) };
    const sum: YearMonthSummary = { monthId, categories: 0, transactions: 0, income: 0, expenses: 0, planned: round2(plannedSum), outside: 0, review: 0, duplicates: 0, existing };

    const categoryFor = (raw: ImportRaw) => month.categories.find((c) => c.key === raw.category_id) ?? month.categories.find((c) => !c.key && key(c.name) === key(raw.name));
    const addCategory = (raw: ImportRaw, withPlan: boolean): Category => {
      const found = categoryFor(raw);
      if (found) {
        if (withPlan && existing) notes.plansKept += 1;
        if (!found.key) {
          const linked = { ...found, key: raw.category_id, ...(withPlan ? { raw } : {}) };
          month.categories = month.categories.map((c) => (c.id === found.id ? linked : c));
          return linked;
        }
        return found;
      }
      if (withPlan && raw.amount === undefined) notes.unknownBudgets += 1;
      const category: Category = {
        id: createId('cat'),
        name: raw.name.trim(),
        planned: withPlan ? Number(raw.amount ?? 0) : 0,
        subcategories: [],
        bucket: (raw.bucket as CategoryBucket | undefined) ?? (SAVINGS.test(raw.name) ? 'savings' : 'needs'),
        themeId: 'citrus',
        recurring: false,
        key: raw.category_id,
        // An empty raw marks a category that came only with a transaction: the file had no budget row for it here.
        raw: withPlan ? raw : {},
        ...(withPlan && raw.goal_id && goalFor.has(raw.goal_id) ? { goalId: goalFor.get(raw.goal_id) } : {}),
      };
      month.categories = [...month.categories, category];
      sum.categories += 1;
      return category;
    };
    const update = (category: Category, change: (c: Category) => Category) => {
      const next = change(category);
      month.categories = month.categories.map((c) => (c.id === category.id ? next : c));
      return next;
    };
    const withSub = (category: Category, name: string) => {
      const known = category.subcategories.find((s) => key(s) === key(name));
      if (known) return { category, name: known };
      return { category: update(category, (c) => ({ ...c, subcategories: [...c.subcategories, name] })), name };
    };

    for (const raw of inMonth('category_budget')) addCategory(raw, true);
    for (const raw of inMonth('subcategory_budget')) {
      const parent = month.categories.find((c) => c.key === (raw.category_id ?? raw.parent_id))!;
      const isNew = !parent.subcategories.some((s) => key(s) === key(raw.name.trim()));
      const { category, name } = withSub(parent, raw.name.trim());
      if (raw.amount === undefined) notes.unknownBudgets += 1;
      if (existing && (isNew || (raw.amount !== undefined && category.subcategoryBudgets?.[name] === undefined))) notes.linesPlanned += 1;
      update(category, (c) => ({
        ...c,
        subRaw: { ...c.subRaw, [name]: raw },
        ...(raw.amount !== undefined && !(existing && c.subcategoryBudgets?.[name] !== undefined) ? { subcategoryBudgets: { ...c.subcategoryBudgets, [name]: Number(raw.amount) } } : {}),
        ...(raw.goal_id && goalFor.has(raw.goal_id) ? { subcategoryGoals: { ...c.subcategoryGoals, [name]: goalFor.get(raw.goal_id)! } } : {}),
      }));
    }

    const actuals = [...inMonth('income'), ...inMonth('transaction')];
    for (const raw of actuals) {
      if (raw.review_status === 'needs_review' || raw.review_status === 'unresolved') sum.review += 1;
      if (imported.has(raw.record_id)) {
        sum.duplicates += 1;
        notes.duplicates += 1;
        // A file corrected since the last import (a payment filed under the wrong category or line) moves it.
        const kind = raw.record_type === 'income' || raw.transaction_kind === 'income' || (raw.transaction_kind === 'refund' && !raw.category_id) ? 'income' : 'expense';
        const previous = month.transactions.find((x) => x.importId === raw.record_id);
        if (previous && kind === 'expense' && raw.category_id) {
          const was = month.categories.find((c) => c.id === previous.categoryId);
          const wantSub = raw.subcategory_id ? subName.get(raw.subcategory_id) : undefined;
          const sameCategory = was?.key === raw.category_id;
          const sameSub = key(previous.subcategory ?? '') === key(wantSub ?? '');
          if (!sameCategory || !sameSub) {
            let category = month.categories.find((c) => c.key === raw.category_id) ?? addCategory(firstSeen.get(raw.category_id)!, false);
            let subcategory: string | undefined;
            if (wantSub) {
              const result = withSub(category, wantSub);
              category = result.category;
              subcategory = result.name;
            }
            // A refund stored as income by an older version goes back to its category as a minus payment.
            const back = raw.transaction_kind === 'refund' ? { kind: 'expense' as const, amount: -Math.abs(previous.amount) } : {};
            month.transactions = month.transactions.map((x) => (x === previous ? { ...x, ...back, categoryId: category.id, subcategory, raw } : x));
            notes.corrected += 1;
            // The old line goes when nothing is left in it and it has no budget of its own.
            if (was && previous.subcategory) {
              const line = previous.subcategory;
              const fresh = month.categories.find((c) => c.id === was.id)!;
              const left = month.transactions.some((x) => x.categoryId === was.id && key(x.subcategory ?? '') === key(line));
              if (!left && !((fresh.subcategoryBudgets?.[line] ?? 0) > 0)) {
                month.categories = month.categories.map((c) => (c.id === was.id ? { ...c, subcategories: c.subcategories.filter((s) => key(s) !== key(line)) } : c));
                if (was.key) emptied.add(`${was.key}|${key(line)}`);
              }
            }
          }
        }
        continue;
      }
      const original = raw.record_type === 'income' ? 'income' : raw.transaction_kind ?? 'expense';
      // A refund goes back to its category as a minus payment; one without a category can only be income.
      const refund = original === 'refund' && !!raw.category_id;
      const kind = original === 'income' || (original === 'refund' && !refund) ? 'income' : 'expense';
      if (original !== kind && !refund) notes.mapped[original] = (notes.mapped[original] ?? 0) + 1;
      const date = raw.date ?? raw.period_start ?? monthRaw?.period_start ?? `${monthId}-01`;
      if (date.slice(0, 7) !== monthId) sum.outside += 1;
      let categoryId = INCOME_CATEGORY_ID;
      let subcategory: string | undefined;
      if (raw.category_id && kind === 'expense') {
        let category = month.categories.find((c) => c.key === raw.category_id) ?? addCategory(firstSeen.get(raw.category_id)!, false);
        if (raw.subcategory_id && subName.has(raw.subcategory_id)) {
          const result = withSub(category, subName.get(raw.subcategory_id)!);
          category = result.category.subRaw?.[result.name] ? result.category : update(result.category, (c) => ({ ...c, subRaw: { ...c.subRaw, [result.name]: { subcategory_id: raw.subcategory_id } } }));
          subcategory = result.name;
        }
        categoryId = category.id;
      }
      const amount = refund ? -Math.abs(Number(raw.amount)) : Number(raw.amount);
      const happenedAt = noon(date);
      if (month.transactions.some((x) => !x.importId && x.amount === amount && x.categoryId === categoryId && x.happenedAt.slice(0, 10) === happenedAt.slice(0, 10))) notes.candidates += 1;
      const transaction: Transaction = {
        id: createId('txn'),
        kind,
        categoryId,
        ...(subcategory && kind === 'expense' ? { subcategory } : {}),
        ...(raw.account_id && accountFor.has(raw.account_id) ? { accountId: accountFor.get(raw.account_id) } : {}),
        amount,
        note: (raw.note ?? raw.name ?? '').trim(),
        happenedAt,
        recurring: false,
        importId: raw.record_id,
        raw,
      };
      month.transactions = [...month.transactions, transaction];
      imported.add(raw.record_id);
      sum.transactions += 1;
      if (kind === 'income') sum.income += amount;
      else sum.expenses += amount;
      added += 1;
    }

    const keep = [...inMonth('month').filter(() => existing), ...records.filter((r) => (r.raw.record_type === 'source' || r.raw.record_type === 'annotation') && (r.raw.budget_month ?? monthIds[0]) === monthId).map((r) => r.raw)];
    const archive = [...(month.archive ?? [])];
    for (const raw of keep) {
      if (raw.record_type === 'month') continue;
      if (archive.some((a) => a.record_id === raw.record_id)) continue;
      archive.push(raw);
      notes.kept += 1;
    }
    if (archive.length) month.archive = archive;
    month.updatedAt = Date.now();
    months = before ? months.map((m) => (m.id === monthId ? month : m)) : [...months, month];
    summary.push({ ...sum, income: round2(sum.income), expenses: round2(sum.expenses) });
  }
  // The same line elsewhere (carried into later months, or left from an older import), empty and without a budget,
  // goes as well.
  if (emptied.size) {
    months = months.map((m) => {
      let changed = false;
      const categories = m.categories.map((c) => {
        const drop = c.subcategories.filter((s) => {
          return !!c.key && emptied.has(`${c.key}|${key(s)}`) && !((c.subcategoryBudgets?.[s] ?? 0) > 0) && !m.transactions.some((x) => x.categoryId === c.id && key(x.subcategory ?? '') === key(s));
        });
        if (!drop.length) return c;
        changed = true;
        return { ...c, subcategories: c.subcategories.filter((s) => !drop.includes(s)) };
      });
      return changed ? { ...m, categories, updatedAt: Date.now() } : m;
    });
  }
  months.sort((a, b) => a.id.localeCompare(b.id));
  return { months, goals, accounts, summary, notes, added };
}

const slug = (s: string) => s.trim().toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'x';
const csvCell = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
const dateKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** The original text when it says the same number, so "12.50" stays "12.50". */
const amountText = (value: number, raw?: string) => (raw !== undefined && Number(raw) === value ? raw : String(round2(value)));

/** The category's stable ID in a yearly file. */
export const categoryKey = (c: Category) => c.key ?? `cat-${slug(c.name)}`;

/** A budget's months as a yearly file, with each imported record's original fields. */
export function exportYearFile(months: MonthRecord[], goals: Goal[], accounts: BankAccount[], currency: string): string {
  const lines: ImportRaw[] = [];
  const usedGoals = new Set<string>(), usedAccounts = new Set<string>();
  const goalId = (id: string) => {
    usedGoals.add(id);
    const goal = goals.find((g) => g.id === id);
    return goal?.raw?.goal_id ?? id;
  };
  const accountId = (id: string) => {
    usedAccounts.add(id);
    return accounts.find((a) => a.id === id)?.raw?.account_id ?? id;
  };
  const put = (base: ImportRaw | undefined, fields: Record<string, string | undefined>) => {
    const row: ImportRaw = { ...base, schema_version: YEAR_FILE_VERSION };
    for (const [field, value] of Object.entries(fields)) {
      if (value === undefined || value === '') delete row[field];
      else row[field] = value;
    }
    lines.push(row);
  };

  for (const month of [...months].sort((a, b) => a.id.localeCompare(b.id))) {
    const plannedSum = round2(month.categories.reduce((s, c) => s + c.planned, 0));
    const limit = Number(month.monthlyLimit) || 0;
    put(month.raw, {
      record_type: 'month',
      record_id: month.raw?.record_id ?? `month-${month.id}`,
      budget_month: month.id,
      amount: month.raw && month.raw.amount === undefined && limit === plannedSum ? undefined : amountText(limit, month.raw?.amount),
      currency: month.raw ? month.raw.currency : currency,
    });
    const catKeys = new Map(month.categories.map((c) => [c.id, categoryKey(c)]));
    const subKey = (c: Category, sub: string) => c.subRaw?.[sub]?.subcategory_id ?? `${categoryKey(c)}/${slug(sub)}`;
    for (const c of month.categories) {
      const catKey = categoryKey(c);
      // Came only with a transaction and still has no plan: the file had no row for it, so none is made up.
      const noRow = c.raw !== undefined && c.raw.record_id === undefined && c.planned === 0;
      if (!noRow) put(c.raw?.record_id ? c.raw : undefined, {
        record_type: 'category_budget',
        record_id: c.raw?.record_id ?? `${month.id}-${catKey}`,
        budget_month: month.id,
        category_id: catKey,
        name: c.name,
        amount: c.raw && c.raw.amount === undefined && c.planned === 0 ? undefined : amountText(c.planned, c.raw?.amount),
        bucket: c.raw?.bucket !== undefined || c.bucket !== (SAVINGS.test(c.name) ? 'savings' : 'needs') ? c.bucket : undefined,
        goal_id: c.goalId ? goalId(c.goalId) : undefined,
      });
      for (const sub of c.subcategories) {
        const raw = c.subRaw?.[sub]?.record_id ? c.subRaw[sub] : undefined;
        const budget = c.subcategoryBudgets?.[sub];
        if (!raw && c.subRaw?.[sub] && budget === undefined) continue;
        put(raw, {
          record_type: 'subcategory_budget',
          record_id: raw?.record_id ?? `${month.id}-${subKey(c, sub)}`,
          budget_month: month.id,
          subcategory_id: subKey(c, sub),
          ...(raw?.parent_id !== undefined && raw.category_id === undefined ? { parent_id: catKey } : { category_id: catKey }),
          name: sub,
          amount: budget === undefined ? undefined : amountText(budget, raw?.amount),
          goal_id: c.subcategoryGoals?.[sub] ? goalId(c.subcategoryGoals[sub]) : undefined,
        });
      }
    }
    for (const x of [...month.transactions].sort((a, b) => a.happenedAt.localeCompare(b.happenedAt))) {
      const raw = x.raw;
      const income = x.kind === 'income' && (raw?.record_type ? raw.record_type === 'income' : x.categoryId === INCOME_CATEGORY_ID);
      const originalKind = raw?.transaction_kind;
      const kind = income ? undefined
        : x.kind === 'income' ? (originalKind === 'refund' ? 'refund' : 'income')
        : x.amount < 0 ? 'refund'
        : originalKind === 'transfer' || originalKind === 'investment' ? originalKind
        : raw?.record_type && originalKind === undefined ? undefined : 'expense';
      const category = month.categories.find((c) => c.id === x.categoryId);
      const date = dateKey(x.happenedAt);
      // An income row without a date got one from its month; leave it out again.
      const derived = raw?.date === undefined && raw?.record_type === 'income' && date === (raw.period_start ?? month.raw?.period_start ?? `${month.id}-01`);
      const noteField = raw ? (raw.note !== undefined ? 'note' : raw.name !== undefined ? 'name' : 'note') : 'note';
      put(raw, {
        record_type: income ? 'income' : 'transaction',
        record_id: x.importId ?? x.id,
        budget_month: month.id,
        date: derived ? undefined : date,
        amount: amountText(Math.abs(x.amount), raw?.amount),
        transaction_kind: kind,
        category_id: category ? catKeys.get(category.id) : x.kind === 'income' ? raw?.category_id : undefined,
        subcategory_id: category && x.subcategory ? subKey(category, x.subcategory) : x.kind === 'income' ? raw?.subcategory_id : undefined,
        account_id: x.accountId ? accountId(x.accountId) : undefined,
        [noteField]: x.note,
      });
    }
    for (const raw of month.archive ?? []) lines.push({ ...raw });
  }
  for (const goal of goals.filter((g) => usedGoals.has(g.id))) {
    put(goal.raw, { record_type: 'goal', record_id: goal.raw?.record_id ?? `goal-${goal.id}`, goal_id: goal.raw?.goal_id ?? goal.id, name: goal.name, amount: amountText(goal.target, goal.raw?.amount), date: goal.targetDate });
  }
  for (const account of accounts.filter((a) => usedAccounts.has(a.id))) {
    put(account.raw, { record_type: 'account', record_id: account.raw?.record_id ?? `account-${account.id}`, account_id: account.raw?.account_id ?? account.id, name: account.name });
  }

  const extra = [...new Set(lines.flatMap((l) => Object.keys(l)))].filter((f) => !(YEAR_FILE_HEADER as readonly string[]).includes(f));
  const header = [...YEAR_FILE_HEADER, ...extra];
  return [header.join(','), ...lines.map((l) => header.map((f) => csvCell(l[f] ?? '')).join(','))].join('\n') + '\n';
}
