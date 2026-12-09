import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyMonth, type Category, type Goal, type MonthRecord, type Transaction } from '../budgetModel';
import { applyGoalContribution } from '../src/logic/goals';
import { revertPayment } from '../src/logic/paymentUndo';

const cat = { id: 'c', name: 'Savings', planned: 200, subcategories: [], goalId: 'g' } as unknown as Category;
const goal = { id: 'g', name: 'Trip', target: 1000, saved: 100 } as unknown as Goal;
const tx = (id: string, amount: number): Transaction => ({ id, kind: 'expense', categoryId: 'c', amount, note: '', happenedAt: '2026-12-09T12:00:00.000Z', recurring: false });
const month = (transactions: Transaction[]): MonthRecord => ({ ...createEmptyMonth('2026-12', '0', 'EUR'), categories: [cat], transactions });

test('undo takes back only that payment, with the money it put in a goal', () => {
  const other = tx('o', 5);
  const added = tx('a', 50);
  const goals = applyGoalContribution([goal], [cat], undefined, added);
  assert.equal(goals[0].saved, 150);
  const undone = revertPayment([month([other, added])], goals, '2026-12', undefined, added);
  assert.deepEqual(undone.months[0].transactions.map((x) => x.id), ['o'], 'the other payment stays');
  assert.equal(undone.goals[0].saved, 100);

  const edited = { ...added, amount: 80 };
  const afterEdit = applyGoalContribution(goals, [cat], added, edited);
  const back = revertPayment([month([other, edited])], afterEdit, '2026-12', added, edited);
  assert.deepEqual([back.months[0].transactions[1].amount, back.goals[0].saved], [50, 150], 'an edit goes back to how it was');

  const deleted = revertPayment([month([other])], [goal], '2026-12', added);
  assert.deepEqual([deleted.months[0].transactions.map((x) => x.id), deleted.goals[0].saved], [['o', 'a'], 150], 'a deleted payment comes back');
  assert.equal(revertPayment(deleted.months, deleted.goals, '2026-12', added).months, deleted.months, 'undoing twice changes nothing');
});
