import { useBudgetStore } from '../store/useBudgetStore';
import { useToast } from './Toast';
import { tr } from '../i18n';
import type { BudgetAppState } from '../../budgetModel';

/**
 * Applies a delete straight away and offers Undo on the message, so a swipe needs no confirmation. Undo puts
 * the active budget's months and the goals back as they were.
 */
export function deleteWithUndo(name: string, change: (state: BudgetAppState) => Partial<BudgetAppState>) {
  const state = useBudgetStore.getState();
  const before = { months: state.months, goals: state.goals };
  state.updateState(change(state));
  useToast.getState().show(tr('{name} deleted', { name }), 'info', {
    label: tr('Undo'),
    run: () => useBudgetStore.getState().updateState(before),
  });
}
