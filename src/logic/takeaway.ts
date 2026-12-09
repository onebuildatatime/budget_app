import { isOver, isSavingsCategory } from './over';
import { tr, trn } from '../i18n';

type Row = { name: string; spent: number; planned: number };

/**
 * What a chart of categories (or months) says, in one or two plain sentences, for people who don't read charts:
 * how much of the budget went, where most of it went, and what went over.
 */
export function rowsTakeaway(rows: Row[], money: (n: number) => string, by: 'category' | 'month' = 'category'): string | undefined {
  const live = rows.filter((r) => r.spent > 0 || r.planned > 0);
  if (!live.length) return undefined;
  const spent = live.reduce((s, r) => s + r.spent, 0);
  const planned = live.reduce((s, r) => s + r.planned, 0);
  const top = live.reduce((a, b) => (b.spent > a.spent ? b : a));
  // Saving more than planned isn't going over.
  const over = live.filter((r) => r.planned > 0 && isOver(r.spent, r.planned) && !(by === 'category' && isSavingsCategory(r)));
  const parts = [planned > 0 ? tr('You spent {spent} of {planned}.', { spent: money(spent), planned: money(planned) }) : tr('You spent {spent}.', { spent: money(spent) })];
  if (live.length > 1 && top.spent > 0) parts.push(by === 'month' ? tr('{name} cost the most.', { name: top.name }) : tr('Most went to {name}.', { name: top.name }));
  if (planned > 0) {
    if (!over.length) parts.push(tr('Nothing went over budget.'));
    else if (over.length <= 2) parts.push(tr('Over budget: {list}.', { list: over.map((r) => r.name).join(', ') }));
    else parts.push(trn(over.length, '{n} went over budget.', '{n} went over budget.'));
  }
  return parts.join(' ');
}
