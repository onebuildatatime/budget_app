import test from 'node:test';
import assert from 'node:assert/strict';
import { aiPrompt, buildPlanMonth, exportPlan, parsePlan } from '../src/logic/planFormat';

const reply = `Here's your plan for January:

\`\`\`csv
kind,name,amount,category,bucket,bill,goal,goal_target,goal_date
budget,Personal 2027
currency,eur
month,2027-01
income,Salary,"3,300"
income,Side job,200
category,Housing,1250,,needs,yes
subcategory,Rent,1100,Housing
subcategory,Electricity,€150,Housing
category,Savings,500,,savings
subcategory,Emergency fund,300,Savings,,,Emergency fund,6000,2027-12-31
subcategory,Holiday,200,Savings,,,Japan trip,2500
category,Fun,0,,wants
subcategory,Cinema,40
\`\`\`

Let me know if you want changes.`;

test('a plan in a chat reply is read: fences, prose, currency signs and missing columns are fine', () => {
  const plan = parsePlan(reply);
  assert.equal(plan.name, 'Personal 2027');
  assert.equal(plan.currency, 'EUR');
  assert.equal(plan.monthId, '2027-01');
  assert.equal(plan.income, 3500);
  assert.deepEqual(plan.categories.map((c) => [c.name, c.planned, c.bucket, c.bill]), [['Housing', 1250, 'needs', true], ['Savings', 500, 'savings', false], ['Fun', 0, 'wants', false]]);
  assert.deepEqual(plan.categories[0].subs, [{ name: 'Rent', planned: 1100, goal: undefined }, { name: 'Electricity', planned: 150, goal: undefined }]);
  assert.equal(plan.categories[2].subs[0].name, 'Cinema', 'a subcategory without a category column joins the one above');
  assert.deepEqual(plan.goals, [{ name: 'Emergency fund', target: 6000, targetDate: '2027-12-31' }, { name: 'Japan trip', target: 2500 }]);
});

test('a plan becomes a month with subcategory budgets and goal links, reusing goals by name', () => {
  const existing = [{ id: 'g1', name: 'emergency fund', target: 5000, saved: 1200, themeId: 'citrus' as const }];
  const { month, goals } = buildPlanMonth(parsePlan(reply), '2027-01', 'EUR', existing);
  assert.equal(month.monthlyLimit, '3500');
  const savings = month.categories.find((c) => c.name === 'Savings')!;
  assert.deepEqual(savings.subcategoryBudgets, { 'Emergency fund': 300, Holiday: 200 });
  assert.equal(savings.subcategoryGoals!['Emergency fund'], 'g1', 'an existing goal of the same name is linked');
  assert.equal(goals.length, 2);
  assert.equal(goals[1].name, 'Japan trip');
  assert.equal(month.categories.find((c) => c.name === 'Fun')!.planned, 40, 'a category without an amount adds up its subcategories');
  assert.equal(month.categories[0].recurring, true);
});

test('export and import give back the same plan', () => {
  const { month, goals } = buildPlanMonth(parsePlan(reply), '2027-01', 'EUR', []);
  const text = exportPlan('Personal 2027', 'EUR', month, goals);
  const again = buildPlanMonth(parsePlan(text), '2027-01', 'EUR', goals);
  assert.deepEqual(again.month.categories.map((c) => [c.name, c.planned, c.subcategories, c.subcategoryBudgets]), month.categories.map((c) => [c.name, c.planned, c.subcategories, c.subcategoryBudgets]));
  assert.equal(again.goals.length, goals.length);
  assert.ok(aiPrompt(text).includes('kind,name,amount'), 'the prompt explains the format and carries the current plan');
});

test('mistakes in a plan are explained', () => {
  assert.throws(() => parsePlan('Sorry, no CSV here'), /No plan found/);
  assert.throws(() => parsePlan('kind,name,amount\ncategory,Food,lots'), /Line 2/);
  assert.throws(() => parsePlan('kind,name,amount\nmonth,January'), /month/);
  assert.throws(() => parsePlan('kind,name,amount\nwish,Pony,100'), /isn't a kind of row/);
});
