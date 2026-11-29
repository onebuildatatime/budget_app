import type { AppPreferences, BankAccount, Goal, MonthRecord } from '../../budgetModel';
import { appThemes, bankAccountKindMeta, categoryBucketMeta, categoryThemes, INCOME_CATEGORY_ID, isValidMonthId } from '../../budgetModel';
import { materializeBooks, type BooksState, type BudgetBook } from './books';
import { t } from '../i18n';
import { toDateKey } from './period';

export const BACKUP_APP_ID = 'budget-buddy';
export const BACKUP_VERSION = 1;

export type BackupData = {
  budgets: BudgetBook[];
  activeBudgetId: string;
  accounts: BankAccount[];
  goals: Goal[];
  preferences: AppPreferences;
};

export type BackupFile = { app: typeof BACKUP_APP_ID; version: number; exportedAt: string; data: BackupData };

type FullState = BooksState & { accounts: BankAccount[]; goals: Goal[] };

export function buildBackup(state: FullState, now = new Date()): BackupFile {
  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    data: {
      budgets: materializeBooks(state),
      activeBudgetId: state.activeBudgetId,
      accounts: state.accounts,
      goals: state.goals,
      preferences: state.preferences,
    },
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isNonEmptyString = (v: unknown): v is string => isString(v) && v.trim().length > 0;
const isNonNegativeNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);
const hasKey = (object: object, key: unknown) => isString(key) && Object.prototype.hasOwnProperty.call(object, key);
const hasUniqueIds = (items: unknown[]) => {
  const ids = items.map((item) => isObject(item) ? item.id : null);
  return ids.every(isNonEmptyString) && new Set(ids).size === ids.length;
};

const isCategory = (value: unknown) => isObject(value) && isNonEmptyString(value.id) &&
  isString(value.name) && isNonNegativeNumber(value.planned) && isStringArray(value.subcategories) &&
  hasKey(categoryThemes, value.themeId) && hasKey(categoryBucketMeta, value.bucket);

const isTransaction = (value: unknown) => isObject(value) && isNonEmptyString(value.id) &&
  isNonEmptyString(value.categoryId) && isNonNegativeNumber(value.amount) &&
  isString(value.note) && isString(value.happenedAt) && Number.isFinite(Date.parse(value.happenedAt)) &&
  (value.kind === undefined || value.kind === 'income' || value.kind === 'expense');

const isMonth = (m: unknown): m is MonthRecord =>
  isObject(m) &&
  isValidMonthId(m.id) && isNonEmptyString(m.currencyCode) && isString(m.monthlyLimit) && isNonNegativeNumber(Number(m.monthlyLimit)) &&
  isNonNegativeNumber(m.updatedAt) && Array.isArray(m.categories) && m.categories.every(isCategory) &&
  hasUniqueIds(m.categories) && Array.isArray(m.transactions) && m.transactions.every(isTransaction) && hasUniqueIds(m.transactions);

/** Validates a backup file's text. Throws an Error with a user-facing message when it isn't usable. */
export function parseBackup(text: string): BackupData {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(t("This file isn't a Budget Buddy backup (it's not valid JSON)."));
  }
  if (!isObject(json) || json.app !== BACKUP_APP_ID || !isObject(json.data)) {
    throw new Error(t("This file isn't a Budget Buddy backup."));
  }
  if (typeof json.version !== 'number' || json.version > BACKUP_VERSION) {
    throw new Error(t('This backup was made by a newer version of the app. Update the app and try again.'));
  }
  const data = json.data;
  const budgets = data.budgets;
  if (
    !Array.isArray(budgets) ||
    budgets.length === 0 ||
    !budgets.every(
      (b) => isObject(b) && isNonEmptyString(b.id) && isString(b.name) && isNonEmptyString(b.currencyCode) && Array.isArray(b.months) && b.months.every(isMonth) && hasUniqueIds(b.months),
    ) || !hasUniqueIds(budgets)
  ) {
    throw new Error(t('This backup is damaged: its budgets could not be read.'));
  }
  if (!Array.isArray(data.accounts) || !hasUniqueIds(data.accounts) || !data.accounts.every((a) => isObject(a) && isString(a.name) && isStringArray(a.kinds) && a.kinds.every((kind) => hasKey(bankAccountKindMeta, kind)) && isStringArray(a.customKinds)) ||
      !Array.isArray(data.goals) || !hasUniqueIds(data.goals) || !data.goals.every((g) => isObject(g) && isString(g.name) && isNonNegativeNumber(g.target) && isNonNegativeNumber(g.saved) && hasKey(categoryThemes, g.themeId) && (g.targetDate === undefined || (isString(g.targetDate) && /^\d{4}-\d{2}-\d{2}$/.test(g.targetDate)))) ||
      !isObject(data.preferences) || !isNonEmptyString(data.preferences.currencyCode) || !hasKey(appThemes, data.preferences.appThemeId)) {
    throw new Error(t('This backup is damaged: accounts, goals or settings are missing.'));
  }
  const activeBudgetId =
    typeof data.activeBudgetId === 'string' && budgets.some((b) => b.id === data.activeBudgetId)
      ? data.activeBudgetId
      : (budgets[0] as BudgetBook).id;
  return {
    budgets: budgets as BudgetBook[],
    activeBudgetId,
    accounts: data.accounts as BankAccount[],
    goals: data.goals as Goal[],
    preferences: data.preferences as AppPreferences,
  };
}

const csvCell = (value: string | number) => {
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Every transaction in every budget, one row each, for spreadsheets. */
export function transactionsCsv(books: BudgetBook[], accounts: BankAccount[]): string {
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  const rows: (string | number)[][] = [
    ['Date', 'Budget', 'Month', 'Type', 'Category', 'Subcategory', 'Account', 'Amount', 'Currency', 'Note', 'Repeats monthly'],
  ];
  for (const book of books) {
    for (const month of book.months) {
      const categories = new Map(month.categories.map((c) => [c.id, c.name]));
      const sorted = [...month.transactions].sort((a, b) => a.happenedAt.localeCompare(b.happenedAt));
      for (const t of sorted) {
        const income = t.kind === 'income' || t.categoryId === INCOME_CATEGORY_ID;
        rows.push([
          toDateKey(new Date(t.happenedAt)),
          book.name,
          month.id,
          income ? 'Income' : 'Expense',
          income ? '' : (categories.get(t.categoryId) ?? 'Uncategorised'),
          t.subcategory ?? '',
          (t.accountId && accountNames.get(t.accountId)) || '',
          income ? t.amount : -t.amount,
          book.currencyCode,
          t.note ?? '',
          t.recurring ? 'yes' : '',
        ]);
      }
    }
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}
