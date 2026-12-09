import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type MonthRecord } from '../budgetModel';
import { importNextDue, importNextKey } from '../src/logic/importNext';

const planned = (id: string): MonthRecord => ({ ...createEmptyMonth(id, '0', 'EUR'), categories: [{ id: 'c', name: 'Food', planned: 300, subcategories: [] } as unknown as Category] });

test('next month is offered for import in the last days of the month, until it has a plan', () => {
  const dec = planned('2026-12');
  assert.equal(importNextDue([dec], '2026-12', 12, new Set()), null, 'too early');
  assert.equal(importNextDue([dec], '2026-12', 5, new Set()), '2027-01');
  assert.equal(importNextDue([dec, createEmptyMonth('2027-01', '0', 'EUR')], '2026-12', 2, new Set()), '2027-01', 'an empty month still needs its plan');
  assert.equal(importNextDue([dec, planned('2027-01')], '2026-12', 2, new Set()), null, 'already planned');
  assert.equal(importNextDue([dec], '2026-12', 2, new Set([importNextKey('2027-01')])), null, 'Not now');
  assert.equal(importNextDue([dec], '2026-12', null, new Set()), null);
});
