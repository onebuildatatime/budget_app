import { appLocale } from '../logic/locale';
import { type BudgetTone, type CategoryBucket, type CurrencyCode, type LanguageCode, type ThemeId } from './types';
import { currencyLocaleMap, currencyOptions, defaultCurrencyCode, defaultLanguageCode, languageLocaleMap, languageOptions } from './constants';
import { themeCycle } from './themes';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export const toFiniteNumber = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

export const normalizeCurrencyCode = (
  value: unknown,
  fallback: CurrencyCode = defaultCurrencyCode,
): CurrencyCode =>
  typeof value === 'string' &&
  currencyOptions.some((option) => option.code === value.trim().toUpperCase())
    ? value.trim().toUpperCase()
    : fallback;

export const normalizeLanguageCode = (
  value: unknown,
  fallback: LanguageCode = defaultLanguageCode,
): LanguageCode =>
  typeof value === 'string' && languageOptions.some((option) => option.code === value.trim().toLowerCase())
    ? value.trim().toLowerCase()
    : fallback;

export const normalizeRecentCodes = (
  value: unknown,
  normalizeCode: (input: unknown) => string,
  isSupported: (code: string) => boolean,
) => {
  if (!Array.isArray(value)) {
    return [];
  }

  const uniqueCodes = new Set<string>();

  value.forEach((item) => {
    const normalized = normalizeCode(item);
    if (normalized && isSupported(normalized)) {
      uniqueCodes.add(normalized);
    }
  });

  return [...uniqueCodes].slice(0, 6);
};

export const getLocaleTag = (languageCode: LanguageCode = defaultLanguageCode) =>
  languageLocaleMap[languageCode] ?? languageCode;

export const currency = (
  value: number,
  currencyCode: CurrencyCode = defaultCurrencyCode,
  locale = appLocale(),
) => {
  // Always two decimals: amounts are shown exactly, never rounded.
  const fractionDigits = 2;

  return new Intl.NumberFormat(locale || currencyLocaleMap[currencyCode] || 'en-US', {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
};


export const createId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const getMonthId = (date: Date) => {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${month}`;
};

export const isValidMonthId = (monthId: unknown): monthId is string =>
  typeof monthId === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthId);

export const parseMonthId = (monthId: string) => {
  const [yearText, monthText] = monthId.split('-');
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;

  if (!Number.isFinite(year) || !Number.isFinite(monthIndex)) {
    return new Date();
  }

  return new Date(year, monthIndex, 1);
};

export const compareMonthIds = (left: string, right: string) =>
  parseMonthId(left).getTime() - parseMonthId(right).getTime();

export const getMonthLabel = (monthId: string, locale = getLocaleTag()) =>
  new Intl.DateTimeFormat(locale, {
    month: 'short',
    year: 'numeric',
  }).format(parseMonthId(monthId));

export const addMonths = (monthId: string, amount: number) => {
  const next = parseMonthId(monthId);
  next.setMonth(next.getMonth() + amount);
  return getMonthId(next);
};

export const getDaysInMonth = (monthId: string) => {
  const date = parseMonthId(monthId);
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
};

export const getDayOfMonth = (date: Date) => date.getDate();

export const getBudgetTone = (ratio: number): BudgetTone => {
  if (ratio > 1) {
    return 'alert';
  }

  if (ratio >= 0.8) {
    return 'warning';
  }

  return 'good';
};

export const inferThemeId = (name: string, index: number): ThemeId => {
  const normalized = name.trim().toLowerCase();

  if (/(rent|mortgage|home)/.test(normalized)) {
    return 'clay';
  }

  if (/(grocery|food|health|wellness|pharmacy)/.test(normalized)) {
    return 'citrus';
  }

  if (/(coffee|dining|restaurant|snack|fun)/.test(normalized)) {
    return 'sun';
  }

  if (/(transport|fuel|travel|car)/.test(normalized)) {
    return 'apricot';
  }

  if (/(subscription|stream|phone|tech|shopping)/.test(normalized)) {
    return 'ember';
  }

  return themeCycle[index % themeCycle.length];
};

export const inferRecurring = (name: string) =>
  /(rent|mortgage|subscription|stream|phone|insurance|gym|transport|grocer)/i.test(name);

export const inferCategoryBucket = (name: string): CategoryBucket => {
  const normalized = name.trim().toLowerCase();

  if (/(save|saving|emergency|invest|retire|deposit|debt|loan|holiday fund|vacation fund)/.test(normalized)) {
    return 'savings';
  }

  if (/(rent|mortgage|home|household|living|utilities|grocer|food|market|transport|fuel|car|doctor|health|supplement|vitamin|medicine|pharmacy|insurance|bill|phone|internet|childcare|school|cleaning|pet care)/.test(normalized)) {
    return 'needs';
  }

  return 'wants';
};

export const parseSubcategoryInput = (value: unknown) => {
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

  return [...uniqueValues].slice(0, 10);
};
