import { compareMonthIds, transactionLabel, type Category, type MonthRecord } from '../../budgetModel';
import { categoryIdentity } from './yearInsights';
import { goalIdFor } from './goals';
import { daysLeftInPeriod, monthPeriod } from './period';

/**
 * Smart help learned from the budget's own history: which category a note usually goes to, what a category usually
 * takes in a month, and where this month's spending is heading.
 */

/** A note as a lookup key: lower case, letters only ("Emirdag!" and "emirdag" are the same). */
export const noteKey = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export type Learned = Map<string, { identity: string; subcategory?: string; count: number; share: number }>;

/** For every note seen before, the category (and subcategory) it went to most often. */
export function learnCategories(months: MonthRecord[]): Learned {
  const seen = new Map<string, Map<string, { identity: string; subcategory?: string; count: number }>>();
  for (const month of months) {
    const byId = new Map(month.categories.map((c) => [c.id, c]));
    for (const tx of month.transactions) {
      if (tx.kind === 'income') continue;
      const category = byId.get(tx.categoryId);
      if (!category) continue;
      for (const text of new Set([tx.note, transactionLabel(tx)])) {
        const key = noteKey(text ?? '');
        if (key.length < 2) continue;
        const identity = categoryIdentity(category);
        const slot = `${identity}|${(tx.subcategory ?? '').toLowerCase()}`;
        const options = seen.get(key) ?? new Map();
        const option = options.get(slot) ?? { identity, ...(tx.subcategory ? { subcategory: tx.subcategory } : {}), count: 0 };
        option.count += 1;
        options.set(slot, option);
        seen.set(key, options);
      }
    }
  }
  const learned: Learned = new Map();
  for (const [key, options] of seen) {
    const all = [...options.values()];
    const total = all.reduce((sum, o) => sum + o.count, 0);
    const best = all.sort((a, b) => b.count - a.count)[0];
    learned.set(key, { ...best, share: best.count / total });
  }
  return learned;
}

export type Suggestion = { categoryId: string; subcategory?: string; count: number; sure: boolean };

/**
 * The category a note probably belongs to in this month: an exact match first, else the most used note that starts
 * with what was typed. "Sure" when it went there at least twice and most of the time.
 */
export function suggestCategory(note: string, month: MonthRecord, learned: Learned): Suggestion | null {
  const key = noteKey(note);
  if (key.length < 3) return null;
  let found = learned.get(key);
  if (!found) {
    let best: { identity: string; subcategory?: string; count: number; share: number } | undefined;
    for (const [k, v] of learned) if (k.startsWith(key) && (!best || v.count > best.count)) best = v;
    found = best;
  }
  if (!found) return null;
  const category = month.categories.find((c) => categoryIdentity(c) === found!.identity);
  if (!category) return null;
  const subcategory = found.subcategory && category.subcategories.find((s) => s.toLowerCase() === found!.subcategory!.toLowerCase());
  return { categoryId: category.id, ...(subcategory ? { subcategory } : {}), count: found.count, sure: found.count >= 2 && found.share >= 0.7 };
}

const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const round = (n: number) => Math.round(n * 100) / 100;

export type Usual = { typical: number; months: number; over: number; under: number };

/**
 * What a category usually takes in a month: the median of its last `count` months before `beforeMonthId` that had it,
 * with how often it went over or stayed well under its budget.
 */
export function usualSpending(months: MonthRecord[], category: Pick<Category, 'name'> & Partial<Pick<Category, 'key'>>, beforeMonthId: string, count = 6): Usual | null {
  const identity = categoryIdentity(category as Category);
  const history = [...months]
    .filter((m) => compareMonthIds(m.id, beforeMonthId) < 0)
    .sort((a, b) => compareMonthIds(b.id, a.id))
    .map((m) => {
      const c = m.categories.find((x) => categoryIdentity(x) === identity);
      if (!c) return null;
      const spent = m.transactions.filter((tx) => tx.kind !== 'income' && tx.categoryId === c.id).reduce((sum, tx) => sum + tx.amount, 0);
      return { spent, planned: c.planned };
    })
    .filter((x): x is { spent: number; planned: number } => x !== null)
    .slice(0, count);
  if (history.length < 2) return null;
  return {
    typical: round(median(history.map((h) => h.spent))),
    months: history.length,
    over: history.filter((h) => h.planned > 0 && h.spent > h.planned * 1.05).length,
    under: history.filter((h) => h.planned > 0 && h.spent < h.planned * 0.5).length,
  };
}

/**
 * What a subcategory usually takes in a month (median of the last months it had spending), wherever it was filed,
 * so a subcategory without its own budget still has something to measure against. Null with under 2 months.
 */
export function usualSubcategory(months: MonthRecord[], subcategory: string, beforeMonthId: string, count = 6, category?: string): number | null {
  const name = subcategory.trim().toLowerCase();
  // With `category` (its `categoryIdentity`), only that category's line counts: Groceries for the house and
  // Groceries for yourself are different lines.
  const inCategory = (m: MonthRecord) => (category ? new Set(m.categories.filter((c) => categoryIdentity(c) === category).map((c) => c.id)) : null);
  const amounts = [...months]
    .filter((m) => compareMonthIds(m.id, beforeMonthId) < 0)
    .sort((a, b) => compareMonthIds(b.id, a.id))
    .map((m) => {
      const ids = inCategory(m);
      return m.transactions.filter((tx) => tx.kind !== 'income' && tx.subcategory?.trim().toLowerCase() === name && (!ids || ids.has(tx.categoryId))).reduce((sum, tx) => sum + tx.amount, 0);
    })
    .filter((spent) => spent > 0)
    .slice(0, count);
  if (amounts.length < 2) return null;
  return Math.round(median(amounts) * 100) / 100;
}

// ---------------------------------------------------------------------------------------------------------------
// Smart planning: what the history says about the year ahead.

type Line = { id: string; monthId: string; date: string; amount: number; note: string; key: string; category: string; identity: string; subcategory?: string; tags: string[] };

/** Every expense with its category, note key and tags, oldest first. */
export function expenseLines(months: MonthRecord[]): Line[] {
  const lines: Line[] = [];
  for (const month of months) {
    const byId = new Map(month.categories.map((c) => [c.id, c]));
    for (const tx of month.transactions) {
      if (tx.kind === 'income') continue;
      const c = byId.get(tx.categoryId);
      const note = transactionLabel(tx) || tx.note || '';
      let tags: string[] = [];
      try { tags = tx.raw?.tags_json ? (JSON.parse(tx.raw.tags_json) as string[]) : []; } catch { tags = []; }
      lines.push({ id: tx.id, monthId: month.id, date: tx.happenedAt, amount: tx.amount, note, key: noteKey(note), category: c?.name ?? '', identity: c ? categoryIdentity(c) : '', ...(tx.subcategory ? { subcategory: tx.subcategory } : {}), tags });
    }
  }
  return lines.sort((a, b) => a.date.localeCompare(b.date));
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** Notes that only name a category or a budget pot, not a place or a thing. */
const GENERIC = new Set(['miscellaneous', 'misc', 'groceries', 'supplements', 'transport', 'travel', 'travel fund', 'recurring', 'household', 'other', 'eating out', 'shared household and living', 'lifestyle and flex', 'discretionary and flex']);
/** Categories of bills, savings and repayments: not places you spend at. */
const NOT_PLACES = new Set(['#recurring', '#savings-investments', '#tax-repay', '#family-support', '#loans', '#lawyer', 'recurring', 'savings & investments']);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Year to date against the same months last year, per category: the biggest changes first. */
export function yearOverYear(months: MonthRecord[], year: number, upToMonth: string) {
  const mm = upToMonth.slice(5);
  const lines = expenseLines(months);
  const thisYear = new Map<string, { name: string; spent: number }>();
  const lastYear = new Map<string, number>();
  for (const l of lines) {
    if (!l.identity) continue;
    if (l.monthId.startsWith(`${year}-`) && l.monthId.slice(5) <= mm) {
      const row = thisYear.get(l.identity) ?? { name: l.category, spent: 0 };
      row.spent += l.amount;
      thisYear.set(l.identity, row);
    } else if (l.monthId.startsWith(`${year - 1}-`) && l.monthId.slice(5) <= mm) {
      lastYear.set(l.identity, (lastYear.get(l.identity) ?? 0) + l.amount);
    }
  }
  return [...thisYear]
    .map(([id, row]) => ({ id, name: row.name, now: r2(row.spent), before: r2(lastYear.get(id) ?? 0) }))
    .filter((x) => x.before > 0 && Math.abs(x.now - x.before) >= 100 && Math.abs(x.now - x.before) / x.before >= 0.15)
    .map((x) => ({ ...x, change: Math.round(((x.now - x.before) / x.before) * 100) }))
    .sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before));
}

/**
 * Payments that come back every month (rent, bills, subscriptions): the same note in at least three of the last
 * twelve months at a similar amount. Each says its usual amount, a year's cost and whether the price changed.
 */
export function recurringPayments(months: MonthRecord[], upToMonth: string) {
  const from = addMonthId(upToMonth, -11);
  const groups = new Map<string, Line[]>();
  for (const l of expenseLines(months)) {
    if (l.key.length < 3 || GENERIC.has(l.key) || l.monthId < from || l.monthId > upToMonth) continue;
    groups.set(l.key, [...(groups.get(l.key) ?? []), l]);
  }
  const out = [];
  for (const [, lines] of groups) {
    const byMonth = new Map<string, number>();
    for (const l of lines) byMonth.set(l.monthId, (byMonth.get(l.monthId) ?? 0) + l.amount);
    if (byMonth.size < 3) continue;
    const amounts = [...byMonth.values()];
    const typical = median(amounts);
    // Similar every month: most months within 10% of the usual amount.
    if (amounts.filter((a) => Math.abs(a - typical) <= typical * 0.1).length < Math.ceil(byMonth.size * 0.7)) continue;
    // A fixed price (a bill or subscription) is the same nearly every month: only then is a change news.
    const fixed = amounts.filter((a) => Math.abs(a - typical) <= Math.max(0.5, typical * 0.02)).length >= Math.ceil(byMonth.size * 0.6);
    const ordered = [...byMonth].sort((a, b) => a[0].localeCompare(b[0]));
    const last = ordered[ordered.length - 1][1];
    const before = median(ordered.slice(0, -1).map(([, a]) => a));
    const latest = lines[lines.length - 1];
    out.push({
      name: latest.note,
      category: latest.category,
      subcategory: latest.subcategory,
      typical: r2(typical),
      yearly: r2(typical * 12),
      months: byMonth.size,
      last: r2(last),
      change: fixed && Math.abs(last - before) >= Math.max(0.5, before * 0.02) ? r2(last - before) : 0,
      subscription: /subscri/i.test(latest.subcategory ?? '') || /subscri/i.test(latest.category),
    });
  }
  return out.sort((a, b) => b.yearly - a.yearly);
}

const addMonthId = (id: string, delta: number) => {
  const d = new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** Payments much bigger than usual for their subcategory (or category): at least three times the median and €100. */
export function unusualPayments(months: MonthRecord[], fromMonth: string) {
  const lines = expenseLines(months);
  const groups = new Map<string, number[]>();
  const group = (l: Line) => `${l.identity}|${(l.subcategory ?? '').toLowerCase()}`;
  // A note paid in three or more months is a habit (a monthly share, a bill, an investment): it's only unusual when
  // far above its own usual amount.
  const byNote = new Map<string, Line[]>();
  for (const l of lines) byNote.set(l.key, [...(byNote.get(l.key) ?? []), l]);
  // Habitual: the same note at a similar amount (within 20%) in three or more months.
  const habitual = (l: Line) => {
    const similar = (byNote.get(l.key) ?? []).filter((x) => Math.abs(x.amount - l.amount) <= l.amount * 0.2);
    return new Set(similar.map((x) => x.monthId)).size >= 3;
  };
  for (const l of lines) groups.set(group(l), [...(groups.get(group(l)) ?? []), l.amount]);
  // Planned, not unusual: a payment of exactly its line's budget (Styling €166) or one paying into a goal.
  const planned = new Set<string>();
  for (const m of months) {
    if (m.id < fromMonth) continue;
    const byId = new Map(m.categories.map((c) => [c.id, c]));
    for (const tx of m.transactions) {
      const c = byId.get(tx.categoryId);
      const line = c && tx.subcategory ? c.subcategoryBudgets?.[tx.subcategory] : undefined;
      if ((line !== undefined && Math.abs(line - tx.amount) < 0.005) || goalIdFor(c, tx)) planned.add(tx.id);
    }
  }
  return lines
    .filter((l) => l.monthId >= fromMonth && !planned.has(l.id))
    .map((l) => {
      const all = groups.get(group(l)) ?? [];
      const usual = median(all);
      return { ...l, usual: r2(usual), times: usual > 0 ? Math.round(l.amount / usual) : 0, others: all.length };
    })
    .filter((l) => l.others >= 4 && l.amount >= 100 && l.amount >= l.usual * 3 && !habitual(l) && !['#savings-investments', '#travel'].includes(l.identity))
    .sort((a, b) => b.amount - a.amount);
}

const prettyTrip = (slug: string) => {
  const text = slug.replace(/-/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Trips (Travel subcategories named with a year, or trip tags): their cost, and what to set aside a month for them. */
export function tripPlanning(months: MonthRecord[]) {
  const trips = new Map<string, { name: string; cost: number }>();
  for (const l of expenseLines(months)) {
    const tag = l.tags.find((t) => t.startsWith('trip:'));
    const fromSub = l.category === 'Travel' && l.subcategory && /\b20\d\d\b/.test(l.subcategory) ? l.subcategory : null;
    const name = fromSub ?? (tag ? prettyTrip(tag.slice(5)) : null);
    if (!name) continue;
    const k = noteKey(name).replace(/ /g, '');
    const t = trips.get(k) ?? { name, cost: 0 };
    t.cost += l.amount;
    trips.set(k, t);
  }
  const list = [...trips.values()].map((t) => ({ name: t.name, cost: r2(t.cost) })).sort((a, b) => b.cost - a.cost);
  const years = new Set(months.filter((m) => m.transactions.length).map((m) => m.id.slice(0, 4))).size || 1;
  const yearly = sum(list.map((t) => t.cost)) / years;
  return { trips: list, average: list.length ? r2(sum(list.map((t) => t.cost)) / list.length) : 0, perYear: r2(list.length / years), monthly: r2(yearly / 12) };
}

/** Calendar months that usually cost more than an average month, across all years. */
export function seasonalMonths(months: MonthRecord[]) {
  const byCalendar = new Map<string, number[]>();
  for (const m of months) {
    const spent = sum(m.transactions.filter((t) => t.kind !== 'income').map((t) => t.amount));
    if (spent <= 0) continue;
    byCalendar.set(m.id.slice(5), [...(byCalendar.get(m.id.slice(5)) ?? []), spent]);
  }
  const usual = [...byCalendar].map(([mm, xs]) => ({ month: mm, typical: median(xs), years: xs.length }));
  const overall = median(usual.map((u) => u.typical));
  return {
    overall: r2(overall),
    expensive: usual.filter((u) => u.typical > overall * 1.15).map((u) => ({ ...u, typical: r2(u.typical), extra: r2(u.typical - overall) })).sort((a, b) => a.month.localeCompare(b.month)),
  };
}

/** Where the money goes by place or note, over the last twelve months. */
export function topPlaces(months: MonthRecord[], upToMonth: string, count = 10) {
  const from = addMonthId(upToMonth, -11);
  const places = new Map<string, { name: string; total: number; times: number }>();
  for (const l of expenseLines(months)) {
    if (l.monthId < from || l.monthId > upToMonth || l.key.length < 3 || GENERIC.has(l.key) || NOT_PLACES.has(l.identity)) continue;
    const first = l.key.split(' ').slice(0, 2).join(' ');
    const p = places.get(first) ?? { name: l.note.split(' — ')[0], total: 0, times: 0 };
    p.total += l.amount;
    p.times += 1;
    places.set(first, p);
  }
  return [...places.values()].filter((p) => p.times >= 3).map((p) => ({ ...p, name: p.name.charAt(0).toUpperCase() + p.name.slice(1), total: r2(p.total) })).sort((a, b) => b.total - a.total).slice(0, count);
}

/** Shared payments (your half counted) and money repaid to others, per year. */
export function sharedCosts(months: MonthRecord[], year: number) {
  let shared = 0, full = 0, repaid = 0, count = 0;
  for (const m of months) {
    if (!m.id.startsWith(`${year}-`)) continue;
    for (const tx of m.transactions) {
      if (tx.kind === 'income') continue;
      let tags: string[] = [];
      try { tags = tx.raw?.tags_json ? JSON.parse(tx.raw.tags_json) : []; } catch { tags = []; }
      if (tags.includes('shared')) {
        shared += tx.amount; count += 1;
        try { full += Number(JSON.parse(tx.raw?.source_fields_json ?? '{}').full_amount ?? tx.amount * 2); } catch { full += tx.amount * 2; }
      }
      const about = `${tx.subcategory ?? ''} ${tx.raw?.original_category ?? ''} ${tx.raw?.original_description ?? ''}`;
      if (/repaid|spent by others|final amount/i.test(about) && !/tax/i.test(about)) repaid += tx.amount;
    }
  }
  return { shared: r2(shared), full: r2(full), count, repaid: r2(repaid) };
}

/** Usual income: logged income, else the month's planned income, over the last six months that had either. */
export function usualIncome(months: MonthRecord[], beforeMonth: string) {
  const values = [...months]
    .filter((m) => m.id < beforeMonth)
    .sort((a, b) => b.id.localeCompare(a.id))
    .map((m) => sum(m.transactions.filter((t) => t.kind === 'income').map((t) => t.amount)) || Number(m.monthlyLimit) || 0)
    .filter((v) => v > 0)
    .slice(0, 6);
  return values.length >= 2 ? r2(median(values)) : null;
}

/** When a goal is reached saving `perMonth`, from `today`. */
export function goalReachedBy(remaining: number, perMonth: number, today = new Date()) {
  if (remaining <= 0) return today;
  if (perMonth <= 0) return null;
  const monthsNeeded = Math.ceil(remaining / perMonth);
  return new Date(today.getFullYear(), today.getMonth() + monthsNeeded, 1);
}

/** Expenses logged often with the same note and amount: one-tap favourites, most used first. */
/**
 * The last payments made (this month and the one before), newest first, one per payment kind (name, amount and
 * category), so the same one can be added again with a tap. Refunds aren't offered.
 */
export function recentPayments(months: MonthRecord[], monthId: string, count = 4) {
  const prev = addMonthId(monthId, -1);
  const seen = new Set<string>();
  const out: { note: string; amount: number; identity: string; subcategory?: string }[] = [];
  const txs = months
    .filter((m) => m.id === monthId || m.id === prev)
    .flatMap((m) => m.transactions.filter((x) => x.kind !== 'income' && x.amount > 0).map((x) => ({ x, category: m.categories.find((c) => c.id === x.categoryId) })))
    .filter((r) => !!r.category)
    .sort((a, b) => b.x.happenedAt.localeCompare(a.x.happenedAt));
  for (const { x, category } of txs) {
    const note = transactionLabel(x);
    const identity = categoryIdentity(category!);
    const key = `${note.toLowerCase()}|${(x.subcategory ?? '').toLowerCase()}|${x.amount.toFixed(2)}|${identity}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ note, amount: x.amount, identity, ...(x.subcategory ? { subcategory: x.subcategory } : {}) });
    if (out.length >= count) break;
  }
  return out;
}

export function favourites(months: MonthRecord[], upToMonth: string, count = 6) {
  const from = addMonthId(upToMonth, -5);
  const seen = new Map<string, { note: string; amount: number; identity: string; subcategory?: string; times: number }>();
  for (const l of expenseLines(months)) {
    if (l.monthId < from || l.monthId > upToMonth || l.key.length < 2 || !l.identity) continue;
    const k = `${l.key}|${l.amount.toFixed(2)}|${l.identity}`;
    const f = seen.get(k) ?? { note: l.note.split(' — ')[0], amount: l.amount, identity: l.identity, ...(l.subcategory ? { subcategory: l.subcategory } : {}), times: 0 };
    f.times += 1;
    seen.set(k, f);
  }
  return [...seen.values()].filter((f) => f.times >= 3).sort((a, b) => b.times - a.times).slice(0, count);
}

/** The weekly summary's text for `monthId`: what's left overall and the category closest to running out. */
export function weeklySummaryText(month: MonthRecord | undefined, today: Date, money: (n: number) => string, t: (key: string, values?: Record<string, string | number>) => string) {
  if (!month || !month.categories.length) return null;
  const spentIn = (id: string) => month.transactions.filter((x) => x.kind !== 'income' && x.categoryId === id).reduce((s, x) => s + x.amount, 0);
  const planned = sum(month.categories.map((c) => c.planned));
  const spent = sum(month.transactions.filter((x) => x.kind !== 'income').map((x) => x.amount));
  // Including today, like Home's "days left".
  const days = daysLeftInPeriod(monthPeriod(month.id), today) ?? 0;
  const tight = month.categories
    .filter((c) => c.planned > 0 && c.bucket === 'wants')
    .map((c) => ({ name: c.name, left: c.planned - spentIn(c.id), ratio: (c.planned - spentIn(c.id)) / c.planned }))
    .sort((a, b) => a.ratio - b.ratio)[0];
  const overall = t('{left} left with {days} days to go.', { left: money(planned - spent), days });
  return tight ? `${overall} ${t('{name}: {left} left.', { name: tight.name, left: money(tight.left) })}` : overall;
}

export type AmountGuess = { categoryId: string; subcategory?: string; count: number };

/**
 * The category an amount probably belongs to, before any note is typed: payments within 10% (at least €1) of it in
 * the last six months, counted per category, with same-weekday ones counting a bit more. A guess only when at
 * least 3 alike payments exist and two thirds of them went to one category.
 */
export function guessByAmount(months: MonthRecord[], month: MonthRecord, amount: number, date: Date): AmountGuess | null {
  if (!(amount > 0)) return null;
  const from = addMonthId(month.id, -6);
  const near = Math.max(1, amount * 0.1);
  const weekday = date.getDay();
  const votes = new Map<string, { weight: number; count: number; subs: Map<string, number> }>();
  let total = 0;
  for (const l of expenseLines(months.filter((m) => m.id >= from && m.id <= month.id))) {
    if (!l.identity || Math.abs(l.amount - amount) > near) continue;
    const weight = new Date(l.date).getDay() === weekday ? 1.5 : 1;
    const v = votes.get(l.identity) ?? { weight: 0, count: 0, subs: new Map() };
    v.weight += weight;
    v.count += 1;
    if (l.subcategory) v.subs.set(l.subcategory, (v.subs.get(l.subcategory) ?? 0) + 1);
    votes.set(l.identity, v);
    total += weight;
  }
  const [identity, best] = [...votes.entries()].sort((a, b) => b[1].weight - a[1].weight)[0] ?? [];
  if (!best || best.count < 3 || best.weight / total < 2 / 3) return null;
  const category = month.categories.find((c) => categoryIdentity(c) === identity);
  if (!category) return null;
  // The subcategory too when nearly all of them shared one.
  const [sub, subCount] = [...best.subs.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  const subcategory = sub && subCount! / best.count >= 0.8 ? category.subcategories.find((s) => s.toLowerCase() === sub.toLowerCase()) : undefined;
  return { categoryId: category.id, ...(subcategory ? { subcategory } : {}), count: best.count };
}

/** The month's categories, most used in the last three months first (ties keep the budget's order). */
export function categoriesByUse(months: MonthRecord[], month: MonthRecord): Category[] {
  const from = addMonthId(month.id, -2);
  const uses = new Map<string, number>();
  for (const l of expenseLines(months.filter((m) => m.id >= from && m.id <= month.id))) if (l.identity) uses.set(l.identity, (uses.get(l.identity) ?? 0) + 1);
  return month.categories
    .map((c, i) => ({ c, i, n: uses.get(categoryIdentity(c)) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.c);
}

/**
 * A category's subcategories for the add sheet: this month's own, then the ones it had in the last three months
 * (a month made from a file may list only the lines it planned, so "Rent" would otherwise vanish).
 */
export function subcategoriesWithHistory(months: MonthRecord[], month: MonthRecord, categoryId: string | undefined): string[] {
  const category = month.categories.find((c) => c.id === categoryId);
  if (!category) return [];
  const names = [...category.subcategories];
  const seen = new Set(names.map((s) => s.toLowerCase()));
  const identity = categoryIdentity(category);
  const from = addMonthId(month.id, -3);
  const earlier = months.filter((m) => m.id >= from && m.id < month.id).sort((a, b) => b.id.localeCompare(a.id));
  for (const m of earlier) {
    const same = m.categories.find((c) => categoryIdentity(c) === identity);
    if (!same) continue;
    for (const s of same.subcategories) if (!seen.has(s.toLowerCase())) (seen.add(s.toLowerCase()), names.push(s));
  }
  return names;
}
