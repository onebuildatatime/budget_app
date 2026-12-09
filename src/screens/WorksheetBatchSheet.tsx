import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { currency as formatMoney, currencyOptions } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { useImportNavigation } from '../store/useImportNavigation';
import { applyWorksheetMonths, planWorksheetMonths, type ImportedFile } from '../logic/csvImport';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/primitives';
import { usePalette, type as t, space } from '../ui/theme';
import { backupBefore } from '../ui/safetyBackup';
import { ImportReview } from '../ui/ImportReview';
import { importDiff, type ImportDiff } from '../logic/importDiff';

const monthName = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 15).toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' });

/** Imports several budget worksheets as the months of one budget. */
export function WorksheetBatchSheet({ files, onClose, onImported, createBudget = false }: { files: ImportedFile[]; onClose: () => void; onImported: (count: number, planOnly: boolean) => void; createBudget?: boolean }) {
  const p = usePalette();
  const book = useBudgetStore((s) => s.budgets.find((b) => b.id === s.activeBudgetId));
  const months = useBudgetStore((s) => s.months);
  const activeCurrency = useBudgetStore((s) => s.preferences.currencyCode);
  const canAddToCurrent = !createBudget && book?.kind !== 'trip';
  const [intoCurrent, setIntoCurrent] = useState(canAddToCurrent);
  const [name, setName] = useState(() => tr('Budget history'));
  const [newCurrency, setNewCurrency] = useState(activeCurrency);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [review, setReview] = useState<ImportDiff | null>(null);
  const currency = intoCurrent ? activeCurrency : newCurrency.trim().toUpperCase();
  const plans = useMemo(() => planWorksheetMonths(files, intoCurrent ? months : [], currency, chosen), [files, intoCurrent, months, currency, chosen]);
  const ready = plans.filter((plan) => !plan.skipped);

  /** With `preview`, adding to the open budget first shows what it would change there. */
  const commit = (preview = false) => {
    try {
      if (!currencyOptions.some((option) => option.code === currency)) throw new Error(tr('Enter a valid three-letter currency code.'));
      if (!intoCurrent && !name.trim()) throw new Error(tr('Enter a name.'));
      const state = useBudgetStore.getState();
      const fresh = planWorksheetMonths(files, intoCurrent ? state.months : [], currency, chosen);
      if (intoCurrent && preview) {
        const diff = importDiff(state.months, applyWorksheetMonths(state.months, fresh, currency));
        if (diff.payments.length || diff.plans.length) { setReview(diff); return; }
      }
      if (intoCurrent) backupBefore('import');
      const count = fresh.reduce((sum, plan) => sum + (plan.skipped ? 0 : plan.rows.length), 0);
      if (intoCurrent) state.updateState({ months: applyWorksheetMonths(state.months, fresh, currency) });
      else {
        const book = { name: name.trim(), currencyCode: currency, months: applyWorksheetMonths([], fresh, currency), kind: 'monthly' as const };
        if (createBudget) state.startWith(book, []);
        else state.createBudget(book);
      }
      const latest = fresh.filter((plan) => !plan.skipped).map((plan) => plan.monthId!).sort().at(-1);
      if (latest) useImportNavigation.getState().showImport({ budgetId: useBudgetStore.getState().activeBudgetId, monthId: latest });
      onImported(count, false);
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
  return (
    <Sheet visible onClose={onClose}>
      <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md }}>
        <Text style={[t.title, { color: p.text }]}>{tr('Import from file')}</Text>
        <Text style={[t.body, { color: p.textSecondary }]}>{tr('Each budget worksheet becomes one month, with its plan and transactions.')}</Text>
        {canAddToCurrent && <View style={{ gap: space.sm }}>
          {([true, false] as const).map((current) => <Pressable key={String(current)} accessibilityRole="radio" accessibilityState={{ checked: intoCurrent === current }} onPress={() => { setIntoCurrent(current); setError(''); }} style={{ backgroundColor: intoCurrent === current ? p.accent : p.fill, padding: space.md, borderRadius: 10 }}>
            <Text style={[t.body, { color: intoCurrent === current ? p.onAccent : p.text }]}>{current ? tr('Add to {name}', { name: book?.name ?? '' }) : tr('Create a new budget')}</Text>
          </Pressable>)}
        </View>}
        {!intoCurrent && <View style={{ gap: space.sm }}>
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Name')}</Text>
          <TextInput value={name} onChangeText={(value) => { setName(value); setError(''); }} accessibilityLabel={tr('Name')} style={[t.body, { color: p.text, backgroundColor: p.fill, padding: space.md, borderRadius: 10 }]} />
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Currency')}</Text>
          <TextInput value={newCurrency} onChangeText={(value) => { setNewCurrency(value.toUpperCase()); setError(''); }} autoCapitalize="characters" autoCorrect={false} maxLength={3} accessibilityLabel={tr('Currency')} style={[t.body, { color: p.text, backgroundColor: p.fill, padding: space.md, borderRadius: 10 }]} />
        </View>}
        <Text style={[t.body, { color: p.text }]}>{trn(ready.length, '{n} month ready to import.', '{n} months ready to import.')}</Text>
        {plans.map((plan) => <Pressable key={plan.name} disabled={!plan.duplicate} accessibilityRole={plan.duplicate ? 'button' : undefined} accessibilityHint={plan.duplicate ? tr('Import this file for the month instead.') : undefined} onPress={() => setChosen({ ...chosen, [plan.monthId!]: plan.name })} style={{ paddingVertical: space.xs }}>
          <Text style={[t.body, { color: plan.skipped ? p.textSecondary : p.text }]}>{plan.monthId ? monthName(plan.monthId) : plan.name}</Text>
          <Text style={[t.caption, { color: plan.skipped && !plan.duplicate ? p.warning : p.textSecondary }]}>{plan.name} · {plan.duplicate ? `${trn(plan.rows.length, '{n} transaction', '{n} transactions')} · ${tr('Tap to use this file instead.')}` : plan.skipped ?? trn(plan.rows.length, '{n} transaction', '{n} transactions')}</Text>
        </Pressable>)}
        {ready.length < plans.length && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Skipped files are not imported.')}</Text>}
        {!!error && <Text accessibilityRole="alert" style={[t.caption, { color: p.negative }]}>{error}</Text>}
        <Button label={trn(ready.length, 'Import {n} month', 'Import {n} months')} onPress={() => commit(true)} disabled={!ready.length} />
        <Button label={tr('Cancel')} variant="secondary" onPress={onClose} />
      </ScrollView>
    </Sheet>
  );
}
