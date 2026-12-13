import { useMemo } from 'react';
import type { Goal } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { materializeBooks, type BudgetBook } from '../logic/books';
import { goalLeft, tripsPaidFrom } from '../logic/tripFund';
import { tripSummaries, type TripSummary } from '../logic/trips';

/** Every trip, newest first: trip budgets and trips kept as lines of the monthly budget. */
export function useTripSummaries(): TripSummary[] {
  const books = useBooks();
  const choices = useBudgetStore((s) => s.settings.tripLines);
  return useMemo(() => tripSummaries(books, choices ?? {}), [books, choices]);
}

/** Every budget with its real months (the open one's live in the store's top level). */
export function useBooks(): BudgetBook[] {
  const budgets = useBudgetStore((s) => s.budgets);
  const activeBudgetId = useBudgetStore((s) => s.activeBudgetId);
  const months = useBudgetStore((s) => s.months);
  const preferences = useBudgetStore((s) => s.preferences);
  const activeMonthId = useBudgetStore((s) => s.activeMonthId);
  return useMemo(
    () => materializeBooks({ budgets, activeBudgetId, months, preferences, activeMonthId }),
    [budgets, activeBudgetId, months, preferences, activeMonthId],
  );
}

/** What's left in each goal (after trips paid from it), and the trips each pays for. */
export function useGoalMoney() {
  const books = useBooks();
  return useMemo(
    () => ({
      left: (g: Goal) => goalLeft(g, books),
      trips: (g: Goal) => tripsPaidFrom(g.id, books),
    }),
    [books],
  );
}
