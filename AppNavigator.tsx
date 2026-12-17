import React, { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Linking, View } from 'react-native';
import { useBudgetStore, useActiveBook } from './src/store/useBudgetStore';
import { useImportNavigation } from './src/store/useImportNavigation';
import { rollForward } from './src/logic/rollover';
import { applyGoalContribution } from './src/logic/goals';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { LockScreen } from './src/screens/LockScreen';
import { cancelDailyReminder, isNative, scheduleWeeklySummary } from './src/logic/device';
import { weeklySummaryText } from './src/logic/smart';
import { buildBackup } from './src/logic/backup';
import { writeAutoBackup } from './src/logic/files';
import { backupFailed } from './src/ui/safetyBackup';
import { toDateKey, budgetMonthFor } from './src/logic/period';
import { parseAddLink, type ExpenseDraft } from './src/logic/links';
import { addMonths, currency, type Transaction } from './budgetModel';
import { HomeScreen } from './src/screens/HomeScreen';
import { InsightsScreen } from './src/screens/InsightsScreen';
import { GoalsScreen } from './src/screens/GoalsScreen';
import { MenuScreen } from './src/screens/MenuScreen';
import { BudgetEditorScreen } from './src/screens/BudgetEditorScreen';
import { BudgetsScreen } from './src/screens/BudgetsScreen';
import { CategoryScreen } from './src/screens/CategoryScreen';
import { AccountsScreen } from './src/screens/AccountsScreen';
import { AddTransactionSheet } from './src/screens/AddTransactionSheet';
import { NewBudgetSheet } from './src/screens/NewBudgetSheet';
import { CurrencySheet } from './src/screens/CurrencySheet';
import { BudgetSwitcherSheet } from './src/screens/BudgetSwitcherSheet';
import { TabBar, type TabName } from './src/ui/TabBar';
import { usePalette } from './src/ui/theme';
import { startAutoTidy } from './src/ui/autoTidy';
import { startWidgetSync } from './src/ui/widgetSync';
import { ToastHost, useToast } from './src/ui/Toast';
import { type ImportedFile } from './src/logic/csvImport';
import { pickImportFiles } from './src/logic/importFile';
import { ImportSheet } from './src/screens/CsvImportSheet';
import { tr } from './src/i18n';
import { SyncConflictSheet } from './src/screens/SyncConflictSheet';
import { syncNow } from './src/logic/sync';
import { setLanguage } from './src/i18n';

type Route =
  | { name: 'BudgetEditor' }
  | { name: 'Budgets' }
  | { name: 'Category'; categoryId: string }
  | { name: 'Accounts' }
  ;

export function AppNavigator() {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const activeMonthId = useBudgetStore((s) => s.activeMonthId);
  const budgetCount = useBudgetStore((s) => s.budgets.length);
  const activeBudgetId = useBudgetStore((s) => s.activeBudgetId);
  const importDestination = useImportNavigation((s) => s.destination);
  const onboarded = useBudgetStore((s) => s.onboarded);
  const markOnboarded = useBudgetStore((s) => s.markOnboarded);
  const updateState = useBudgetStore((s) => s.updateState);
  const isTrip = useActiveBook()?.kind === 'trip';
  const lockEnabled = useBudgetStore((s) => s.settings.lock) && isNative;
  const language = useBudgetStore((s) => s.settings.language);
  const syncEnabled = useBudgetStore((s) => s.settings.icloud.enabled);
  // Before rendering anything, so every screen reads the chosen language.
  setLanguage(language);

  const [hydrated, setHydrated] = useState(() => useBudgetStore.persist.hasHydrated());
  const [tab, setTab] = useState<TabName>('Home');
  const [openPlan, setOpenPlan] = useState(0);
  const [openYear, setOpenYear] = useState<{ n: number; year: number } | undefined>();
  const [stack, setStack] = useState<Route[]>([]);
  const [selectedMonthId, setSelectedMonthId] = useState<string | null>(null);
  const [txSheet, setTxSheet] = useState<{ transaction: Transaction | null; draft?: ExpenseDraft } | null>(null);
  const [newBudgetFor, setNewBudgetFor] = useState<string | null>(null);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [importFiles, setImportFiles] = useState<ImportedFile[] | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState<false | 'list' | 'new'>(false);
  const [locked, setLocked] = useState<boolean | null>(null);
  const backgroundedAt = useRef<number | null>(null);

  // Goals and accounts are shared by all budgets and outlive them, so they don't count: deleting the last
  // budget leads back to the start screen, and the next budget keeps them.
  const hasData = budgetCount > 1 || months.some((m) => m.categories.length > 0 || m.transactions.length > 0);
  const needsOnboarding = hydrated && !onboarded && !hasData;

  useEffect(() => {
    if (hydrated) return;
    const unsubscribe = useBudgetStore.persist.onFinishHydration(() => setHydrated(true));
    if (useBudgetStore.persist.hasHydrated()) setHydrated(true);
    return unsubscribe;
  }, [hydrated]);

  // Lock on launch, and again after more than 15 seconds in the background.
  useEffect(() => {
    if (hydrated && locked === null) setLocked(lockEnabled);
  }, [hydrated, locked, lockEnabled]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        backgroundedAt.current = Date.now();
        runAutoBackup();
        refreshWeeklySummary();
        void syncNow();
      } else if (next === 'active' && backgroundedAt.current !== null) {
        const away = Date.now() - backgroundedAt.current;
        backgroundedAt.current = null;
        if (useBudgetStore.getState().settings.lock && isNative && away > 15000) setLocked(true);
        syncNow();
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (hydrated && onboarded) {
      runAutoBackup();
      refreshWeeklySummary();
    }
  }, [hydrated, onboarded]);

  // Payments counted twice and duplicate categories are cleaned up by themselves, on launch and after changes.
  useEffect(() => (hydrated && onboarded ? startAutoTidy() : undefined), [hydrated, onboarded]);
  // The Home Screen widget's numbers, kept current.
  useEffect(() => (hydrated && onboarded ? startWidgetSync() : undefined), [hydrated, onboarded]);

  // Pick up changes made on the user's other devices when the app opens.
  useEffect(() => {
    if (hydrated && onboarded && syncEnabled) syncNow();
  }, [hydrated, onboarded, syncEnabled]);

  // The daily reminder was removed: stop one still scheduled from an earlier version.
  useEffect(() => {
    if (hydrated) cancelDailyReminder().catch(() => undefined);
  }, [hydrated]);

  // Installs from before onboarding existed already have data: never show them the welcome screen.
  useEffect(() => {
    if (hydrated && !onboarded && hasData) markOnboarded();
  }, [hydrated, onboarded, hasData, markOnboarded]);

  // Carry the immediately preceding monthly budget into the current month when the app opens.
  useEffect(() => {
    if (!hydrated || !onboarded || isTrip) return;
    const state = useBudgetStore.getState();
    const result = rollForward(state.months, budgetMonthFor(), state.goals);
    if (!result) return;
    let nextGoals = state.goals;
    for (const month of result.created) {
      for (const tx of month.transactions) {
        nextGoals = applyGoalContribution(nextGoals, month.categories, undefined, tx);
      }
    }
    updateState({ months: result.months, goals: nextGoals });
  }, [hydrated, onboarded, activeBudgetId, isTrip, updateState]);

  useEffect(() => {
    setSelectedMonthId(null);
    setStack([]);
  }, [activeBudgetId]);

  useEffect(() => {
    if (!importDestination || importDestination.budgetId !== activeBudgetId) return;
    setSelectedMonthId(importDestination.monthId);
    setStack([]);
    setTab('Home');
    useImportNavigation.getState().clear();
  }, [activeBudgetId, importDestination]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length === 0) return false;
      setStack((s) => s.slice(0, -1));
      return true;
    });
    return () => sub.remove();
  }, [stack.length]);

  // "Add an expense in Budget Buddy" (Siri, Shortcuts): open the add sheet on the current month with the amount filled in.
  const ready = hydrated && !needsOnboarding;
  useEffect(() => {
    if (!ready) return;
    const open = (url: string | null) => {
      const draft = url ? parseAddLink(url) : null;
      if (!draft) return;
      setSelectedMonthId(null);
      setStack([]);
      setTab('Home');
      setTxSheet({ transaction: null, draft });
    };
    Linking.getInitialURL().then(open).catch(() => undefined);
    const subscription = Linking.addEventListener('url', ({ url }) => open(url));
    return () => subscription.remove();
  }, [ready]);

  if (!hydrated || (!onboarded && hasData)) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
  if (needsOnboarding) return <OnboardingScreen />;
  if (locked === null) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
  if (locked) return <LockScreen onUnlocked={() => setLocked(false)} />;

  const monthIds = new Set(months.map((m) => m.id));
  const currentMonthId = budgetMonthFor();
  const defaultMonthId = isTrip
    ? (months[0]?.id ?? currentMonthId)
    : monthIds.has(currentMonthId)
    ? currentMonthId
    : monthIds.has(activeMonthId)
      ? activeMonthId
      : (months[months.length - 1]?.id ?? currentMonthId);
  const monthId = isTrip ? defaultMonthId : (selectedMonthId ?? defaultMonthId);
  const monthExists = monthIds.has(monthId);

  const nextFreeMonth = () => {
    let id = monthId;
    while (monthIds.has(id)) id = addMonths(id, 1);
    return id;
  };

  const push = (route: Route) => setStack((s) => [...s, route]);
  const pop = () => setStack((s) => s.slice(0, -1));
  const openMonth = (id: string) => {
    setSelectedMonthId(id);
    setStack([]);
    setTab('Home');
  };
  const openNewBudget = () => setNewBudgetFor(nextFreeMonth());
  const openBudgets = () => push({ name: 'Budgets' });
  const editTransaction = (transaction: Transaction) => setTxSheet({ transaction });
  const editBudget = () => push({ name: 'BudgetEditor' });
  const openCsvImport = async () => {
    try {
      const files = await pickImportFiles();
      if (files) setImportFiles(files);
    } catch (e) {
      useToast.getState().show(e instanceof Error ? e.message : tr('Something went wrong.'), 'warning');
    }
  };

  const route = stack[stack.length - 1];
  let screen: React.ReactNode = null;

  if (route?.name === 'BudgetEditor') {
    screen = <BudgetEditorScreen key={monthId} monthId={monthId} onBack={pop} />;
  } else if (route?.name === 'Budgets') {
    screen = <BudgetsScreen viewingMonthId={monthId} onBack={pop} onOpen={openMonth} onCreate={openNewBudget} />;
  } else if (route?.name === 'Category') {
    screen = (
      <CategoryScreen
        monthId={monthId}
        categoryId={route.categoryId}
        onBack={pop}
        onEditBudget={editBudget}
        onEditTransaction={editTransaction}
        onAddExpense={(subcategory) =>
          setTxSheet({ transaction: null, draft: { amount: '', note: '', categoryId: route.categoryId, subcategory } })
        }
      />
    );
  } else if (route?.name === 'Accounts') {
    screen = <AccountsScreen onBack={pop} />;
  }

  return (
    // Keyed by language so every screen re-renders with the new text when it changes.
    <View key={language} style={{ flex: 1, backgroundColor: p.bg }}>
      {screen ?? (
        <>
          <View style={{ flex: 1 }}>
            {tab === 'Home' && (
              <HomeScreen
                monthId={monthId}
                onMonthChange={setSelectedMonthId}
                onOpenBudgets={openBudgets}
                onOpenSwitcher={() => setSwitcherOpen('list')}
                onCreateBudget={() => setNewBudgetFor(monthId)}
                onEditBudget={editBudget}
                onOpenCategory={(categoryId) => push({ name: 'Category', categoryId })}
                onImportCsv={openCsvImport}
                onEditTransaction={editTransaction}
                onOpenPlan={() => {
                  setOpenPlan((n) => n + 1);
                  setTab('Spend');
                }}
                onOpenYear={(year) => {
                  setOpenYear((x) => ({ n: (x?.n ?? 0) + 1, year }));
                  setTab('Spend');
                }}
              />
            )}
            {tab === 'Spend' && (
              <InsightsScreen
                openPlan={openPlan}
                openYear={openYear}
                monthId={monthId}
                onMonthChange={setSelectedMonthId}
                onOpenBudgets={openBudgets}
                onOpenCategory={(categoryId) => push({ name: 'Category', categoryId })}
                onOpenSwitcher={() => setSwitcherOpen('list')}
                onEditTransaction={editTransaction}
              />
            )}
            {tab === 'Goals' && <GoalsScreen />}
            {tab === 'Menu' && (
              <MenuScreen
                monthId={monthId}
                onOpenBudgets={openBudgets}
                onOpenSwitcher={() => setSwitcherOpen('list')}
                onEditBudget={editBudget}
                onOpenAccounts={() => push({ name: 'Accounts' })}
                onOpenCurrency={() => setCurrencyOpen(true)}
              />
            )}
          </View>
          <TabBar
            current={tab}
            onSelect={setTab}
            onAdd={() => (monthExists ? setTxSheet({ transaction: null }) : setNewBudgetFor(monthId))}
          />
        </>
      )}

      <AddTransactionSheet
        visible={!!txSheet}
        monthId={monthId}
        transaction={txSheet?.transaction}
        draft={txSheet?.draft}
        onClose={() => setTxSheet(null)}
      />
      <NewBudgetSheet
        visible={newBudgetFor !== null}
        initialMonthId={newBudgetFor ?? monthId}
        onClose={() => setNewBudgetFor(null)}
        onImport={() => {
          setNewBudgetFor(null);
          // iOS can't show the file picker while the sheet is still closing.
          setTimeout(openCsvImport, 450);
        }}
        onCreated={(id, openEditor) => {
          setNewBudgetFor(null);
          openMonth(id);
          if (openEditor) setStack([{ name: 'BudgetEditor' }]);
        }}
      />
      <CurrencySheet visible={currencyOpen} onClose={() => setCurrencyOpen(false)} />
      {importFiles && <ImportSheet files={importFiles} onClose={() => setImportFiles(null)} onImported={(count, planOnly) => {
        setImportFiles(null);
        useToast.getState().show(planOnly ? tr('Budget created.') : tr('{n} transactions added.', { n: count }), 'success');
      }} />}
      <ToastHost />
      <BudgetSwitcherSheet
        visible={switcherOpen !== false}
        startInNew={switcherOpen === 'new'}
        monthId={monthId}
        onClose={() => setSwitcherOpen(false)}
        onImport={() => {
          setSwitcherOpen(false);
          // iOS can't show the file picker while the sheet is still closing.
          setTimeout(openCsvImport, 450);
        }}
      />
      <SyncConflictSheet />
    </View>
  );
}

/** Rewrites the Sunday summary with this month's latest numbers, when it's turned on. Never throws. */
export function refreshWeeklySummary() {
  const state = useBudgetStore.getState();
  if (!isNative || !state.settings.weeklySummary) return;
  const month = state.months.find((m) => m.id === budgetMonthFor());
  const body = weeklySummaryText(month, new Date(), (n) => currency(n, state.preferences.currencyCode), tr);
  if (body) void scheduleWeeklySummary(body).catch(() => undefined);
}

/** Writes at most one automatic backup per day, when enabled. Never throws. */
function runAutoBackup() {
  const state = useBudgetStore.getState();
  const today = toDateKey(new Date());
  if (!isNative || !state.onboarded || !state.settings.autoBackup || state.settings.lastAutoBackup === today) return;
  try {
    writeAutoBackup(JSON.stringify(buildBackup(state)), today);
    state.updateSettings({ lastAutoBackup: today, lastBackupAt: Date.now() });
  } catch {
    // A failed automatic backup never interrupts the app: it's reported, and the next launch retries.
    backupFailed();
  }
}
