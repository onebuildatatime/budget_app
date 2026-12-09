import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Goal, type MonthRecord, type Transaction } from '../budgetModel';
import type { BudgetBook } from '../src/logic/books';
import { goalLeft, tripsPaidFrom } from '../src/logic/tripFund';

const tx = (id: string, amount: number, kind: 'expense' | 'income' = 'expense'): Transaction => ({ id, kind, categoryId: 'c', amount, note: '', happenedAt: '2027-07-02T12:00:00.000Z', recurring: false });
const month = (transactions: Transaction[]): MonthRecord => ({ ...createEmptyMonth('2027-07', '0', 'EUR'), transactions });
const goal = { id: 'g', name: 'Summer Trip', target: 1000, saved: 800, spends: [{ id: 's', amount: 50, note: 'Train', date: '2027-06-01' }] } as unknown as Goal;

test("a trip paid from a goal takes its spending out of the goal's money", () => {
  const books: BudgetBook[] = [
    { id: 'home', name: 'Personal', currencyCode: 'EUR', months: [], kind: 'monthly' },
    { id: 'trip', name: 'Lisbon', currencyCode: 'EUR', months: [month([tx('a', 120), tx('b', 30), tx('r', -10), tx('i', 999, 'income')])], kind: 'trip', goalId: 'g' },
    { id: 'other', name: 'Japan', currencyCode: 'JPY', months: [month([tx('c', 10000)])], kind: 'trip', goalId: 'g', conversion: { currencyCode: 'EUR', rate: 0.006 } },
    { id: 'free', name: 'Rome', currencyCode: 'EUR', months: [month([tx('d', 500)])], kind: 'trip' },
  ];
  assert.deepEqual(tripsPaidFrom('g', books), [{ id: 'trip', name: 'Lisbon', spent: 140 }, { id: 'other', name: 'Japan', spent: 60 }], 'refunds come off, income does not count, yen are converted');
  assert.equal(goalLeft(goal, books), 800 - 50 - 140 - 60);
});
