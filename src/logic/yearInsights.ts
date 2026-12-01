import { addMonths, compareMonthIds, getTotalPlanned, getTotalSpent, transactionLabel, type Category, type Goal, type MonthRecord, type Transaction } from '../../budgetModel';
import { goalIdFor } from './goals';
import { copyMonth } from './rollover';

const round2 = (n: number) => Math.round(n * 100) / 100;

export type YearMonth = {
  monthId: string;
  /** Whether the month has a plan or spending; months without one are shown as gaps. */
  exists: boolean;
  planned: number;
  spent: number;
  /** Money put aside: spending in savings categories, or anything paying into a goal. */
  saved: number;
  /** What linked categories and subcategories paid into goals. */
  toGoals: number;
};

/** Month ids from `from` to `to`, both included. */
export const monthRange = (from: string, to: string): string[] => {
  const ids: string[] = [];
  for (let id = from; compareMonthIds(id, to) <= 0 && ids.length < 600; id = addMonths(id, 1)) ids.push(id);
  return ids;
};

/** The twelve months of a year, January first. */
export const yearMonths = (months: MonthRecord[], year: number): YearMonth[] => rangeMonths(months, monthRange(`${year}-01`, `${year}-12`));

/** Totals for each of the given months, in order; months without a plan or spending are gaps. */
export function rangeMonths(months: MonthRecord[], ids: string[]): YearMonth[] {
  return ids.map((monthId) => {
    const month = months.find((m) => m.id === monthId);
    if (!month) return { monthId, exists: false, planned: 0, spent: 0, saved: 0, toGoals: 0 };
    const savings = new Set(month.categories.filter((c) => c.bucket === 'savings').map((c) => c.id));
    let saved = 0;
    let toGoals = 0;
    for (const tx of month.transactions) {
      if (tx.kind === 'income') continue;
      const toGoal = !!goalIdFor(month.categories.find((c) => c.id === tx.categoryId), tx);
      if (savings.has(tx.categoryId) || toGoal) saved += tx.amount;
      if (toGoal) toGoals += tx.amount;
    }
    return {
      monthId,
      exists: month.categories.length > 0 || month.transactions.length > 0,
      planned: round2(getTotalPlanned(month)),
      spent: round2(getTotalSpent(month)),
      saved: round2(saved),
      toGoals: round2(toGoals),
    };
  });
}

export type YearPatterns = {
  /** Average spending over months that have any; only with two months or more. */
  average?: number;
  biggest?: { monthId: string; spent: number };
  /** Day of the week with the most spending (0 = Sunday) and its share of all spending. */
  busiestWeekday?: { day: number; share: number };
  overBudgetMonths: number;
  topCategories: { name: string; spent: number }[];
  /** Categories spending noticeably more in the last three months than before. */
  rising: { name: string; recent: number; before: number; percent: number }[];
};

/** Things worth noticing about a year: averages, peaks, the busiest weekday and categories on the rise. */
export const yearPatterns = (months: MonthRecord[], year: number): YearPatterns => patternsFor(months, monthRange(`${year}-01`, `${year}-12`));

/** The same patterns over any run of months, such as the last twelve. */
export function patternsFor(months: MonthRecord[], ids: string[]): YearPatterns {
  const wanted = new Set(ids);
  const inYear = months.filter((m) => wanted.has(m.id)).sort((a, b) => compareMonthIds(a.id, b.id));
  const withSpending = inYear.filter((m) => getTotalSpent(m) > 0);
  const totals = withSpending.map((m) => ({ monthId: m.id, spent: round2(getTotalSpent(m)) }));
  const weekdays = Array(7).fill(0) as number[];
  const spendingDays = new Set<string>();
  const byCategory = new Map<string, number[]>();
  withSpending.forEach((m, index) => {
    const names = new Map(m.categories.map((c) => [c.id, c.name]));
    for (const tx of m.transactions) {
      if (tx.kind === 'income') continue;
      weekdays[new Date(tx.happenedAt).getDay()] += tx.amount;
      spendingDays.add(tx.happenedAt.slice(0, 10));
      const name = names.get(tx.categoryId);
      if (!name) continue;
      const row = byCategory.get(name) ?? Array(withSpending.length).fill(0);
      row[index] += tx.amount;
      byCategory.set(name, row);
    }
  });
  const all = weekdays.reduce((a, b) => a + b, 0);
  const busiest = weekdays.indexOf(Math.max(...weekdays));
  const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
  const rising =
    withSpending.length >= 4
      ? [...byCategory]
          .map(([name, row]) => ({ name, recent: round2(avg(row.slice(-3))), before: round2(avg(row.slice(0, -3))) }))
          .filter((r) => r.before > 0 && r.recent > r.before * 1.2 && r.recent - r.before >= 10)
          .map((r) => ({ ...r, percent: Math.round(((r.recent - r.before) / r.before) * 100) }))
          .sort((a, b) => b.percent - a.percent)
          .slice(0, 3)
      : [];
  return {
    average: totals.length >= 2 ? round2(avg(totals.map((t) => t.spent))) : undefined,
    biggest: totals.length >= 2 ? totals.reduce((a, b) => (b.spent > a.spent ? b : a)) : undefined,
    // Imports often date a whole month's lines on one day, so a weekday only counts with spending spread out.
    busiestWeekday: all > 0 && spendingDays.size >= 14 ? { day: busiest, share: weekdays[busiest] / all } : undefined,
    overBudgetMonths: inYear.filter((m) => getTotalPlanned(m) > 0 && getTotalSpent(m) > getTotalPlanned(m) + 0.005).length,
    topCategories: [...byCategory]
      .map(([name, row]) => ({ name, spent: round2(row.reduce((a, b) => a + b, 0)) }))
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 5),
    rising,
  };
}

/**
 * Plans ahead from one month: each of the next `count` months that doesn't exist yet, or is still empty, gets
 * a copy of its plan (categories, subcategories, budgets, goal links). Months already in use are left alone.
 * Repeating payments are added when each month begins, not now.
 */
export function planAhead(months: MonthRecord[], sourceId: string, count: number, goals: Goal[]): { months: MonthRecord[]; created: string[] } {
  const source = months.find((m) => m.id === sourceId);
  if (!source || source.categories.length === 0) return { months, created: [] };
  const created: string[] = [];
  let next = months;
  for (const id of monthRange(addMonths(sourceId, 1), addMonths(sourceId, count))) {
    const existing = next.find((m) => m.id === id);
    if (existing && (existing.categories.length > 0 || existing.transactions.length > 0)) continue;
    const copy = { ...copyMonth(source, id, false, goals), recurringPending: true };
    next = [...next.filter((m) => m.id !== id), copy];
    created.push(id);
  }
  return { months: [...next].sort((a, b) => compareMonthIds(a.id, b.id)), created };
}

/**
 * Which category a month's category is across the year: its stable key when it has one (a renamed category keeps
 * its history), otherwise its name, ignoring case.
 */
export const categoryIdentity = (c: Category) => (c.key ? `#${c.key}` : c.name.trim().toLowerCase());

export type CategoryYear = {
  /** The category across months (`categoryIdentity`). */
  id: string;
  /** Its latest name. */
  name: string;
  /** Planned for the whole year, from every month that has this category (including months planned ahead). */
  planned: number;
  /** Planned for the months up to and including `upTo`: where spending should be by now. */
  plannedToDate: number;
  spent: number;
  /** Spent up to `upTo` in months whose budget is known: what `plannedToDate` is compared with. */
  spentPlanned: number;
  /** Spent in months whose budget wasn't recorded (blank in an imported file), so it can't be over or under. */
  unknownSpent: number;
  months: { monthId: string; planned: number; spent: number }[];
  /** Each item's year, with its payments (newest first). */
  /** `unplannedSpent`: spending in months where the subcategory had no plan of its own (not comparable with `planned`). */
  subcategories: { name: string; planned: number; spent: number; unplannedSpent: number; payments: { id: string; date: string; note: string; amount: number; detail?: string }[] }[];
  lastYear: { planned: number; spent: number };
};

/**
 * Each category's year, matched by name across months (ids differ from month to month): planned and spent for
 * every month, the year so far against its plan, subcategories, and the year before for comparison.
 */
export function categoryYears(months: MonthRecord[], year: number, upTo: string): CategoryYear[] {
  const key = (name: string) => name.trim().toLowerCase();
  const rows = new Map<string, CategoryYear>();
  const row = (c: Category) => {
    const k = categoryIdentity(c);
    if (!rows.has(k)) {
      rows.set(k, {
        id: k,
        name: c.name,
        planned: 0,
        plannedToDate: 0,
        spentPlanned: 0,
        unknownSpent: 0,
        spent: 0,
        months: monthRange(`${year}-01`, `${year}-12`).map((monthId) => ({ monthId, planned: 0, spent: 0 })),
        subcategories: [],
        lastYear: { planned: 0, spent: 0 },
      });
    }
    const found = rows.get(k)!;
    found.name = c.name; // months run oldest first, so the latest name wins
    return found;
  };
  const sub = (r: CategoryYear, name: string) => {
    let s = r.subcategories.find((x) => key(x.name) === key(name));
    if (!s) r.subcategories.push((s = { name, planned: 0, spent: 0, unplannedSpent: 0, payments: [] }));
    return s;
  };
  for (const month of [...months].sort((a, b) => compareMonthIds(a.id, b.id))) {
    if (!month.id.startsWith(`${year}-`)) continue;
    const names = new Map(month.categories.map((c) => [c.id, c.name]));
    const spentBy = new Map<string, number>();
    for (const tx of month.transactions) {
      if (tx.kind === 'income' || !names.has(tx.categoryId)) continue;
      spentBy.set(tx.categoryId, (spentBy.get(tx.categoryId) ?? 0) + tx.amount);
    }
    const index = Number(month.id.slice(5, 7)) - 1;
    for (const c of month.categories) {
      const r = row(c);
      const spent = spentBy.get(c.id) ?? 0;
      r.planned += c.planned;
      // An imported budget left blank is unknown, not €0: its month's spending isn't counted as over the plan.
      const known = !(c.raw && c.raw.amount === undefined);
      if (compareMonthIds(month.id, upTo) <= 0) {
        r.plannedToDate += c.planned;
        if (known) r.spentPlanned += spent;
      }
      if (!known) r.unknownSpent += spent;
      r.spent += spent;
      r.months[index].planned += c.planned;
      r.months[index].spent += spent;
      for (const name of c.subcategories) sub(r, name).planned += c.subcategoryBudgets?.[name] ?? 0;
      for (const tx of month.transactions) {
        // Spending outside any subcategory is kept under '' so the subcategories add up to the category.
        if (tx.categoryId === c.id && tx.kind !== 'income') {
          const s = sub(r, tx.subcategory ?? '');
          s.spent += tx.amount;
          if (!((tx.subcategory && c.subcategoryBudgets?.[tx.subcategory]) ?? 0)) s.unplannedSpent += tx.amount;
          s.payments.push({ id: tx.id, date: tx.happenedAt, note: transactionLabel(tx), amount: tx.amount, ...(tx.raw?.detail ? { detail: tx.raw.detail } : {}) });
        }
      }
    }
  }
  // Last year, for the categories that exist this year.
  for (const month of months) {
    if (!month.id.startsWith(`${year - 1}-`)) continue;
    for (const c of month.categories) {
      const r = rows.get(categoryIdentity(c));
      if (!r) continue;
      r.lastYear.planned += c.planned;
      r.lastYear.spent += month.transactions.filter((tx) => tx.categoryId === c.id && tx.kind !== 'income').reduce((sum, tx) => sum + tx.amount, 0);
    }
  }
  const tidy = (r: CategoryYear): CategoryYear => ({
    ...r,
    planned: round2(r.planned),
    plannedToDate: round2(r.plannedToDate),
    spent: round2(r.spent),
    spentPlanned: round2(r.spentPlanned),
    unknownSpent: round2(r.unknownSpent),
    months: r.months.map((m) => ({ ...m, planned: round2(m.planned), spent: round2(m.spent) })),
    subcategories: r.subcategories
      .map((s) => ({ ...s, planned: round2(s.planned), spent: round2(s.spent), payments: [...s.payments].sort((a, b) => b.date.localeCompare(a.date)) }))
      .filter((s) => s.planned > 0 || s.spent > 0)
      .sort((a, b) => b.spent - a.spent),
  });
  const named = (r: CategoryYear): CategoryYear => ({
    ...r,
    // With no named subcategory, a lone "no subcategory" line says nothing.
    subcategories: r.subcategories.some((s) => s.name) ? r.subcategories : [],
    lastYear: { planned: round2(r.lastYear.planned), spent: round2(r.lastYear.spent) },
  });
  return [...rows.values()].map(tidy).map(named)
    .filter((r) => r.spent > 0 || r.planned > 0)
    .sort((a, b) => b.spent - a.spent || b.planned - a.planned);
}

/** `estimated`: the part of `income` that is a month's plan, for months where no income was logged. */
export type YearFlow = { income: number; estimated: number; needs: number; wants: number; savings: number; other: number; left: number };

/**
 * Where a year's income went: planned income (or logged income, whichever is larger) split into what was
 * spent on needs, wants and savings, spending outside any category, and what was left.
 */
export function yearFlow(months: MonthRecord[], year: number): YearFlow {
  const flow = { income: 0, estimated: 0, needs: 0, wants: 0, savings: 0, other: 0, left: 0 };
  for (const month of months) {
    if (!month.id.startsWith(`${year}-`)) continue;
    const logged = month.transactions.filter((t) => t.kind === 'income').reduce((s, t) => s + t.amount, 0);
    const spent = getTotalSpent(month);
    // Income that was logged is what came in. A month with spending but no income logged counts its plan instead,
    // marked as estimated; months planned ahead without any spending don't add income that hasn't arrived.
    if (logged > 0) flow.income += logged;
    else if (spent > 0) {
      flow.income += Number(month.monthlyLimit) || 0;
      flow.estimated += Number(month.monthlyLimit) || 0;
    }
    const buckets = new Map(month.categories.map((c) => [c.id, c.bucket]));
    for (const tx of month.transactions) {
      if (tx.kind === 'income') continue;
      const bucket = buckets.get(tx.categoryId);
      if (bucket) flow[bucket] += tx.amount;
      else flow.other += tx.amount;
    }
  }
  const spent = flow.needs + flow.wants + flow.savings + flow.other;
  return {
    income: round2(flow.income),
    estimated: round2(flow.estimated),
    needs: round2(flow.needs),
    wants: round2(flow.wants),
    savings: round2(flow.savings),
    other: round2(flow.other),
    left: round2(Math.max(0, flow.income - spent)),
  };
}

/** Each month's spending split over the year's biggest categories (by name), with the rest as "other". */
export function monthsByCategory(months: MonthRecord[], year: number, top = 5) {
  const years = categoryYears(months, year, `${year}-12`).filter((c) => c.spent > 0);
  const names = years.slice(0, top).map((c) => c.name);
  const index = new Map(years.slice(0, top).map((c, i) => [c.id, i]));
  const rows = monthRange(`${year}-01`, `${year}-12`).map((monthId) => {
    const month = months.find((m) => m.id === monthId);
    const values = names.map(() => 0);
    let other = 0;
    if (month) {
      const catNames = new Map(month.categories.map((c) => [c.id, categoryIdentity(c)]));
      for (const tx of month.transactions) {
        if (tx.kind === 'income') continue;
        const i = index.get(catNames.get(tx.categoryId) ?? '');
        if (i === undefined) other += tx.amount;
        else values[i] += tx.amount;
      }
    }
    return { monthId, values: values.map(round2), other: round2(other) };
  });
  return { names, months: rows };
}

/** A block of a category's year: what it's called, what it took, how often, and what's inside it. */
export type SpendExpense = { id: string; date: string; note: string; amount: number };
export type SpendGroup = { name: string; spent: number; count: number; members: string[]; grouped: boolean; inner: number; expenses: SpendExpense[] };
/** Names the user put together in a year view, per category: `aliasKey(category, name)` → the group's name. */
export type SpendAliases = Record<string, string>;
export const aliasKey = (category: string, name: string) => `${category.trim().toLowerCase()}|${name.trim().toLowerCase()}`;

/**
 * Where a category's money went in a year. Each expense goes by its subcategory, or its note when it has none,
 * so a "Massage" subcategory and expenses noted "massage" are one block; `aliases` put more names together.
 * With `label`, the expenses in that block, by note.
 */
export function yearSpendGroups(months: MonthRecord[], year: number, category: string, label?: string, aliases: SpendAliases = {}): SpendGroup[] {
  const key = (s: string) => s.trim().toLowerCase();
  const groups = new Map<string, SpendGroup & { names: Set<string>; inside: Set<string> }>();
  for (const month of months) {
    if (!month.id.startsWith(`${year}-`)) continue;
    const cat = month.categories.find((c) => categoryIdentity(c) === category || (!c.key && key(c.name) === key(category)));
    if (!cat) continue;
    for (const tx of month.transactions) {
      if (tx.categoryId !== cat.id || tx.kind === 'income') continue;
      const sub = tx.subcategory && cat.subcategories.find((s) => key(s) === key(tx.subcategory!));
      const shown = transactionLabel(tx);
      const raw = (sub || shown || '').trim();
      const alias = aliases[aliasKey(category, raw)];
      const block = alias ?? raw;
      const note = (shown || raw).trim();
      if (label !== undefined && key(block) !== key(label)) continue;
      const name = label === undefined ? block : note;
      const k = key(name);
      let g = groups.get(k);
      if (!g) groups.set(k, (g = { name, spent: 0, count: 0, members: [], grouped: false, inner: 0, expenses: [], names: new Set(), inside: new Set() }));
      g.spent += tx.amount;
      g.count += 1;
      if (alias !== undefined) g.grouped = true;
      if (!g.names.has(key(raw))) { g.names.add(key(raw)); g.members.push(raw); }
      g.inside.add(key(note));
      g.expenses.push({ id: tx.id, date: tx.happenedAt, note, amount: tx.amount });
    }
  }
  return [...groups.values()]
    .map(({ names, inside, ...g }) => ({ ...g, spent: round2(g.spent), inner: inside.size, expenses: g.expenses.sort((a, b) => a.date.localeCompare(b.date)) }))
    .sort((a, b) => b.spent - a.spent);
}

/** The labels an imported transaction carries (yearly file `tags_json`), such as "self-care" or "trip:ypres-2025". */
export function transactionTags(tx: Transaction): string[] {
  const text = tx.raw?.tags_json;
  if (!text) return [];
  try {
    const tags = JSON.parse(text);
    return Array.isArray(tags) ? [...new Set(tags.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim()))] : [];
  } catch {
    return [];
  }
}

export type YearTag = {
  tag: string;
  /** A trip tag ("trip:…"), which joins a journey's spending across categories. */
  trip: boolean;
  spent: number;
  count: number;
  categories: { name: string; spent: number }[];
  expenses: { id: string; date: string; note: string; category: string; subcategory?: string; amount: number }[];
};

/**
 * Spending by tag in a year. A transaction counts once in each of its tags, so tags can overlap; within a tag,
 * each transaction is in exactly one category.
 */
const order = (tag: string) => ({ trip: 0, event: 1, tag: 2 })[tagKind(tag)];

export function yearTags(months: MonthRecord[], year: number): YearTag[] {
  const tags = new Map<string, YearTag>();
  for (const month of months) {
    if (!month.id.startsWith(`${year}-`)) continue;
    const names = new Map(month.categories.map((c) => [c.id, c.name]));
    for (const tx of month.transactions) {
      if (tx.kind === 'income') continue;
      for (const tag of transactionTags(tx)) {
        const k = tag.toLowerCase();
        let row = tags.get(k);
        if (!row) tags.set(k, (row = { tag, trip: k.startsWith('trip:'), spent: 0, count: 0, categories: [], expenses: [] }));
        const category = names.get(tx.categoryId) ?? '';
        row.spent += tx.amount;
        row.count += 1;
        const c = row.categories.find((x) => x.name === category);
        if (c) c.spent += tx.amount;
        else row.categories.push({ name: category, spent: tx.amount });
        row.expenses.push({ id: tx.id, date: tx.happenedAt, note: transactionLabel(tx), category, ...(tx.subcategory ? { subcategory: tx.subcategory } : {}), amount: tx.amount });
      }
    }
  }
  return [...tags.values()]
    .map((r) => ({
      ...r,
      spent: round2(r.spent),
      categories: r.categories.map((c) => ({ ...c, spent: round2(c.spent) })).sort((a, b) => b.spent - a.spent),
      expenses: r.expenses.sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .sort((a, b) => order(a.tag) - order(b.tag) || b.spent - a.spent);
}

/** "trip:cote-divoire-2026" → "Cote divoire 2026", "event:anniversary-2026" → "Anniversary 2026", "one-off" → "One-off". */
export const tagLabel = (tag: string) => {
  const text = tag.replace(/^[a-z]+:/i, '').replace(/_+/g, ' ').replace(/-(?=[^-\s]*\d|[a-z]{4,})/gi, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Trips ("trip:…"), events ("event:…") and other tags. */
export const tagKind = (tag: string): 'trip' | 'event' | 'tag' =>
  /^trip:/i.test(tag) ? 'trip' : /^event:/i.test(tag) ? 'event' : 'tag';

/**
 * Home's categories: pinned ones first, in the order they were pinned, then the rest as planned. A category with
 * no budget and nothing logged is left out (an empty leftover from an import or a copied month).
 */
export function homeCategories(month: MonthRecord, pins: string[]): Category[] {
  const used = new Set(month.transactions.map((tx) => tx.categoryId));
  const shown = month.categories.filter((c) => c.planned > 0 || used.has(c.id));
  const spent = new Map<string, number>();
  for (const tx of month.transactions) if (tx.kind !== 'income') spent.set(tx.categoryId, (spent.get(tx.categoryId) ?? 0) + tx.amount);
  // Pinned first (in pin order); then what needs attention: over budget, then still being spent; finished last
  // (paid exactly as planned, like a transfer or a savings top-up).
  const rank = (c: Category) => {
    const i = pins.indexOf(categoryIdentity(c));
    if (i >= 0) return i;
    const used = spent.get(c.id) ?? 0;
    if (c.planned > 0 && used > c.planned + 0.005) return 1000;
    if (c.planned > 0 && Math.abs(used - c.planned) < 0.005) return 3000;
    return 2000;
  };
  return shown.map((c, i) => ({ c, i })).sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i).map((x) => x.c);
}
