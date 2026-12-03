import { useBudgetStore } from '../store/useBudgetStore';
import { tidyMonth } from '../logic/tidy';
import { carryLines } from '../logic/carryLines';
import { repairSheetLineBudgets } from '../logic/sheetRepair';
import { useToast } from './Toast';
import { tr, trn } from '../i18n';

// Months already looked at (by object), so a change only re-checks the months it touched.
const checked = new WeakSet<object>();
const SHEET_REPAIR = 'once:sheet-line-budgets';

/** Cleans up the active budget's months and says so, with Undo. Undone changes are remembered and not redone. */
export function tidyNow() {
  const state = useBudgetStore.getState();
  const skip = new Set(state.settings.tidySkip ?? []);
  let combined = 0;
  let removed = 0;
  const keys: string[] = [];
  // Last month's lines carry into this month and later ones, quietly.
  const today = new Date();
  const thisMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  // Made-up line budgets from older imports are undone once, and never again: a budget set afterwards is the user's.
  const repairOnce = state.months.length > 0 && !(state.settings.repaired ?? []).includes(SHEET_REPAIR);
  if (repairOnce) state.updateSettings({ repaired: [...(state.settings.repaired ?? []), SHEET_REPAIR] });
  const carried = carryLines(repairOnce ? repairSheetLineBudgets(state.months) : state.months, thisMonth, skip);
  const linesCarried = carried.some((m, i) => m !== state.months[i]);
  const months = carried.map((m) => {
    if (checked.has(m)) return m;
    const r = tidyMonth(m, skip);
    checked.add(r.month);
    if (!r.keys.length) return m;
    combined += r.combined;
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
  const parts = [
    removed ? trn(removed, 'Removed {n} payment counted twice', 'Removed {n} payments counted twice') : '',
    combined ? trn(combined, 'Combined {n} duplicate category', 'Combined {n} duplicate categories') : '',
  ].filter(Boolean);
  if (!parts.length) return; // Only unused subcategory names went: nothing worth a message.
  useToast.getState().show(parts.join(' · '), 'info', {
    label: tr('Undo'),
    run: () => {
      const now = useBudgetStore.getState();
      now.updateSettings({ tidySkip: [...(now.settings.tidySkip ?? []), ...keys].slice(-500) });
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
