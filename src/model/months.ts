import { type BudgetAppState, type Category, type CurrencyCode, type MonthRecord, type MonthlyLimit, type Transaction } from './types';
import { defaultCurrencyCode, defaultLanguageCode } from './constants';
import { addMonths, compareMonthIds, createId, getDaysInMonth, getMonthId, parseMonthId } from './core';

export const buildIsoDateForMonth = (monthId: string, day: number) => {
  const monthDate = parseMonthId(monthId);
  const clampedDay = Math.min(Math.max(day, 1), getDaysInMonth(monthId));
  return new Date(
    monthDate.getFullYear(),
    monthDate.getMonth(),
    clampedDay,
    12,
    0,
    0,
  ).toISOString();
};

export const createEmptyMonth = (
  monthId: string,
  monthlyLimit: MonthlyLimit = '0',
  currencyCode: CurrencyCode = defaultCurrencyCode,
): MonthRecord => ({
  id: monthId,
  currencyCode,
  monthlyLimit,
  categories: [],
  transactions: [],
  updatedAt: Date.now(),
});

/**
 * A category copied into another month: same stable key (so its history lines up), but without the imported row,
 * which belongs to the month it came from.
 */
export const copiedCategory = <C extends Category>({ raw: _raw, subRaw: _subRaw, ...category }: C): Omit<C, 'raw' | 'subRaw'> => category;
/** A transaction repeated into another month is a new record, not the imported one. */
export const copiedTransaction = <T extends Transaction>({ importId: _id, raw: _raw, ...transaction }: T): Omit<T, 'importId' | 'raw'> => transaction;

/**
 * What a transaction is, for showing in lists. An imported line whose note only repeats its original category
 * ("Recurring", "Lifestyle and Flex") shows the item recorded with it instead ("Basicfit Gym Membership").
 */
export const transactionLabel = (tx: Pick<Transaction, 'note' | 'raw'>): string => {
  const note = (tx.note ?? '').trim();
  const raw = tx.raw;
  if (!raw) return note;
  const same = (a?: string) => !!a && a.trim().toLowerCase() === note.toLowerCase();
  if (!note || same(raw.original_category)) return (raw.original_subcategory || raw.original_description || note).trim();
  return note;
};

export const createInitialBudgetState = (referenceDate = new Date()): BudgetAppState => {
  const monthId = getMonthId(referenceDate);

  return {
    version: 5,
    activeMonthId: monthId,
    months: [createEmptyMonth(monthId)],
    accounts: [],
    goals: [],
    preferences: {
      appThemeId: 'emerald',
      cloudBackupEnabled: false,
      currencyCode: defaultCurrencyCode,
      languageCode: defaultLanguageCode,
      recentCurrencyCodes: [],
      recentLanguageCodes: [],
    },
    updatedAt: Date.now(),
  };
};

const copyRecurringTransaction = (
  transaction: Transaction,
  sourceMonthId: string,
  targetMonthId: string,
  categoryIdMap: Map<string, string>,
): Transaction | null => {
  const nextCategoryId = categoryIdMap.get(transaction.categoryId);

  if (!nextCategoryId) {
    return null;
  }

  const originalDate = new Date(transaction.happenedAt);

  return {
    ...copiedTransaction(transaction),
    id: createId('txn'),
    categoryId: nextCategoryId,
    happenedAt: buildIsoDateForMonth(targetMonthId, originalDate.getDate()),
  };
};

export const rollMonthForward = (sourceMonth: MonthRecord, targetMonthId: string): MonthRecord => {
  const recurringCategories = sourceMonth.categories.filter((category) => category.recurring);
  const categoryIdMap = new Map<string, string>();

  const categories = recurringCategories.map((category) => {
    const nextCategory = {
      ...copiedCategory(category),
      id: createId('cat'),
    };

    categoryIdMap.set(category.id, nextCategory.id);
    return nextCategory;
  });

  const transactions = sourceMonth.transactions
    .filter((transaction) => transaction.kind !== 'income' && transaction.recurring)
    .map((transaction) =>
      copyRecurringTransaction(transaction, sourceMonth.id, targetMonthId, categoryIdMap),
    )
    .filter((transaction): transaction is Transaction => transaction !== null);

  return {
    id: targetMonthId,
    currencyCode: sourceMonth.currencyCode,
    monthlyLimit: sourceMonth.monthlyLimit,
    categories,
    transactions,
    updatedAt: Date.now(),
  };
};

export const ensureCurrentMonth = (
  inputState: BudgetAppState,
  referenceDate = new Date(),
): BudgetAppState => {
  const currentMonthId = getMonthId(referenceDate);
  const months = [...inputState.months].sort((left, right) => compareMonthIds(left.id, right.id));

  if (months.length === 0) {
    const starter = createEmptyMonth(currentMonthId, '0', inputState.preferences.currencyCode);

    return {
      ...inputState,
      activeMonthId: currentMonthId,
      months: [starter],
      updatedAt: Date.now(),
    };
  }

  if (!months.some((month) => month.id === currentMonthId)) {
    let previousMonth = months
      .filter((month) => compareMonthIds(month.id, currentMonthId) < 0)
      .at(-1);

    if (!previousMonth) {
      months.push(createEmptyMonth(currentMonthId, '0', inputState.preferences.currencyCode));
    } else {
      let cursor: MonthRecord = previousMonth;

      while (compareMonthIds(cursor.id, currentMonthId) < 0) {
        const nextMonthId = addMonths(cursor.id, 1);
        const existingMonth = months.find((month) => month.id === nextMonthId);
        const nextMonth: MonthRecord = existingMonth ?? rollMonthForward(cursor, nextMonthId);

        if (!existingMonth) {
          months.push(nextMonth);
        }

        cursor = nextMonth;
      }
    }
  }

  return {
    ...inputState,
    activeMonthId: months.some((month) => month.id === inputState.activeMonthId)
      ? inputState.activeMonthId
      : currentMonthId,
    months: months.sort((left, right) => compareMonthIds(right.id, left.id)),
    updatedAt: inputState.updatedAt || Date.now(),
  };
};
