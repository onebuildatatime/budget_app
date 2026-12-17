import { useBudgetStore } from '../store/useBudgetStore';
import { withSkips } from '../logic/skips';
import { tidyMonth } from '../logic/tidy';
import { dropEmptyLines, repairSheetLineBudgets } from '../logic/sheetRepair';
import { budgetMonthFor } from '../logic/period';
import { linkCategoryKeys } from '../logic/sameCategory';
import { refundsIntoCategories } from '../logic/refunds';
import { useToast } from './Toast';
import { tr, trn } from '../i18n';

// Months already looked at (by object), so a change only re-checks the months it touched.
const checked = new WeakSet<object>();
const SHEET_REPAIR = 'once:sheet-line-budgets';
const CARRIED_LINES = 'once:drop-carried-lines';

/**
 * Makes the active budget's sure fixes (the same imported row twice, a line repeated in other capitals) and says so,
 * with Undo. Undone changes are remembered and not redone. Guesses from resemblance wait in Insights › Plan for review.
 */
export function tidyNow() {
  const state = useBudgetStore.getState();
  const skip = new Set(state.settings.tidySkip ?? []);
  let removed = 0;
  const keys: string[] = [];
  // One-off repairs, each run once and never again: made-up line budgets from older imports, and the empty lines an
  // older carry-over copied into the month under way.
  const done = state.settings.repaired ?? [];
  const repairOnce = state.months.length > 0 && !done.includes(SHEET_REPAIR);
  const dropOnce = state.months.length > 0 && !done.includes(CARRIED_LINES);
  if (repairOnce || dropOnce) state.updateSettings({ repaired: [...new Set([...done, SHEET_REPAIR, CARRIED_LINES])] });
  let carried = repairOnce ? repairSheetLineBudgets(state.months) : state.months;
  if (dropOnce) carried = dropEmptyLines(carried, budgetMonthFor());
  // Refunds an older version stored as income go back to their categories (in whichever budget is open).
  carried = refundsIntoCategories(carried);
  // Categories added without a key (a sheet import, one made by hand) are linked to last month's alike category.
  carried = linkCategoryKeys(carried);
  const linesCarried = carried.some((m, i) => m !== state.months[i]);
  const months = carried.map((m) => {
    if (checked.has(m)) return m;
    const r = tidyMonth(m, skip, 'sure');
    checked.add(r.month);
    if (!r.keys.length) return m;
    removed += r.removed;
    keys.push(...r.keys);
    return r.month;
  });
  if (!keys.length) {
    if (linesCarried) state.updateState({ months });
    return;
  }
  const before = state.months;
  state.updateState({ months });
  if (!removed) return; // Only a line's spelling was joined: nothing worth a message.
  useToast.getState().show(trn(removed, 'Removed {n} payment counted twice', 'Removed {n} payments counted twice'), 'info', {
    label: tr('Undo'),
    run: () => {
      const now = useBudgetStore.getState();
      now.updateSettings({ tidySkip: withSkips(now.settings.tidySkip, keys, budgetMonthFor()) });
      now.updateState({ months: before });
    },
  });
}

/** Tidies now and again shortly after any change to the months (an import, a merge, a sync). */
export function startAutoTidy() {
  tidyNow();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = useBudgetStore.subscribe((s, prev) => {
    if (s.months === prev.months) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(tidyNow, 1500);
  });
  return () => {
    if (timer) clearTimeout(timer);
    unsubscribe();
  };
}
