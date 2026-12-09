import type { Category } from '../../budgetModel';

/**
 * A category of bills (rent, insurance, subscriptions): each line is paid once a month, in full. Known by being
 * marked as repeating or by its name.
 */
export const isBillsCategory = (c: Pick<Category, 'name' | 'recurring'>) =>
  !!c.recurring || /\b(fixed|recurring|bills?|subscriptions?)\b/i.test(c.name);
