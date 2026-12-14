import React, { useState } from 'react';
import { View } from 'react-native';
import { useActiveBook } from '../store/useBudgetStore';
import { type Transaction } from '../../budgetModel';
import { usePalette } from '../ui/theme';
import { Screen, LargeTitle, Segmented } from '../ui/primitives';
import { BudgetPill } from '../ui/BudgetPill';
import { tr } from '../i18n';
import { PlanView } from './PlanView';
import { styles } from './insights/styles';
import { MonthView } from './insights/MonthView';
import { YearView } from './insights/YearView';

type View_ = 'month' | 'year' | 'plan';

/**
 * Insights: how a month went (compared with the one before, by category and by day) with all its transactions,
 * and how the year is going: spent against planned, savings and goals, and patterns worth knowing.
 */
export function InsightsScreen({
  monthId,
  onMonthChange,
  onOpenBudgets,
  onOpenSwitcher,
  onOpenCategory,
  onEditTransaction,
  openPlan,
  openYear,
}: {
  /** Changes when Home asks for Plan, which then opens. */
  openPlan?: number;
  /** Changes when Home asks for a year (its review), which then opens. */
  openYear?: { n: number; year: number };
  monthId: string;
  onMonthChange: (id: string) => void;
  onOpenBudgets: () => void;
  onOpenSwitcher: () => void;
  onOpenCategory: (categoryId: string) => void;
  onEditTransaction: (tx: Transaction) => void;
}) {
  const p = usePalette();
  const book = useActiveBook();
  const trip = book?.kind === 'trip' ? book.trip : undefined;
  const [view, setView] = useState<View_>(openYear ? 'year' : openPlan ? 'plan' : 'month');
  const [seenPlan, setSeenPlan] = useState(openPlan);
  if (openPlan !== seenPlan) {
    setSeenPlan(openPlan);
    setView('plan');
  }
  const [year, setYear] = useState(() => openYear?.year ?? Number(monthId.slice(0, 4)));
  const [seenYear, setSeenYear] = useState(openYear);
  if (openYear !== seenYear) {
    setSeenYear(openYear);
    if (openYear) {
      setYear(openYear.year);
      setView('year');
    }
  }
  const current = trip ? 'month' : view;
  // Tabs stay mounted once opened, so going back to one is instant and keeps its place.
  const [visited, setVisited] = useState<View_[]>(['month']);
  if (!visited.includes(current)) setVisited([...visited, current]);
  const pane = (v: View_) => ({ flex: 1, display: current === v ? ('flex' as const) : ('none' as const) });

  return (
    <Screen>
      <LargeTitle right={<BudgetPill onPress={onOpenSwitcher} />}>{tr('Insights')}</LargeTitle>
      {!trip && (
        <View style={styles.controls}>
          <Segmented
            value={view}
            onChange={(v) => {
              if (v === 'year') setYear(Number(monthId.slice(0, 4)));
              setView(v);
            }}
            options={[
              { value: 'month', label: tr('Month') },
              { value: 'year', label: tr('Year') },
              { value: 'plan', label: tr('Plan') },
            ]}
          />
        </View>
      )}
      {visited.includes('plan') && (
        <View style={pane('plan')}>
          <PlanView monthId={monthId} p={p} />
        </View>
      )}
      {visited.includes('year') && (
        <View style={pane('year')}>
          <YearView
            year={year}
            onYear={setYear}
            p={p}
            onOpenMonth={(id) => {
              onMonthChange(id);
              setView('month');
            }}
          />
        </View>
      )}
      <View style={pane('month')}>
        <MonthView
          monthId={monthId}
          trip={trip}
          p={p}
          onMonthChange={onMonthChange}
          onOpenBudgets={onOpenBudgets}
          onOpenCategory={onOpenCategory}
          onEditTransaction={onEditTransaction}
        />
      </View>
    </Screen>
  );
}

