import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBudgetAppState } from '../budgetModel';
import { fundLeft, fundSpent } from '../src/logic/goals';

test('a goal works as a sinking fund: what was spent from it comes off what’s left', () => {
  const styling = {
    id: 'g1', name: 'Styling', target: 1200, saved: 1018, themeId: 'citrus' as const,
    spends: [
      { id: 's1', amount: 480.15, note: 'Massimo Dutti', date: '2026-12-02' },
      { id: 's2', amount: 192.53, note: 'Be0005', date: '2026-12-02' },
      { id: 's3', amount: 17.95, note: 'Zara', date: '2026-12-02' },
      { id: 's4', amount: 44.8, note: 'Uniqlo', date: '2026-12-02' },
      { id: 's5', amount: 250, note: 'Stylist fee', date: '2026-12-03' },
    ],
  };
  assert.equal(fundSpent(styling), 985.43);
  assert.equal(fundLeft(styling), 32.57);
  const state = normalizeBudgetAppState({ version: 5, goals: [styling], months: [] });
  assert.deepEqual(state?.goals[0].spends, styling.spends, 'payments from a fund survive saving and loading');
});

test('small amounts keep their cents, big ones are whole', async () => {
  const { currencyWhole } = await import('../budgetModel');
  assert.equal(currencyWhole(29.99, 'EUR', 'en-IE'), '€29.99');
  assert.equal(currencyWhole(1079.6, 'EUR', 'en-IE'), '€1,079.60');
  assert.equal(currencyWhole(30, 'EUR', 'en-IE'), '€30.00');
});
