/**
 * The budget data model: types, themes, month helpers, loading saved data and totals. Each part lives in
 * src/model/; this file keeps the one place every screen imports it from.
 */
export type { AppPreferences, AppTheme, AppThemeId, BankAccount, BankAccountKind, BudgetAppState, BudgetTone, Category, CategoryBucket, CategorySummary, CurrencyCode, FundSpend, Goal, ImportRaw, LanguageCode, MonthRecord, MonthlyLimit, ThemeId, Transaction, TransactionKind } from './src/model/types';
export { INCOME_CATEGORY_ID, LOCAL_STORAGE_KEY, UNCATEGORIZED_CATEGORY_ID, bankAccountKindMeta, bankAccountKindOrder, categoryBucketMeta, categoryBucketOrder, currencyOptions, defaultCurrencyCode, defaultLanguageCode, featuredCurrencyCodes, languageOptions } from './src/model/constants';
export { appThemeOrder, appThemes, categoryThemes, themeCycle } from './src/model/themes';
export { addMonths, compareMonthIds, createId, currency, getBudgetTone, getDayOfMonth, getDaysInMonth, getLocaleTag, getMonthId, getMonthLabel, inferCategoryBucket, inferRecurring, inferThemeId, isValidMonthId, normalizeCurrencyCode, normalizeLanguageCode, parseMonthId, parseSubcategoryInput } from './src/model/core';
export { migrateLegacyDashboardState, normalizeBankAccountKind, normalizeBankAccountKinds, normalizeBudgetAppState, parseBankAccountCustomKinds } from './src/model/normalize';
export { buildIsoDateForMonth, copiedCategory, copiedTransaction, createEmptyMonth, createInitialBudgetState, ensureCurrentMonth, rollMonthForward, transactionLabel } from './src/model/months';
export { getCategorySummaries, getProjectedCategorySpend, getProjectedSpend, getTotalIncome, getTotalPlanned, getTotalSpent, sortTransactions } from './src/model/totals';
