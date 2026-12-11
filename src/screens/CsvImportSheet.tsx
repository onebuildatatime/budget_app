import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { createEmptyMonth, currency as formatMoney, currencyOptions, getMonthLabel, isValidMonthId } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { rememberBillBudgets } from '../logic/bills';
import { addMissingCsvMonths, applyCsvImport, applyWorksheetMonths, type ImportedFile, importSteps, createCsvStarterBudget, createWorksheetBudget, csvStarterMonths, inferCsvDateOrder, isTripSheet, prepareCsvImport, worksheetBudgetMonth, suggestCsvMapping, type CsvDateOrder, type CsvDecimal, type CsvField, type CsvTable } from '../logic/csvImport';
import { guessCurrency } from './BudgetWizard';
import { appLocale } from '../logic/locale';
import { useImportNavigation } from '../store/useImportNavigation';
import { tr, trn } from '../i18n';
import { useBooks } from '../ui/useGoalMoney';
import { TripGoalPicker } from '../ui/TripGoalPicker';
import { Sheet } from '../ui/Sheet';
import { WorksheetBatchSheet } from './WorksheetBatchSheet';
import { YearFileSheet } from './YearFileSheet';
import { Button } from '../ui/primitives';
import { usePalette, type as t, space } from '../ui/theme';
import { budgetMonthFor, formatTripRange } from '../logic/period';
import { mergeBookMonths, type MergeMode } from '../logic/books';
import { backupBefore } from '../ui/safetyBackup';
import { useToast } from '../ui/Toast';
import { ImportReview } from '../ui/ImportReview';
import { importDiff, type ImportDiff } from '../logic/importDiff';

export function CsvImportSheet({ table, onClose, onImported, createBudget = false }: { table: CsvTable; onClose: () => void; onImported: (count: number, planOnly: boolean) => void; createBudget?: boolean }) {
  const p = usePalette();
  const bookId = useBudgetStore((s) => s.activeBudgetId);
  const book = useBudgetStore((s) => s.budgets.find((b) => b.id === s.activeBudgetId));
  const months = useBudgetStore((s) => s.months);
  const activeCurrency = useBudgetStore((s) => s.preferences.currencyCode);
  const [targetId] = useState(bookId);
  const isWorksheet = !!table.worksheet;
  const canAddToCurrent = isWorksheet && !createBudget && book?.kind !== 'trip';
  const [intoCurrent, setIntoCurrent] = useState(canAddToCurrent);
  const newBudget = createBudget || (isWorksheet && !intoCurrent);
  const [mapping, setMapping] = useState(() => suggestCsvMapping(table.headers, table.rows));
  const [planOnly, setPlanOnly] = useState(isWorksheet);
  const [targetMonth, setTargetMonth] = useState(() => isWorksheet ? worksheetBudgetMonth(table, inferCsvDateOrder(table, suggestCsvMapping(table.headers)))?.monthId ?? budgetMonthFor() : '');
  const [monthEdited, setMonthEdited] = useState(false);
  const [editMonth, setEditMonth] = useState(false);
  // When the month already has a budget: replace it with the file's, or add only what's new.
  const [existingMode, setExistingMode] = useState<MergeMode>('add');
  const [starterCurrency, setStarterCurrency] = useState(() => {
    const column = suggestCsvMapping(table.headers).currency;
    const values = column === null ? [] : [...new Set(table.rows.map((row) => row[column].trim().toUpperCase()).filter(Boolean))];
    return values.length === 1 && currencyOptions.some((option) => option.code === values[0]) ? values[0] : createBudget ? guessCurrency() : activeCurrency;
  });
  const currency = newBudget ? starterCurrency.trim().toUpperCase() : activeCurrency;
  const isTrip = !newBudget && book?.kind === 'trip';
  const [positiveIsIncome, setPositiveIsIncome] = useState(true);
  const [dateOrder, setDateOrder] = useState<CsvDateOrder>(() => inferCsvDateOrder(table, suggestCsvMapping(table.headers)));
  const [decimal, setDecimal] = useState<CsvDecimal>('dot');
  const detectedMonth = useMemo(() => worksheetBudgetMonth(table, dateOrder), [table, dateOrder]);
  // The month follows the dates (and the date order) until it's chosen by hand.
  useEffect(() => {
    if (isWorksheet && !monthEdited && detectedMonth) setTargetMonth(detectedMonth.monthId);
  }, [detectedMonth, monthEdited, isWorksheet]);
  const monthTaken = isWorksheet && intoCurrent && months.some((month) => month.id === targetMonth && (month.categories.length > 0 || month.transactions.length > 0));
  // A sheet for a month that's already here updates it by default (its payments and plan), with a review first.
  useEffect(() => {
    if (!monthTaken) return;
    setPlanOnly(false);
    setExistingMode('replace');
  }, [monthTaken]);
  const [error, setError] = useState('');
  // A trip's sheet ("UK trip", a few days long) can become a trip budget of its own, paid from a goal.
  const tripSheet = isWorksheet && !createBudget && isTripSheet(table.worksheet!);
  const [asTrip, setAsTrip] = useState(tripSheet);
  const [tripName, setTripName] = useState(table.worksheet?.title ?? '');
  // Importing a trip's sheet again updates that trip (same name or same dates) instead of adding another.
  const books = useBooks();
  const sameTrip = (() => {
    const ws = table.worksheet;
    if (!tripSheet || !ws) return undefined;
    const name = (ws.title ?? '').trim().toLowerCase();
    return books.find((b) => b.kind === 'trip' && ((!!name && b.name.trim().toLowerCase() === name) || (!!ws.period && b.trip?.start === ws.period.start && b.trip?.end === ws.period.end)));
  })();
  const [tripGoalId, setTripGoalId] = useState<string | undefined>(sameTrip?.goalId);
  // Shown before anything already in the budget changes; confirming imports from the latest data.
  const [review, setReview] = useState<ImportDiff | null>(null);
  const [selecting, setSelecting] = useState<CsvField | null>(null);
  const [showMapping, setShowMapping] = useState(() => {
    const initial = suggestCsvMapping(table.headers, table.rows);
    return initial.date === null || (initial.amount === null && (initial.debit === null || initial.credit === null));
  });
  const hasSlashDates = mapping.date !== null && table.rows.some((row) => /^\d{1,2}[\/-]\d{1,2}[\/-]\d{4}$/.test(row[mapping.date!]?.trim() ?? ''));
  const fields: { key: CsvField; label: string }[] = [
    { key: 'date', label: tr('Date') }, { key: 'amount', label: tr('Amount') },
    { key: 'debit', label: tr('Debit') }, { key: 'credit', label: tr('Credit') },
    { key: 'type', label: tr('Type') }, { key: 'category', label: tr('Category') },
    { key: 'subcategory', label: tr('Subcategory') },
    { key: 'note', label: tr('Note') }, { key: 'currency', label: tr('Currency') },
  ];
  const importMonths = useMemo(() => {
    const starter = csvStarterMonths(table, mapping, currency, dateOrder, isWorksheet ? targetMonth : undefined);
    return newBudget ? starter : isTrip ? months : [...months, ...starter.filter((candidate) => !months.some((month) => month.id === candidate.id))];
  }, [newBudget, isTrip, table, mapping, months, currency, dateOrder, isWorksheet, targetMonth]);
  /** Checks the choices, then imports straight away. */
  const importNow = () => {
    try {
      if (!currencyOptions.some((option) => option.code === currency)) throw new Error(tr('Enter a valid three-letter currency code.'));
      if (planOnly && isWorksheet) {
        if (!isValidMonthId(targetMonth)) throw new Error(tr('Enter a valid budget month in YYYY-MM format.'));
      } else prepareCsvImport(table, mapping, importMonths, currency, positiveIsIncome, dateOrder, decimal, isWorksheet ? targetMonth : undefined);
      setError('');
    }
    catch (e) { if (!isWorksheet) setShowMapping(true); setError(e instanceof Error ? e.message : tr('Something went wrong.')); return; }
    commit(true);
  };
  /** With `preview`, an import into the open budget only shows what it would change. */
  const commit = (preview = false) => {
    const state = useBudgetStore.getState();
    if (state.activeBudgetId !== targetId) { setError(tr('The selected budget changed. Please choose the file again.')); return; }
    try {
      if (createBudget && (state.onboarded || state.budgets.length > 1 || state.months.some((month) => Number(month.monthlyLimit) > 0 || month.categories.length > 0 || month.transactions.length > 0))) {
        throw new Error(tr('The selected budget changed. Please choose the file again.'));
      }
      const currentCurrency = newBudget ? currency : state.preferences.currencyCode;
      if (!currencyOptions.some((option) => option.code === currentCurrency)) throw new Error(tr('Enter a valid three-letter currency code.'));
      const starter = csvStarterMonths(table, mapping, currentCurrency, dateOrder, isWorksheet ? targetMonth : undefined);
      const currentIsTrip = state.budgets.find((budget) => budget.id === state.activeBudgetId)?.kind === 'trip';
      const currentMonths = newBudget ? starter : currentIsTrip ? state.months : [...state.months, ...starter.filter((candidate) => !state.months.some((month) => month.id === candidate.id))];
      if (planOnly && isWorksheet && !isValidMonthId(targetMonth)) throw new Error(tr('Enter a valid budget month in YYYY-MM format.'));
      const currentRows = planOnly && isWorksheet ? [] : prepareCsvImport(table, mapping, currentMonths, currentCurrency, positiveIsIncome, dateOrder, decimal, isWorksheet ? targetMonth : undefined);
      const intoOpen = !createBudget && (intoCurrent || !table.worksheet);
      if (intoOpen && preview) {
        let after = state.months;
        if (table.worksheet) {
          if (state.months.some((month) => month.id === targetMonth && (month.categories.length > 0 || month.transactions.length > 0))) {
            if (planOnly) throw new Error(tr('{month} already has a budget.', { month: targetMonth }));
            after = rememberBillBudgets(mergeBookMonths(state.months, createWorksheetBudget(currentRows, currentCurrency, table.worksheet, targetMonth).filter((month) => month.id === targetMonth), existingMode).months, [targetMonth]);
          } else after = applyWorksheetMonths(state.months, [{ name: '', monthId: targetMonth, rows: currentRows, worksheet: table.worksheet }], currentCurrency);
        } else after = applyCsvImport(currentIsTrip ? state.months : addMissingCsvMonths(state.months, currentRows, currentCurrency), state.goals, currentRows).months;
        const diff = importDiff(state.months, after);
        // Nothing already there changes (only new months): no need to stop and check.
        if (diff.payments.length || diff.plans.length) { setReview(diff); return; }
      }
      // Whatever lands in the budget already open gets a copy of it first.
      if (intoOpen) backupBefore('import');
      if (createBudget) {
        const newMonths = table.worksheet ? createWorksheetBudget(currentRows, currentCurrency, table.worksheet, targetMonth) : createCsvStarterBudget(currentRows, currentCurrency);
        state.startWith({ name: tr('Personal'), currencyCode: currentCurrency, months: newMonths, kind: 'monthly' }, []);
      } else if (table.worksheet && intoCurrent) {
        if (state.months.some((month) => month.id === targetMonth && (month.categories.length > 0 || month.transactions.length > 0))) {
          if (planOnly) throw new Error(tr('{month} already has a budget.', { month: targetMonth }));
          const fromFile = createWorksheetBudget(currentRows, currentCurrency, table.worksheet, targetMonth).filter((month) => month.id === targetMonth);
          state.updateState({ months: rememberBillBudgets(mergeBookMonths(state.months, fromFile, existingMode).months, [targetMonth]) });
        } else {
          state.updateState({ months: applyWorksheetMonths(state.months, [{ name: '', monthId: targetMonth, rows: currentRows, worksheet: table.worksheet }], currentCurrency) });
        }
      } else if (table.worksheet) {
        state.createBudget({ name: `${tr('Imported budget')} · ${targetMonth}`, currencyCode: currentCurrency, months: createWorksheetBudget(currentRows, currentCurrency, table.worksheet, targetMonth), kind: 'monthly' });
      }
      else state.updateState(applyCsvImport(currentIsTrip ? state.months : addMissingCsvMonths(state.months, currentRows, currentCurrency), state.goals, currentRows));
      const importedMonth = table.worksheet ? targetMonth : [...currentRows.map((row) => row.monthId)].sort().at(-1);
      if (importedMonth) useImportNavigation.getState().showImport({ budgetId: useBudgetStore.getState().activeBudgetId, monthId: importedMonth });
      onImported(currentRows.length, planOnly && isWorksheet);
    } catch (e) { setError(e instanceof Error ? e.message : tr('Something went wrong.')); }
  };
  if (review) {
    return (
      <Sheet visible onClose={onClose}>
        <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md }}>
          <ImportReview diff={review} money={(n) => formatMoney(n, currency)} confirmLabel={tr('Import')} onConfirm={() => commit(false)} onBack={() => setReview(null)} />
          {!!error && <Text accessibilityRole="alert" style={[t.caption, { color: p.negative }]}>{error}</Text>}
        </ScrollView>
      </Sheet>
    );
  }
  if (asTrip && table.worksheet) {
    const ws = table.worksheet;
    const dates = ws.period ?? { start: `${ws.monthId}-01`, end: `${ws.monthId}-28` };
    const tripCurrency = starterCurrency.trim().toUpperCase();
    const importTrip = () => {
      try {
        if (!currencyOptions.some((option) => option.code === tripCurrency)) throw new Error(tr('Enter a valid three-letter currency code.'));
        if (!tripName.trim()) throw new Error(tr('Enter a name.'));
        const monthId = dates.start.slice(0, 7);
        // The sheet's income line is the trip's money (from a goal or your budget), not income: it becomes the total.
        const rows = prepareCsvImport(table, mapping, [createEmptyMonth(monthId, '0', tripCurrency)], tripCurrency, positiveIsIncome, dateOrder, decimal, monthId).filter((r) => r.kind !== 'income');
        const [month] = createWorksheetBudget(rows, tripCurrency, ws, monthId);
        const store = useBudgetStore.getState();
        if (sameTrip) {
          // Payments already ticked off as paid back stay ticked.
          const repaid = sameTrip.months.flatMap((m) => m.transactions).filter((x) => x.repaidAt);
          const kept = { ...month, transactions: month.transactions.map((x) => {
            const was = repaid.find((r) => r.amount === x.amount && r.happenedAt.slice(0, 10) === x.happenedAt.slice(0, 10));
            return was ? { ...x, repaidAt: was.repaidAt } : x;
          }) };
          store.setBudgetMonths(sameTrip.id, [kept]);
          store.updateBudget(sameTrip.id, { name: tripName.trim(), currencyCode: tripCurrency, trip: dates, goalId: tripGoalId ?? null });
          store.switchBudget(sameTrip.id);
          useToast.getState().show(tr('{name} updated from this file', { name: tripName.trim() }), 'success');
        } else {
          store.createBudget({ name: tripName.trim(), currencyCode: tripCurrency, months: [month], kind: 'trip', trip: dates, ...(tripGoalId ? { goalId: tripGoalId } : {}) });
          useToast.getState().show(tr('{name} added as a trip', { name: tripName.trim() }), 'success');
        }
        onImported(rows.length, false);
      } catch (e) { setError(e instanceof Error ? e.message : tr('Something went wrong.')); }
    };
    return (
      <Sheet visible onClose={onClose}>
        <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md }} keyboardShouldPersistTaps="handled">
          <Text style={[t.title, { color: p.text }]}>{tr('Import a trip')}</Text>
          <Text style={[t.body, { color: p.textSecondary }]}>
            {sameTrip
              ? tr('You already have {name}. Its categories and payments will be replaced by this file’s.', { name: sameTrip.name })
              : tr('This sheet looks like a trip. It becomes a trip budget of its own, with its dates.')}
          </Text>
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Name')}</Text>
          <TextInput value={tripName} onChangeText={setTripName} style={[t.body, { color: p.text, backgroundColor: p.fill, padding: space.md, borderRadius: 10 }]} />
          <Text style={[t.bodyStrong, { color: p.text }]}>{formatTripRange(dates)}</Text>
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {[tr('Trip budget: {amount}', { amount: formatMoney(ws.incomeGoal, tripCurrency) }), trn(table.rows.filter((r) => r[2] !== 'Income').length, '{n} payment', '{n} payments')].join(' · ')}
          </Text>
          <View>
            <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Currency')}</Text>
            <TextInput value={starterCurrency} onChangeText={(value) => { setStarterCurrency(value.toUpperCase()); setError(''); }} autoCapitalize="characters" autoCorrect={false} maxLength={3} accessibilityLabel={tr('Currency')} style={[t.body, { color: p.text, backgroundColor: p.fill, padding: space.md, marginTop: space.xs, borderRadius: 10 }]} />
          </View>
          <TripGoalPicker value={tripGoalId} homeCurrency={activeCurrency} onChange={(id) => setTripGoalId(id)} />
          {!!error && <Text accessibilityRole="alert" style={[t.caption, { color: p.negative }]}>{error}</Text>}
          <Button label={sameTrip ? tr('Update {name}', { name: sameTrip.name }) : tr('Create trip')} onPress={importTrip} />
          <Pressable onPress={() => { setAsTrip(false); setError(''); }} accessibilityRole="button" style={{ alignItems: 'center', minHeight: 44, justifyContent: 'center' }}>
            <Text style={[t.body, { color: p.accent }]}>{tr('Import it as a month instead')}</Text>
          </Pressable>
          <Button label={tr('Cancel')} variant="secondary" onPress={onClose} />
        </ScrollView>
      </Sheet>
    );
  }
  return (
    <Sheet visible onClose={onClose}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md }}>
        <Text style={[t.title, { color: p.text }]}>{tr('Import from file')}</Text>
        {tripSheet && (
          <Pressable onPress={() => { setAsTrip(true); setError(''); }} accessibilityRole="button">
            <Text style={[t.body, { color: p.accent }]}>{tr('Import it as a trip instead')}  ›</Text>
          </Pressable>
        )}
        <Text style={[t.body, { color: p.textSecondary }]}>{isWorksheet ? (intoCurrent ? tr('Budget worksheet detected. It will be added as a month of {name}.', { name: book?.name ?? '' }) : tr('Numbers budget detected. A separate budget will be created.')) : createBudget ? tr('Create a budget from your transactions.') : tr('Import into {name} ({currency}).', { name: book?.name ?? '', currency })}</Text>
        {!!table.bank && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{bank} export recognised. Columns are matched for you.', { bank: table.bank })}</Text>}
          <>
            {canAddToCurrent && <View style={{ gap: space.sm }}>
              {([true, false] as const).map((current) => <Pressable key={String(current)} accessibilityRole="radio" accessibilityState={{ checked: intoCurrent === current }} onPress={() => { setIntoCurrent(current); setError(''); }} style={{ backgroundColor: intoCurrent === current ? p.accent : p.fill, padding: space.md, borderRadius: 10 }}><Text style={[t.body, { color: intoCurrent === current ? p.onAccent : p.text }]}>{current ? tr('Add to {name}', { name: book?.name ?? '' }) : tr('Create a new budget')}</Text></Pressable>)}
            </View>}
            {newBudget && <View>
              <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Currency')}</Text>
              <TextInput value={starterCurrency} onChangeText={(value) => { setStarterCurrency(value.toUpperCase()); setError(''); }} autoCapitalize="characters" autoCorrect={false} maxLength={3} accessibilityLabel={tr('Currency')} style={[t.body, { color: p.text, backgroundColor: p.fill, padding: space.md, marginTop: space.xs, borderRadius: 10 }]} />
            </View>}
            {table.worksheet && <View>
              <Text style={[t.caption, { color: p.textSecondary, marginBottom: space.sm }]}>{tr('What would you like to import?')}</Text>
              <View style={{ gap: space.sm, marginBottom: space.md }}>
                {([true, false] as const).map((only) => <Pressable key={String(only)} accessibilityRole="radio" accessibilityState={{ checked: planOnly === only }} onPress={() => { setPlanOnly(only); setError(''); }} style={{ backgroundColor: planOnly === only ? p.accent : p.fill, padding: space.md, borderRadius: 10 }}><Text style={[t.body, { color: planOnly === only ? p.onAccent : p.text }]}>{only ? tr('Category plan only') : tr('Plan and past transactions')}</Text></Pressable>)}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[t.bodyStrong, { color: p.text }]}>{tr('Budget month')}: {isValidMonthId(targetMonth) ? getMonthLabel(targetMonth, appLocale()) : targetMonth}</Text>
                <Pressable onPress={() => setEditMonth((x) => !x)} hitSlop={8} accessibilityRole="button">
                  <Text style={[t.body, { color: p.accent }]}>{editMonth ? tr('Done') : tr('Change')}</Text>
                </Pressable>
              </View>
              <Text style={[t.caption, { color: p.textSecondary, marginTop: space.xs }]}>
                {monthEdited
                  ? tr('Chosen by you.')
                  : detectedMonth?.fromDates && detectedMonth.agree
                    ? tr('From the sheet name and its dates.')
                    : detectedMonth?.fromDates
                      ? tr('Most payments fall in {month}, though the sheet is named {named}.', { month: getMonthLabel(detectedMonth.fromDates, appLocale()), named: isValidMonthId(detectedMonth.named) ? getMonthLabel(detectedMonth.named, appLocale()) : detectedMonth.named })
                      : tr('From the sheet name.')}
              </Text>
              {editMonth && <TextInput value={targetMonth} onChangeText={(value) => { setTargetMonth(value); setMonthEdited(true); setError(''); }} autoCapitalize="none" autoCorrect={false} maxLength={7} placeholder="YYYY-MM" placeholderTextColor={p.textTertiary} accessibilityLabel={tr('Budget month')} style={[t.body, { color: p.text, backgroundColor: p.fill, padding: space.md, marginTop: space.xs, borderRadius: 10 }]} />}
              {planOnly && <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>{tr('Category amounts and the income goal will be copied. No transactions will be imported.')}</Text>}
              {monthTaken && !planOnly && (
                <View style={{ gap: space.sm, marginTop: space.md }}>
                  <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{month} already has a budget.', { month: targetMonth })}</Text>
                  {([
                    ['replace', tr('Update {month} from this file', { month: isValidMonthId(targetMonth) ? getMonthLabel(targetMonth, appLocale()) : targetMonth }), tr('The month becomes what the file says. You see what changes before anything is saved.')],
                    ['add', tr('Keep it, add what is new'), tr('Adds payments that aren’t there yet; the budgets stay.')],
                  ] as const).map(([value, title, detail]) => (
                    <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: existingMode === value }} onPress={() => setExistingMode(value)} style={{ backgroundColor: existingMode === value ? p.accent : p.fill, padding: space.md, borderRadius: 10 }}>
                      <Text style={[t.body, { color: existingMode === value ? p.onAccent : p.text }]}>{title}</Text>
                      <Text style={[t.caption, { color: existingMode === value ? p.onAccent : p.textSecondary }]}>{detail}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>}
            {!isWorksheet && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showMapping }} onPress={() => setShowMapping(!showMapping)} style={{ paddingVertical: space.sm }}><Text style={[t.body, { color: p.accent }]}>{showMapping ? tr('Hide column matches') : tr('Review column matches')}  ›</Text></Pressable>}
            {!isWorksheet && showMapping && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Tap each field to choose its CSV column. Date and amount are required.')}</Text>}
            {!isWorksheet && showMapping && fields.map(({ key, label }) => (
              <View key={key}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: selecting === key }} onPress={() => setSelecting(selecting === key ? null : key)} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.sm }}>
                  <Text style={[t.body, { color: p.text }]}>{label}</Text>
                  <Text style={[t.body, { color: p.accent, flexShrink: 1, textAlign: 'right' }]}>{mapping[key] === null ? tr('None') : table.headers[mapping[key]!] }  ›</Text>
                </Pressable>
                {selecting === key && <View style={{ backgroundColor: p.fill, borderRadius: 10, padding: space.sm }}>
                  {[null, ...table.headers.map((_, index) => index)].map((column) => <Pressable key={column === null ? 'none' : column} accessibilityRole="button" accessibilityState={{ selected: mapping[key] === column }} onPress={() => { const next = { ...mapping, [key]: column }; setMapping(next); if (key === 'date') setDateOrder(inferCsvDateOrder(table, next)); setSelecting(null); setError(''); }} style={{ padding: space.sm }}><Text style={[t.body, { color: mapping[key] === column ? p.accent : p.text }]}>{column === null ? tr('None') : table.headers[column]}</Text></Pressable>)}
                </View>}
              </View>
            ))}
            {!isWorksheet && mapping.type === null && mapping.amount !== null && <Pressable accessibilityRole="button" onPress={() => setPositiveIsIncome(!positiveIsIncome)}>
              <Text style={[t.body, { color: p.accent }]}>{positiveIsIncome ? tr('Positive amounts are income') : tr('Positive amounts are expenses')}  ›</Text>
            </Pressable>}
            {hasSlashDates && !planOnly && (isWorksheet || showMapping || dateOrder === null) && <>
              <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Date order for slash or dash dates:')}</Text>
              {dateOrder !== null && inferCsvDateOrder(table, mapping) === dateOrder && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Date order detected; check the preview before importing.')}</Text>}
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                {(['mdy', 'dmy'] as const).map((option) => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: dateOrder === option }} onPress={() => { setDateOrder(option); setError(''); }} style={{ backgroundColor: dateOrder === option ? p.accent : p.fill, padding: space.md, borderRadius: 10 }}><Text style={[t.caption, { color: dateOrder === option ? p.onAccent : p.text }]}>{option === 'mdy' ? 'MM/DD/YYYY' : 'DD/MM/YYYY'}</Text></Pressable>)}
              </View>
            </>}
            {!isWorksheet && showMapping && <Pressable accessibilityRole="button" onPress={() => { setDecimal(decimal === 'dot' ? 'comma' : 'dot'); setError(''); }}><Text style={[t.body, { color: p.accent }]}>{tr('Decimal separator')}: {decimal === 'dot' ? '1.25' : '1,25'}  ›</Text></Pressable>}
            {hasSlashDates && !planOnly && (isWorksheet || showMapping || dateOrder === null) && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Use YYYY-MM-DD dates or choose a date order above.')}</Text>}
            {mapping.currency === null && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Amounts are assumed to be in {currency}.', { currency })}</Text>}
            <Button label={planOnly && isWorksheet && !intoCurrent ? tr('Create budget') : planOnly && isWorksheet ? tr('Add month') : tr('Add transactions')} onPress={importNow} />
          </>
        {!!error && <Text accessibilityRole="alert" style={[t.caption, { color: p.negative }]}>{error}</Text>}
        <Button label={tr('Cancel')} variant="secondary" onPress={onClose} />
      </ScrollView>
    </Sheet>
  );
}

/**
 * Opens the right import sheet for each picked file in turn: every yearly file on its own, then the rest (one
 * worksheet with the full options, several as months of one budget). Cancelling stops the files still to come.
 */
export function ImportSheet({ files, onClose, onImported, createBudget }: { files: ImportedFile[]; onClose: () => void; onImported: (count: number, planOnly: boolean) => void; createBudget?: boolean }) {
  const steps = useMemo(() => importSteps(files), [files]);
  const [step, setStep] = useState(0);
  const [added, setAdded] = useState(0);
  const current = steps[step];
  if (!current) return null;
  const next = (count: number, planOnly: boolean) => {
    if (step + 1 >= steps.length) return onImported(added + count, planOnly && added + count === 0);
    setAdded(added + count);
    setStep(step + 1);
    useToast.getState().show(tr('Next file: {name}', { name: steps[step + 1].label }), 'info');
  };
  // Only the first file can start a budget; the rest go into whatever budget is open by then.
  const props = { onClose, onImported: next, createBudget: step === 0 ? createBudget : false };
  if (current.kind === 'year') return <YearFileSheet key={step} name={current.file.name} rows={current.file.year!.rows} rowNumbers={current.file.year!.rowNumbers} {...props} />;
  if (current.kind === 'table') return <CsvImportSheet key={step} table={current.file.table!} {...props} />;
  return current.kind === 'batch' ? <WorksheetBatchSheet key={step} files={current.files} {...props} /> : null;
}
