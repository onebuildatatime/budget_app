import { type AppPreferences, type AppThemeId, type BankAccount, type BankAccountKind, type BudgetAppState, type Category, type CategoryBucket, type CurrencyCode, type FundSpend, type Goal, type ImportRaw, type MonthRecord, type ThemeId, type Transaction, type TransactionKind } from './types';
import { INCOME_CATEGORY_ID, UNCATEGORIZED_CATEGORY_ID, bankAccountKindOrder, categoryBucketOrder, currencyOptions, defaultCurrencyCode, defaultLanguageCode, languageOptions } from './constants';
import { appThemeOrder, themeCycle } from './themes';
import { createId, getMonthId, inferCategoryBucket, inferRecurring, inferThemeId, isRecord, isValidMonthId, normalizeCurrencyCode, normalizeLanguageCode, normalizeRecentCodes, parseSubcategoryInput, toFiniteNumber } from './core';
import { buildIsoDateForMonth, ensureCurrentMonth } from './months';

type LegacyBudget = {
  id: string;
  name: string;
  planned: number;
  spent: number;
  themeId?: string;
};

type LegacyDashboardState = {
  monthlyLimit?: string;
  budgets?: LegacyBudget[];
  updatedAt?: number;
};

type VersionTwoBudgetAppState = {
  version: 2;
  activeMonthId?: unknown;
  months?: unknown;
  goals?: unknown;
  preferences?: unknown;
  updatedAt?: unknown;
};

type VersionThreeBudgetAppState = {
  version: 3;
  activeMonthId?: unknown;
  months?: unknown;
  goals?: unknown;
  preferences?: unknown;
  updatedAt?: unknown;
};

const normalizeThemeId = (value: unknown, fallback: ThemeId): ThemeId =>
  typeof value === 'string' && themeCycle.includes(value as ThemeId) ? (value as ThemeId) : fallback;

const normalizeAppThemeId = (value: unknown, fallback: AppThemeId = 'emerald'): AppThemeId =>
  typeof value === 'string' && appThemeOrder.includes(value as AppThemeId)
    ? (value as AppThemeId)
    : fallback;

export const normalizeBankAccountKind = (
  value: unknown,
  fallback: BankAccountKind = 'spending',
): BankAccountKind =>
  typeof value === 'string' && bankAccountKindOrder.includes(value as BankAccountKind)
    ? (value as BankAccountKind)
    : fallback;

export const normalizeBankAccountKinds = (
  value: unknown,
  fallback: BankAccountKind[] = ['spending'],
) => {
  const rawValues = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,\n;|/]+/)
      : [];
  const uniqueValues = new Set<BankAccountKind>();

  rawValues.forEach((item) => {
    const normalized = normalizeBankAccountKind(item, '' as BankAccountKind);
    if (normalized && bankAccountKindOrder.includes(normalized)) {
      uniqueValues.add(normalized);
    }
  });

  if (uniqueValues.size > 0) {
    return bankAccountKindOrder.filter((kind) => uniqueValues.has(kind));
  }

  return fallback;
};

export const parseBankAccountCustomKinds = (value: unknown) => {
  const rawValues = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,\n;|/]+/)
      : [];
  const uniqueValues = new Set<string>();

  rawValues.forEach((item) => {
    if (typeof item !== 'string') {
      return;
    }

    const normalized = item.replace(/\s+/g, ' ').trim();
    if (normalized) {
      uniqueValues.add(normalized);
    }
  });

  return [...uniqueValues].slice(0, 8);
};

const normalizePreferences = (value: unknown): AppPreferences => {
  if (!isRecord(value)) {
    return {
      appThemeId: 'emerald',
      cloudBackupEnabled: false,
      currencyCode: defaultCurrencyCode,
      languageCode: defaultLanguageCode,
      recentCurrencyCodes: [],
      recentLanguageCodes: [],
    };
  }

  return {
    appThemeId: normalizeAppThemeId(value.appThemeId),
    cloudBackupEnabled: typeof value.cloudBackupEnabled === 'boolean' ? value.cloudBackupEnabled : false,
    currencyCode: normalizeCurrencyCode(value.currencyCode),
    languageCode: normalizeLanguageCode(value.languageCode),
    recentCurrencyCodes: normalizeRecentCodes(
      value.recentCurrencyCodes,
      (item) => normalizeCurrencyCode(item, ''),
      (code) => currencyOptions.some((option) => option.code === code),
    ),
    recentLanguageCodes: normalizeRecentCodes(
      value.recentLanguageCodes,
      (item) => normalizeLanguageCode(item, ''),
      (code) => languageOptions.some((option) => option.code === code),
    ),
  };
};

const normalizeBankAccount = (value: unknown, index: number): BankAccount | null => {
  if (!isRecord(value)) {
    return null;
  }

  const name = typeof value.name === 'string' ? value.name.trim() : '';
  const customKinds = parseBankAccountCustomKinds(value.customKinds ?? value.customTags ?? value.tags);

  if (!name) {
    return null;
  }

  return {
    id: typeof value.id === 'string' && value.id ? value.id : createId(`acct-${index}`),
    name,
    kinds: normalizeBankAccountKinds(
      value.kinds ?? value.kind,
      customKinds.length > 0 ? [] : [normalizeBankAccountKind(value.kind)],
    ),
    customKinds,
  };
};

const normalizeCategory = (value: unknown, index: number): Category | null => {
  if (!isRecord(value)) {
    return null;
  }

  const name = typeof value.name === 'string' ? value.name.trim() : '';
  const planned = toFiniteNumber(value.planned);

  if (!name || planned <= 0) {
    return null;
  }

  const subcategories = parseSubcategoryInput(value.subcategories);
  const rawSubcategoryBudgets = isRecord(value.subcategoryBudgets) ? value.subcategoryBudgets : {};
  const subcategoryBudgets = Object.fromEntries(
    subcategories.flatMap((subcategory) => {
      const amount = toFiniteNumber(rawSubcategoryBudgets[subcategory]);
      return amount > 0 ? [[subcategory, amount]] : [];
    }),
  );

  return {
    id: typeof value.id === 'string' && value.id ? value.id : createId('cat'),
    name,
    planned,
    subcategories,
    subcategoryBudgets,
    bucket:
      typeof value.bucket === 'string' &&
      categoryBucketOrder.includes(value.bucket as CategoryBucket)
        ? (value.bucket as CategoryBucket)
        : inferCategoryBucket(name),
    themeId: normalizeThemeId(value.themeId, inferThemeId(name, index)),
    recurring:
      typeof value.recurring === 'boolean' ? value.recurring : inferRecurring(name),
  };
};

const normalizeTransaction = (value: unknown): Transaction | null => {
  if (!isRecord(value)) {
    return null;
  }

  const kind: TransactionKind = value.kind === 'income' ? 'income' : 'expense';
  const categoryId =
    kind === 'income'
      ? INCOME_CATEGORY_ID
      : typeof value.categoryId === 'string'
        ? value.categoryId
        : '';
  const amount = toFiniteNumber(value.amount);
  const happenedAt = typeof value.happenedAt === 'string' ? value.happenedAt : '';

  if (
    !categoryId ||
    amount === 0 ||
    (kind === 'income' && amount < 0) ||
    !happenedAt ||
    Number.isNaN(new Date(happenedAt).getTime())
  ) {
    return null;
  }

  return {
    id: typeof value.id === 'string' && value.id ? value.id : createId('txn'),
    kind,
    categoryId,
    subcategory:
      typeof value.subcategory === 'string' && value.subcategory.trim()
        ? value.subcategory.trim()
        : undefined,
    accountId: typeof value.accountId === 'string' && value.accountId ? value.accountId : undefined,
    amount,
    note: typeof value.note === 'string' ? value.note : '',
    happenedAt,
    recurring: typeof value.recurring === 'boolean' ? value.recurring : false,
    ...(typeof value.repaidAt === 'string' && value.repaidAt ? { repaidAt: value.repaidAt } : {}),
  };
};

const normalizeGoal = (value: unknown, index: number): Goal | null => {
  if (!isRecord(value)) {
    return null;
  }

  const name = typeof value.name === 'string' ? value.name.trim() : '';
  const target = toFiniteNumber(value.target);
  const saved = toFiniteNumber(value.saved);

  if (!name || target <= 0 || saved < 0) {
    return null;
  }

  return {
    id: typeof value.id === 'string' && value.id ? value.id : createId('goal'),
    name,
    target,
    saved,
    themeId: normalizeThemeId(value.themeId, themeCycle[index % themeCycle.length]),
    ...(typeof value.targetDate === 'string' ? { targetDate: value.targetDate } : {}),
    ...(isRecord(value.raw) ? { raw: value.raw as ImportRaw } : {}),
    ...(Array.isArray(value.spends) ? { spends: normalizeFundSpends(value.spends) } : {}),
  };
};

const normalizeFundSpends = (values: unknown[]): FundSpend[] =>
  values.flatMap((v) => {
    if (!isRecord(v)) return [];
    const amount = toFiniteNumber(v.amount);
    if (amount <= 0 || typeof v.date !== 'string') return [];
    return [{ id: typeof v.id === 'string' && v.id ? v.id : createId('spend'), amount, note: typeof v.note === 'string' ? v.note : '', date: v.date }];
  });

const normalizeMonthRecord = (
  value: unknown,
  fallbackCurrencyCode: CurrencyCode = defaultCurrencyCode,
): MonthRecord | null => {
  if (!isRecord(value) || !isValidMonthId(value.id) || typeof value.monthlyLimit !== 'string') {
    return null;
  }

  const categories = Array.isArray(value.categories)
    ? value.categories
        .map((item, index) => normalizeCategory(item, index))
        .filter((item): item is Category => item !== null)
    : [];

  const categoryIds = new Set(categories.map((category) => category.id));
  const transactions = Array.isArray(value.transactions)
    ? value.transactions
        .map((item) => normalizeTransaction(item))
        .filter(
          (item): item is Transaction =>
            item !== null &&
            (item.kind === 'income' ||
              item.categoryId === UNCATEGORIZED_CATEGORY_ID ||
              categoryIds.has(item.categoryId)),
        )
    : [];

  const monthlyLimit = Number(value.monthlyLimit);

  return {
    id: value.id,
    currencyCode: normalizeCurrencyCode(value.currencyCode, fallbackCurrencyCode),
    monthlyLimit:
      Number.isFinite(monthlyLimit) && monthlyLimit >= 0 ? value.monthlyLimit.trim() || '0' : '0',
    categories,
    transactions,
    updatedAt: toFiniteNumber(value.updatedAt, Date.now()),
  };
};

export const migrateLegacyDashboardState = (
  value: unknown,
  referenceDate = new Date(),
): BudgetAppState | null => {
  if (!isRecord(value)) {
    return null;
  }

  const legacy = value as LegacyDashboardState;

  if (!Array.isArray(legacy.budgets)) {
    return null;
  }

  const monthId = getMonthId(referenceDate);
  const categories = legacy.budgets
    .map((budget, index) =>
      normalizeCategory(
        {
          id: budget.id || createId('cat'),
          name: budget.name,
          planned: budget.planned,
          themeId: budget.themeId,
          recurring: inferRecurring(budget.name),
        },
        index,
      ),
    )
    .filter((category): category is Category => category !== null);

  const transactions = legacy.budgets
    .filter((budget) => toFiniteNumber(budget.spent) > 0)
    .map((budget) => {
      const matchingCategory = categories.find((category) => category.name === budget.name);

      if (!matchingCategory) {
        return null;
      }

      return {
        id: createId('txn'),
        categoryId: matchingCategory.id,
        amount: toFiniteNumber(budget.spent),
        note: 'Imported balance',
        happenedAt: buildIsoDateForMonth(monthId, 14),
        recurring: false,
      };
    })
    .filter((transaction): transaction is Transaction => transaction !== null);

  return {
    version: 5,
    activeMonthId: monthId,
    months: [
      {
        id: monthId,
        currencyCode: defaultCurrencyCode,
        monthlyLimit: typeof legacy.monthlyLimit === 'string' ? legacy.monthlyLimit : '1500',
        categories,
        transactions,
        updatedAt: toFiniteNumber(legacy.updatedAt, Date.now()),
      },
    ],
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
    updatedAt: toFiniteNumber(legacy.updatedAt, Date.now()),
  };
};

export const normalizeBudgetAppState = (
  value: unknown,
  referenceDate = new Date(),
): BudgetAppState | null => {
  if (!isRecord(value)) {
    return migrateLegacyDashboardState(value, referenceDate);
  }

  if (value.version !== 2 && value.version !== 3 && value.version !== 4 && value.version !== 5) {
    return migrateLegacyDashboardState(value, referenceDate);
  }

  const preferences =
    value.version === 3 || value.version === 4 || value.version === 5
      ? normalizePreferences(value.preferences)
      : normalizePreferences((value as VersionTwoBudgetAppState | VersionThreeBudgetAppState).preferences);

  const months = Array.isArray(value.months)
    ? value.months
        .map((month) => normalizeMonthRecord(month, preferences.currencyCode))
        .filter((month): month is MonthRecord => month !== null)
    : [];

  const goals = Array.isArray(value.goals)
    ? value.goals
        .map((goal, index) => normalizeGoal(goal, index))
        .filter((goal): goal is Goal => goal !== null)
    : [];

  const accounts = Array.isArray(value.accounts)
    ? value.accounts
        .map((account, index) => normalizeBankAccount(account, index))
        .filter((account): account is BankAccount => account !== null)
    : [];

  const state: BudgetAppState = {
    version: 5,
    activeMonthId: typeof value.activeMonthId === 'string' ? value.activeMonthId : getMonthId(referenceDate),
    months,
    accounts,
    goals,
    preferences,
    updatedAt: toFiniteNumber(value.updatedAt, Date.now()),
  };

  return ensureCurrentMonth(state, referenceDate);
};
