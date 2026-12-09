import { type Category, type CategorySummary, type MonthRecord, type Transaction } from './types';
import { getBudgetTone, getDayOfMonth, getDaysInMonth, getMonthId } from './core';

export const sortTransactions = (transactions: Transaction[], sortBy: 'recent' | 'highest') => {
  const nextTransactions = [...transactions];

  if (sortBy === 'highest') {
    return nextTransactions.sort((left, right) => right.amount - left.amount);
  }

  return nextTransactions.sort(
    (left, right) => new Date(right.happenedAt).getTime() - new Date(left.happenedAt).getTime(),
  );
};

const getWeekBucket = (date: Date) => {
  const day = date.getDate();

  if (day <= 7) {
    return 0;
  }

  if (day <= 14) {
    return 1;
  }

  if (day <= 21) {
    return 2;
  }

  return 3;
};

export const getCategorySummaries = (month: MonthRecord): CategorySummary[] =>
  month.categories.map((category) => {
    const transactions = month.transactions.filter(
      (transaction) => transaction.categoryId === category.id,
    );
    const spent = transactions.reduce((sum, transaction) => sum + transaction.amount, 0);
    const left = category.planned - spent;
    const ratio = category.planned > 0 ? spent / category.planned : 0;
    const thisWeek = transactions
      .filter((transaction) => getWeekBucket(new Date(transaction.happenedAt)) === 3)
      .reduce((sum, transaction) => sum + transaction.amount, 0);

    return {
      category,
      spent,
      left,
      ratio,
      tone: getBudgetTone(ratio),
      thisWeek,
      transactions,
    };
  });

export const getTotalPlanned = (month: MonthRecord) =>
  month.categories.reduce((sum, category) => sum + category.planned, 0);

export const getTotalSpent = (month: MonthRecord) =>
  month.transactions
    .filter((transaction) => transaction.kind !== 'income')
    .reduce((sum, transaction) => sum + transaction.amount, 0);

export const getTotalIncome = (month: MonthRecord) =>
  month.transactions
    .filter((transaction) => transaction.kind === 'income')
    .reduce((sum, transaction) => sum + transaction.amount, 0);

export const getProjectedCategorySpend = (
  month: MonthRecord,
  category: Category,
  referenceDate = new Date(),
) => {
  const transactions = month.transactions.filter((transaction) => transaction.categoryId === category.id);
  const spent = transactions.reduce((sum, transaction) => sum + transaction.amount, 0);
  const currentMonthId = getMonthId(referenceDate);

  if (month.id !== currentMonthId) {
    return spent;
  }

  const elapsedDays = Math.max(getDayOfMonth(referenceDate), 1);
  const recurringSpent = transactions
    .filter((transaction) => transaction.recurring)
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const variableSpent = transactions
    .filter((transaction) => !transaction.recurring)
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const variableProjectedSpend =
    elapsedDays > 0 ? (variableSpent / elapsedDays) * getDaysInMonth(month.id) : 0;
  const recurringBaseline = category.recurring ? category.planned : 0;

  return Math.max(spent, recurringBaseline, recurringSpent + variableProjectedSpend);
};

export const getProjectedSpend = (month: MonthRecord, referenceDate = new Date()) => {
  const currentMonthId = getMonthId(referenceDate);
  const totalSpent = getTotalSpent(month);

  if (month.id !== currentMonthId) {
    return totalSpent;
  }

  return month.categories.reduce(
    (sum, category) => sum + getProjectedCategorySpend(month, category, referenceDate),
    0,
  );
};
