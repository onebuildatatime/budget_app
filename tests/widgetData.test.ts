import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord } from '../budgetModel';
import type { BudgetBook } from '../src/logic/books';
import { widgetSnapshot } from '../src/logic/widgetData';

const words = { left: (a: string) => `${a} left`, over: (a: string) => `${a} over`, of: (a: string) => `of ${a}`, days: (n: number) => `${n} days left`, lastDay: 'Last day' };
const month = (spent: number): MonthRecord => ({
  ...createEmptyMonth('2026-12', '0', 'EUR'),
  categories: [{ id: 'a', name: 'Food', planned: 1000, subcategories: [], bucket: 'needs', themeId: 'citrus', recurring: false } as Category],
  transactions: [{ id: 't', kind: 'expense', categoryId: 'a', amount: spent, note: '', happenedAt: '2026-12-05T12:00:00.000Z', recurring: false }],
});
const book = (m: MonthRecord, kind: 'monthly' | 'trip' = 'monthly') => ({ id: kind, name: kind, kind, currencyCode: 'EUR', months: [m] }) as unknown as BudgetBook;

test('the widget shows this month of the monthly budget', () => {
  const s = widgetSnapshot([book(month(400), 'trip'), book(month(250))], words, 'en-GB', new Date(2026, 11, 17, 10));
  assert.ok(s);
  assert.match(s.left, /750.*left/);
  assert.match(s.detail, /of .*1,000/);
  assert.equal(s.caption, '15 days left');
  assert.equal(s.ratio, 0.25);
  const over = widgetSnapshot([book(month(1200))], words, 'en-GB', new Date(2026, 11, 31, 10))!;
  assert.match(over.left, /200.*over/);
  assert.deepEqual([over.over, over.ratio, over.caption], [true, 1, 'Last day']);
  assert.equal(widgetSnapshot([book(month(1))], words, 'en-GB', new Date(2027, 0, 2)), null, 'no plan for January yet');
});
