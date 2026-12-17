import test from 'node:test';
import assert from 'node:assert/strict';
import type { Category, Goal } from '../budgetModel';
import { goalDateChoices, monthlyInto } from '../src/logic/goals';

const goal = { id: 'g', name: 'India trip fund', saved: 200, target: 1000, themeId: 'citrus' } as Goal;

test('dates to offer a goal, with what each needs a month', () => {
  const choices = goalDateChoices(goal, new Date(2026, 11, 17));
  assert.deepEqual(choices.map((x) => x.date), ['2027-06-30', '2027-12-31', '2028-12-31']);
  assert.deepEqual(choices.map((x) => x.perMonth), [115, 62, 32], '€800 over 7, 13 and 25 months, rounded up');
  assert.deepEqual(goalDateChoices({ ...goal, saved: 1000 }), [], 'a reached goal needs no date');
});

test('what a month puts into a goal', () => {
  const c = (extra: Partial<Category>) => ({ id: 'x', name: 'x', planned: 300, subcategories: [], bucket: 'needs', themeId: 'citrus', recurring: false, ...extra }) as Category;
  assert.equal(monthlyInto('g', [c({ subcategoryGoals: { India: 'g', Other: 'h' }, subcategoryBudgets: { India: 100, Other: 50 } }), c({ goalId: 'g', planned: 25 }), c({})]), 125);
});
