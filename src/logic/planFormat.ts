import { createId, inferThemeId, type Category, type CategoryBucket, type Goal, type MonthRecord } from '../../budgetModel';
import { t } from '../i18n';

/**
 * A budget plan as plain CSV, simple enough for ChatGPT or Claude to read and write. One row per line of the
 * plan; `kind` says what the row is. Goal columns on a category or subcategory row link it to a savings goal,
 * which is created if no goal of that name exists.
 */
export const PLAN_HEADER = ['kind', 'name', 'amount', 'category', 'bucket', 'bill', 'goal', 'goal_target', 'goal_date'] as const;

export type PlanGoal = { name: string; target: number; targetDate?: string };
export type ParsedPlan = {
  name?: string;
  currency?: string;
  monthId?: string;
  income: number;
  categories: { name: string; planned: number; bucket: CategoryBucket; bill: boolean; goal?: string; subs: { name: string; planned: number; goal?: string }[] }[];
  goals: PlanGoal[];
};

const csvCell = (value: string | number) => {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const row = (cells: (string | number | undefined)[]) => {
  const padded = PLAN_HEADER.map((_, i) => cells[i] ?? '');
  while (padded.length > 3 && padded[padded.length - 1] === '') padded.pop();
  return padded.map(csvCell).join(',');
};
const amount = (n: number) => String(Math.round(n * 100) / 100);

/** One month of a budget in the plan format, with its goal links. */
export function exportPlan(budgetName: string, currency: string, month: MonthRecord, goals: Goal[]): string {
  const goalCells = (id?: string) => {
    const goal = goals.find((g) => g.id === id);
    return goal ? [goal.name, amount(goal.target), goal.targetDate ?? ''] : [];
  };
  const lines = [
    PLAN_HEADER.join(','),
    row(['budget', budgetName]),
    row(['currency', currency]),
    row(['month', month.id]),
    row(['income', 'Income', amount(Number(month.monthlyLimit) || 0)]),
  ];
  for (const c of month.categories) {
    lines.push(row(['category', c.name, amount(c.planned), '', c.bucket, c.recurring ? 'yes' : '', ...goalCells(c.goalId)]));
    for (const sub of c.subcategories) {
      lines.push(row(['subcategory', sub, amount(c.subcategoryBudgets?.[sub] ?? 0), c.name, '', '', ...goalCells(c.subcategoryGoals?.[sub])]));
    }
  }
  return lines.join('\n') + '\n';
}

/** Splits one CSV line, honouring quotes. */
function splitLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(cell.trim()); cell = ''; }
    else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

/** Reads "1250", "€1,250.00" or "1250 EUR" as 1250. */
const readAmount = (value: string, line: number) => {
  const cleaned = value.replace(/[^\d.,-]/g, '');
  const normal = /,\d{1,2}$/.test(cleaned) && !cleaned.includes('.') ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
  const n = Number(normal);
  if (!cleaned || !Number.isFinite(n) || n < 0) throw new PlanError(t('Line {line}: "{value}" isn\'t an amount.', { line, value }));
  return Math.round(n * 100) / 100;
};

export class PlanError extends Error {}

/**
 * Reads a plan, even when it is wrapped in a chat reply: text before the header, code fences and blank lines
 * are skipped.
 */
export function parsePlan(text: string): ParsedPlan {
  const lines = text.replace(/\r/g, '').split('\n');
  const start = lines.findIndex((l) => /^\s*kind\s*,\s*name\s*,\s*amount/i.test(l));
  if (start < 0) throw new PlanError(t('No plan found. The plan starts with the line "kind,name,amount,…".'));
  const plan: ParsedPlan = { income: 0, categories: [], goals: [] };
  const addGoal = (name: string, target: string, date: string, line: number) => {
    if (!name) return undefined;
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new PlanError(t('Line {line}: the goal date must look like 2027-06-30.', { line }));
    if (!plan.goals.some((g) => g.name.toLowerCase() === name.toLowerCase())) {
      plan.goals.push({ name, target: target ? readAmount(target, line) : 0, ...(date ? { targetDate: date } : {}) });
    }
    return name;
  };
  for (let i = start + 1; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    if (raw.startsWith('```')) break;
    const lineNo = i + 1;
    const [kind = '', name = '', value = '', parent = '', bucket = '', bill = '', goal = '', goalTarget = '', goalDate = ''] = splitLine(raw);
    switch (kind.toLowerCase()) {
      case 'budget':
        plan.name = name || plan.name;
        break;
      case 'currency':
        if (!/^[A-Za-z]{3}$/.test(name)) throw new PlanError(t('Line {line}: the currency must be a 3-letter code like EUR.', { line: lineNo }));
        plan.currency = name.toUpperCase();
        break;
      case 'month':
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(name)) throw new PlanError(t('Line {line}: the month must look like 2027-01.', { line: lineNo }));
        plan.monthId = name;
        break;
      case 'income':
        plan.income += readAmount(value, lineNo);
        break;
      case 'category': {
        if (!name) throw new PlanError(t('Line {line}: a category needs a name.', { line: lineNo }));
        const b = bucket.toLowerCase();
        plan.categories.push({
          name,
          planned: readAmount(value || '0', lineNo),
          bucket: b === 'wants' || b === 'savings' ? b : 'needs',
          bill: /^(yes|y|true|1)$/i.test(bill),
          goal: addGoal(goal, goalTarget, goalDate, lineNo),
          subs: [],
        });
        break;
      }
      case 'subcategory': {
        const owner = plan.categories.find((c) => c.name.toLowerCase() === parent.toLowerCase()) ?? plan.categories[plan.categories.length - 1];
        if (!owner) throw new PlanError(t('Line {line}: put subcategories after their category.', { line: lineNo }));
        if (!name) throw new PlanError(t('Line {line}: a subcategory needs a name.', { line: lineNo }));
        owner.subs.push({ name, planned: readAmount(value || '0', lineNo), goal: addGoal(goal, goalTarget, goalDate, lineNo) });
        break;
      }
      case '':
        break;
      default:
        throw new PlanError(t('Line {line}: "{kind}" isn\'t a kind of row. Use budget, currency, month, income, category or subcategory.', { line: lineNo, kind }));
    }
  }
  if (!plan.categories.length) throw new PlanError(t('The plan has no categories.'));
  return plan;
}

/**
 * Turns a parsed plan into a month and the goals it needs: goals with the same name are reused, others are
 * created. Income defaults to what the categories add up to.
 */
export function buildPlanMonth(plan: ParsedPlan, monthId: string, currency: string, goals: Goal[]): { month: MonthRecord; goals: Goal[] } {
  const allGoals = [...goals];
  const goalId = (name?: string) => {
    if (!name) return undefined;
    const found = allGoals.find((g) => g.name.trim().toLowerCase() === name.toLowerCase());
    if (found) return found.id;
    const spec = plan.goals.find((g) => g.name === name)!;
    const goal: Goal = { id: createId('goal'), name, target: spec.target, saved: 0, themeId: inferThemeId(name, allGoals.length), ...(spec.targetDate ? { targetDate: spec.targetDate } : {}) };
    allGoals.push(goal);
    return goal.id;
  };
  const categories: Category[] = plan.categories.map((c, index) => {
    const subGoals = Object.fromEntries(c.subs.filter((s) => s.goal).map((s) => [s.name, goalId(s.goal)!]));
    const subBudgets = Object.fromEntries(c.subs.filter((s) => s.planned > 0).map((s) => [s.name, s.planned]));
    const linked = goalId(c.goal);
    return {
      id: createId('cat'),
      name: c.name,
      planned: c.planned || c.subs.reduce((sum, s) => sum + s.planned, 0),
      subcategories: c.subs.map((s) => s.name),
      subcategoryBudgets: subBudgets,
      ...(Object.keys(subGoals).length ? { subcategoryGoals: subGoals } : {}),
      ...(linked ? { goalId: linked } : {}),
      bucket: c.bucket,
      themeId: inferThemeId(c.name, index),
      recurring: c.bill,
    };
  });
  const income = plan.income || categories.reduce((sum, c) => sum + c.planned, 0);
  return {
    month: { id: monthId, currencyCode: currency, monthlyLimit: amount(income), categories, transactions: [], updatedAt: Date.now() },
    goals: allGoals,
  };
}

/** What to send to ChatGPT or Claude: how the format works, and the current plan to start from. */
export function aiPrompt(currentPlan?: string): string {
  return [
    'Help me plan my monthly budget. Ask me about my income, fixed bills, spending and savings goals, then suggest a plan.',
    'When we agree, give me the final plan as CSV in a code block, in exactly this format, so I can import it into my budgeting app (Budget Buddy):',
    '',
    '```csv',
    'kind,name,amount,category,bucket,bill,goal,goal_target,goal_date',
    'budget,Personal,,,,,,,',
    'currency,EUR,,,,,,,',
    'month,2027-01,,,,,,,',
    'income,Salary,3300,,,,,,',
    'category,Housing,1250,,needs,yes,,,',
    'subcategory,Rent,1100,Housing,,,,,',
    'subcategory,Electricity,150,Housing,,,,,',
    'category,Groceries,400,,needs,,,,',
    'category,Savings,500,,savings,,,,',
    'subcategory,Emergency fund,300,Savings,,,Emergency fund,6000,2027-12-31',
    'subcategory,Holiday,200,Savings,,,Japan trip,2500,2027-09-01',
    '```',
    '',
    'Rules:',
    '- kind is one of: budget, currency, month, income, category, subcategory.',
    '- Amounts are plain numbers for one month, with no currency signs or thousands separators.',
    '- bucket is needs, wants or savings. bill is yes for fixed bills that repeat every month.',
    '- A subcategory names its category in the category column and comes after it. Its amounts should add up to no more than the category.',
    '- goal, goal_target and goal_date (YYYY-MM-DD) are optional: they link a category or subcategory to a savings goal.',
    '- month is YYYY-MM. Categories together should not be more than the income.',
    ...(currentPlan ? ['', 'This is my current budget in that format:', '', '```csv', currentPlan.trim(), '```'] : []),
  ].join('\n');
}
