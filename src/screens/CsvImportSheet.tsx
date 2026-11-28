import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { currencyOptions, getMonthId, isValidMonthId } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { addMissingCsvMonths, applyCsvImport, applyWorksheetMonths, type ImportedFile, createCsvStarterBudget, createWorksheetBudget, csvStarterMonths, inferCsvDateOrder, inferWorksheetMonth, prepareCsvImport, suggestCsvMapping, type CsvDateOrder, type CsvDecimal, type CsvField, type CsvTable } from '../logic/csvImport';
import { guessCurrency } from './BudgetWizard';
import { appLocale } from '../logic/locale';
import { useImportNavigation } from '../store/useImportNavigation';
import { tr } from '../i18n';
import { Sheet } from '../ui/Sheet';
import { WorksheetBatchSheet } from './WorksheetBatchSheet';
import { Button } from '../ui/primitives';
import { usePalette, type as t, space } from '../ui/theme';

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
  const [targetMonth, setTargetMonth] = useState(() => isWorksheet ? getMonthId(new Date()) : '');
  const [monthEdited, setMonthEdited] = useState(false);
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
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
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
    { key: 'note', label: tr('Note') }, { key: 'currency', label: tr('Currency') },
  ];
  const importMonths = useMemo(() => {
    const starter = csvStarterMonths(table, mapping, currency, dateOrder, isWorksheet ? targetMonth : undefined);
    return newBudget ? starter : isTrip ? months : [...months, ...starter.filter((candidate) => !months.some((month) => month.id === candidate.id))];
  }, [newBudget, isTrip, table, mapping, months, currency, dateOrder, isWorksheet, targetMonth]);
  const rows = useMemo(() => {
    try { if (planOnly && isWorksheet) return isValidMonthId(targetMonth) ? [] : null; return prepareCsvImport(table, mapping, importMonths, currency, positiveIsIncome, dateOrder, decimal, isWorksheet ? targetMonth : undefined); } catch { return null; }
  }, [table, mapping, importMonths, currency, positiveIsIncome, dateOrder, decimal, isWorksheet, targetMonth, planOnly]);
  const prepare = () => {
    try {
      if (!currencyOptions.some((option) => option.code === currency)) throw new Error(tr('Enter a valid three-letter currency code.'));
      if (planOnly && isWorksheet) {
        if (!isValidMonthId(targetMonth)) throw new Error(tr('Enter a valid budget month in YYYY-MM format.'));
      } else prepareCsvImport(table, mapping, importMonths, currency, positiveIsIncome, dateOrder, decimal, isWorksheet ? targetMonth : undefined);
      setError(''); setPreview(true);
    }
    catch (e) { if (!isWorksheet) setShowMapping(true); setError(e instanceof Error ? e.message : tr('Something went wrong.')); }
  };
  const commit = () => {
    const state = useBudgetStore.getState();
    if (state.activeBudgetId !== targetId) { setError(tr('The selected budget changed. Please choose the file again.')); return; }
    try {
      if (createBudget && (state.onboarded || state.budgets.length > 1 || state.accounts.length > 0 || state.goals.length > 0 || state.months.some((month) => Number(month.monthlyLimit) > 0 || month.categories.length > 0 || month.transactions.length > 0))) {
        throw new Error(tr('The selected budget changed. Please choose the file again.'));
      }
      const currentCurrency = newBudget ? currency : state.preferences.currencyCode;
      if (!currencyOptions.some((option) => option.code === currentCurrency)) throw new Error(tr('Enter a valid three-letter currency code.'));
      const starter = csvStarterMonths(table, mapping, currentCurrency, dateOrder, isWorksheet ? targetMonth : undefined);
      const currentIsTrip = state.budgets.find((budget) => budget.id === state.activeBudgetId)?.kind === 'trip';
      const currentMonths = newBudget ? starter : currentIsTrip ? state.months : [...state.months, ...starter.filter((candidate) => !state.months.some((month) => month.id === candidate.id))];
      if (planOnly && isWorksheet && !isValidMonthId(targetMonth)) throw new Error(tr('Enter a valid budget month in YYYY-MM format.'));
      const currentRows = planOnly && isWorksheet ? [] : prepareCsvImport(table, mapping, currentMonths, currentCurrency, positiveIsIncome, dateOrder, decimal, isWorksheet ? targetMonth : undefined);
      if (createBudget) {
        const newMonths = table.worksheet ? createWorksheetBudget(currentRows, currentCurrency, table.worksheet, targetMonth) : createCsvStarterBudget(currentRows, currentCurrency);
        state.startWith({ name: tr('Personal'), currencyCode: currentCurrency, months: newMonths, kind: 'monthly' }, []);
      } else if (table.worksheet && intoCurrent) {
        if (state.months.some((month) => month.id === targetMonth && (month.categories.length > 0 || month.transactions.length > 0))) throw new Error(tr('{month} already has a budget.', { month: targetMonth }));
        state.updateState({ months: applyWorksheetMonths(state.months, [{ name: '', monthId: targetMonth, rows: currentRows, worksheet: table.worksheet }], currentCurrency) });
      } else if (table.worksheet) {
        state.createBudget({ name: `${tr('Imported budget')} · ${targetMonth}`, currencyCode: currentCurrency, months: createWorksheetBudget(currentRows, currentCurrency, table.worksheet, targetMonth), kind: 'monthly' });
      }
      else state.updateState(applyCsvImport(currentIsTrip ? state.months : addMissingCsvMonths(state.months, currentRows, currentCurrency), state.goals, currentRows));
      const importedMonth = table.worksheet ? targetMonth : [...currentRows.map((row) => row.monthId)].sort().at(-1);
      if (importedMonth) useImportNavigation.getState().showImport({ budgetId: useBudgetStore.getState().activeBudgetId, monthId: importedMonth });
      onImported(currentRows.length, planOnly && isWorksheet);
    } catch (e) { setError(e instanceof Error ? e.message : tr('Something went wrong.')); setPreview(false); }
  };
  return (
    <Sheet visible onClose={onClose}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md }}>
        <Text style={[t.title, { color: p.text }]}>{tr('Import from file')}</Text>
        <Text style={[t.body, { color: p.textSecondary }]}>{isWorksheet ? (intoCurrent ? tr('Budget worksheet detected. It will be added as a month of {name}.', { name: book?.name ?? '' }) : tr('Numbers budget detected. A separate budget will be created.')) : createBudget ? tr('Create a budget from your transactions.') : tr('Import into {name} ({currency}).', { name: book?.name ?? '', currency })}</Text>
        {!!table.bank && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('{bank} export recognised. Columns are matched for you.', { bank: table.bank })}</Text>}
        {!preview ? (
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
                {([true, false] as const).map((only) => <Pressable key={String(only)} accessibilityRole="radio" accessibilityState={{ checked: planOnly === only }} onPress={() => { setPlanOnly(only); if (!monthEdited) setTargetMonth(only ? getMonthId(new Date()) : inferWorksheetMonth(table, dateOrder) ?? table.worksheet!.monthId); setError(''); }} style={{ backgroundColor: planOnly === only ? p.accent : p.fill, padding: space.md, borderRadius: 10 }}><Text style={[t.body, { color: planOnly === only ? p.onAccent : p.text }]}>{only ? tr('Category plan only') : tr('Plan and past transactions')}</Text></Pressable>)}
              </View>
              <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Budget month')}</Text>
              <TextInput value={targetMonth} onChangeText={(value) => { setTargetMonth(value); setMonthEdited(true); setError(''); }} autoCapitalize="none" autoCorrect={false} maxLength={7} placeholder="YYYY-MM" placeholderTextColor={p.textTertiary} accessibilityLabel={tr('Budget month')} style={[t.body, { color: p.text, backgroundColor: p.fill, padding: space.md, marginTop: space.xs, borderRadius: 10 }]} />
              <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>{planOnly ? tr('Category amounts and the income goal will be copied. No transactions will be imported.') : tr('The file is labelled {month}. You can choose another budget month; transaction dates stay unchanged.', { month: table.worksheet.monthId })}</Text>
              {!planOnly && inferWorksheetMonth(table, dateOrder) && inferWorksheetMonth(table, dateOrder) !== table.worksheet.monthId && <Text style={[t.caption, { color: p.warning, marginTop: space.sm }]}>{tr('Most transaction dates suggest {month}. Check the month before importing.', { month: inferWorksheetMonth(table, dateOrder)! })}</Text>}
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
                {(['mdy', 'dmy'] as const).map((option) => <Pressable key={option} accessibilityRole="button" accessibilityState={{ selected: dateOrder === option }} onPress={() => { setDateOrder(option); if (table.worksheet && !monthEdited) setTargetMonth(inferWorksheetMonth(table, option) ?? table.worksheet.monthId); setError(''); }} style={{ backgroundColor: dateOrder === option ? p.accent : p.fill, padding: space.md, borderRadius: 10 }}><Text style={[t.caption, { color: dateOrder === option ? p.onAccent : p.text }]}>{option === 'mdy' ? 'MM/DD/YYYY' : 'DD/MM/YYYY'}</Text></Pressable>)}
              </View>
            </>}
            {!isWorksheet && showMapping && <Pressable accessibilityRole="button" onPress={() => { setDecimal(decimal === 'dot' ? 'comma' : 'dot'); setError(''); }}><Text style={[t.body, { color: p.accent }]}>{tr('Decimal separator')}: {decimal === 'dot' ? '1.25' : '1,25'}  ›</Text></Pressable>}
            {hasSlashDates && !planOnly && (isWorksheet || showMapping || dateOrder === null) && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Use YYYY-MM-DD dates or choose a date order above.')}</Text>}
            {mapping.currency === null && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Amounts are assumed to be in {currency}.', { currency })}</Text>}
            <Button label={tr('Preview import')} onPress={prepare} />
          </>
        ) : rows && (
          <>
            <Text style={[t.body, { color: p.text }]}>{planOnly && isWorksheet ? tr('No transactions will be imported.') : tr('{n} transactions ready to add.', { n: rows.length })}</Text>
            {table.worksheet && <>
              <Text style={[t.body, { color: p.text }]}>{tr('Budget month')}: {targetMonth} · {tr('Income goal')}: {table.worksheet.incomeGoal.toFixed(2)} {currency}</Text>
              {rows.some((row) => row.date.slice(0, 7) !== targetMonth) && <Text style={[t.body, { color: p.warning }]}>{tr('Some transactions are dated outside this budget month. They will still count toward this budget.')}</Text>}
              {table.worksheet.categories.map((category) => <Text key={category.name} style={[t.caption, { color: p.textSecondary }]}>{category.name}: {category.planned.toFixed(2)} {currency}</Text>)}
              {!planOnly && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Actual income and savings summaries are not imported. Transactions retain their original dates in the selected budget month.')}</Text>}
            </>}
            {rows.slice(0, 50).map((r, i) => <Text key={i} style={[t.caption, { color: p.textSecondary }]}>{new Date(Number(r.date.slice(0, 4)), Number(r.date.slice(5, 7)) - 1, Number(r.date.slice(8, 10)), 12).toLocaleDateString(appLocale(), { day: 'numeric', month: 'short', year: 'numeric' })} · {r.kind === 'income' ? '+' : '−'}{r.amount.toFixed(2)} {currency} · {r.category || tr('Uncategorised')} {r.note ? `· ${r.note}` : ''}</Text>)}
            {rows.length > 50 && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Showing the first 50 transactions.')}</Text>}
            <Text style={[t.caption, { color: p.textSecondary }]}>{isWorksheet ? tr('Review all amounts before creating this budget.') : createBudget ? tr('Categories start at zero. Set your budget amounts after importing.') : tr('Unmatched categories become uncategorised. Importing twice creates duplicates.')}</Text>
            {!newBudget && rows.some((row) => !months.some((month) => month.id === row.monthId)) && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Missing months will be created with zero budget amounts.')}</Text>}
            <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Account, subcategory and repeat details are not imported.')}</Text>
            <Button label={planOnly && isWorksheet && !intoCurrent ? tr('Create budget') : planOnly && isWorksheet ? tr('Add month') : tr('Add transactions')} onPress={commit} />
            <Button label={tr('Back')} variant="secondary" onPress={() => { setPreview(false); setError(''); }} />
          </>
        )}
        {!!error && <Text accessibilityRole="alert" style={[t.caption, { color: p.negative }]}>{error}</Text>}
        <Button label={tr('Cancel')} variant="secondary" onPress={onClose} />
      </ScrollView>
    </Sheet>
  );
}

/** Opens the right import sheet: several worksheets become months of one budget, a single file gets the full options. */
export function ImportSheet({ files, ...props }: { files: ImportedFile[]; onClose: () => void; onImported: (count: number, planOnly: boolean) => void; createBudget?: boolean }) {
  if (files.length === 1 && files[0].table) return <CsvImportSheet table={files[0].table} {...props} />;
  return <WorksheetBatchSheet files={files} {...props} />;
}
