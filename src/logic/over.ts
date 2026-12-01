/**
 * Whether spending is over its plan by enough to matter: more than €5 or 2% of the plan, whichever is bigger.
 * A few cents or euros over (a rounded transfer, a price that moved) reads as on budget, so red only shows when
 * it means something.
 */
export function isOver(spent: number, planned: number): boolean {
  if (planned <= 0) return false;
  return spent - planned > Math.max(5, planned * 0.02);
}

/** Over by a little: past the plan but within the tolerance of `isOver`. */
export function isSlightlyOver(spent: number, planned: number): boolean {
  return planned > 0 && spent > planned + 0.005 && !isOver(spent, planned);
}
