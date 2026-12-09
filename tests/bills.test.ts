import test from 'node:test';
import assert from 'node:assert/strict';
import { isBillsCategory } from '../src/logic/bills';

test('bills categories are known by name or by repeating', () => {
  assert.ok(isBillsCategory({ name: 'Fixed and Recurring', recurring: false }));
  assert.ok(isBillsCategory({ name: 'Bills', recurring: false }));
  assert.ok(isBillsCategory({ name: 'Home', recurring: true }));
  assert.ok(!isBillsCategory({ name: 'Groceries', recurring: false }));
  assert.ok(!isBillsCategory({ name: 'Billiards club', recurring: false }));
});
