import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRebalance, foldSuggestion, rebalance } from '../src/logic/rebalance';
import type { Category, MonthRecord } from '../budgetModel';

const cat = (id: string, name: string, planned: number, extra: Partial<Category> = {}): Category => ({ id, name, planned, subcategories: [], bucket: 'wants', themeId: 'citrus', recurring: false, ...extra });
const tx = (id: string, categoryId: string, amount: number, monthId: string) => ({ id, categoryId, amount, note: '', happenedAt: `${monthId}-10T12:00:00`, recurring: false });
const month = (id: string, categories: Category[], spent: Record<string, number>): MonthRecord => ({
  id,
  currencyCode: 'EUR',
  monthlyLimit: '0',
  updatedAt: 0,
  categories,
  transactions: Object.entries(spent).filter(([, v]) => v > 0).map(([c, v]) => tx(`${id}-${c}`, c, v, id)),
});

const plan = () => [cat('t', 'Travel', 200), cat('g', 'Groceries', 600), cat('s', 'Savings', 300, { bucket: 'savings' }), cat('r', 'Rent', 1000, { bucket: 'needs' })];
const history = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'].map((id) => month(id, plan(), { t: 400, g: 420, s: 0, r: 1000 }));

test('rebalance moves money from what is always under to what is always over', () => {
  const months = [...history, month('2026-12', plan(), {})];
  const r = rebalance(months, '2026-12')!;
  assert.ok(r);
  assert.deepEqual(r.raise.map((m) => [m.name, m.to]), [['Travel', 335]]);
  // Groceries keep a 10% cushion over their usual €420.
  assert.deepEqual(r.lower.map((m) => [m.name, m.to]), [['Groceries', 465]]);
  assert.equal(r.short, 65, 'Travel usually needs €200 more; €135 could be found');
  assert.ok(!r.lower.some((m) => m.name === 'Savings'), 'savings are never taken from');
  const total = (m: MonthRecord) => m.categories.reduce((s, c) => s + c.planned, 0);
  const after = applyRebalance(months, '2026-12', r);
  assert.equal(total(after.at(-1)!), total(months.at(-1)!), 'the total stays the same');
});

test('rebalance says what is still short and changes months planned ahead too', () => {
  const tight = () => [cat('t', 'Travel', 200), cat('g', 'Groceries', 480), cat('r', 'Rent', 1000, { bucket: 'needs' })];
  const past = history.map((m) => ({ ...m, categories: tight() }));
  const months = [...past, month('2026-12', tight(), {}), month('2027-01', tight(), {})];
  const r = rebalance(months, '2026-12')!;
  assert.equal(r.raise[0].to, 215, 'only the €15 Groceries can spare');
  assert.equal(r.short, 185);
  const after = applyRebalance(months, '2026-12', r);
  assert.equal(after.find((m) => m.id === '2027-01')!.categories[0].planned, 215);
  assert.equal(after.find((m) => m.id === '2026-11')!.categories[0].planned, 200, 'the past is left alone');
});

test('a plan that is always short is named even when nothing can give', () => {
  const full = () => [cat('t', 'Travel', 200), cat('r', 'Rent', 1000, { bucket: 'needs' })];
  const months = [...history.map((m) => ({ ...m, categories: full() })), month('2026-12', full(), {})];
  const r = rebalance(months, '2026-12')!;
  assert.deepEqual(r.raise, []);
  assert.deepEqual(r.unmet, [{ name: 'Travel', usual: 400, by: 200 }]);
});

test('nothing to rebalance without enough history', () => {
  assert.equal(rebalance([...history.slice(0, 2), month('2026-12', plan(), {})], '2026-12'), null);
});

test('a rarely used category is suggested to fold into its closest match', () => {
  const cats = () => [cat('t', 'Travel', 300, { subcategories: ['Flights', 'Concerts'] }), cat('e', 'Events', 50, { subcategories: ['Concerts'] }), cat('g', 'Groceries', 400), cat('h', 'Health', 100), cat('x', 'Fun', 80)];
  const ids = Array.from({ length: 8 }, (_, i) => `2026-${String(i + 4).padStart(2, '0')}`);
  const months = ids.map((id, i) => month(id, cats(), { t: 100, g: 300, h: 50, x: 40, e: i < 2 ? 60 : 0 }));
  const f = foldSuggestion(months, '2026-11')!;
  assert.equal(f.drop.name, 'Events');
  assert.equal(f.into.name, 'Travel');
  assert.equal(f.used, 2);
  assert.equal(foldSuggestion(months, '2026-11', [f.key]), null, 'a declined suggestion is not made again');
});
