import test from 'node:test';
import assert from 'node:assert/strict';
import { rowsTakeaway } from '../src/logic/takeaway';

const money = (n: number) => `€${n}`;

test('a chart says what it shows in plain words', () => {
  assert.equal(rowsTakeaway([{ name: 'Food', spent: 300, planned: 250 }, { name: 'Rent', spent: 900, planned: 900 }, { name: 'Fun', spent: 0, planned: 0 }], money),
    'You spent €1200 of €1150. Most went to Rent. Over budget: Food.');
  assert.equal(rowsTakeaway([{ name: 'March', spent: 100, planned: 200 }, { name: 'April', spent: 150, planned: 200 }], money, 'month'),
    'You spent €250 of €400. April cost the most. Nothing went over budget.');
  assert.equal(rowsTakeaway([{ name: 'A', spent: 5, planned: 0 }], money), 'You spent €5.');
  assert.equal(rowsTakeaway([], money), undefined);
});

test('saving more than planned is not going over', () => {
  assert.equal(rowsTakeaway([{ name: 'Savings & Investments', spent: 217.31, planned: 192.93 }, { name: 'Food', spent: 50, planned: 100 }], money),
    'You spent €267.31 of €292.93. Most went to Savings & Investments. Nothing went over budget.');
});
