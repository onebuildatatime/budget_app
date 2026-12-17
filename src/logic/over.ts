/**
 * Whether spending is over its plan by enough to matter: more than €5 or 2% of the plan, whichever is bigger.
 * A few cents or euros over (a rounded transfer, a price that moved) reads as on budget, so red only shows when
 * it means something.
 */
export function isOver(spent: number, planned: number): boolean {
  if (planned <= 0) return false;
  return spent - planned > Math.max(5, planned * 0.02);
}

const SAVINGS = /sav|invest|emergency|pension|retire|spar|ahorro|épargne|epargne|poupan/i;

/** A category money is put into (savings, investments): going above its plan is saving more, not overspending. */
export const isSavingsCategory = (c: { bucket?: string; name: string; saving?: boolean }) => c.saving ?? (c.bucket === 'savings' || SAVINGS.test(c.name));
