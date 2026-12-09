import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View, StyleSheet } from 'react-native';
import { currency as formatMoney, currencyOptions } from '../../budgetModel';
import { useBudgetStore } from '../store/useBudgetStore';
import { useImportNavigation } from '../store/useImportNavigation';
import { buildYearImport, parseYearFile } from '../logic/yearFile';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/primitives';
import { usePalette, type as t, space } from '../ui/theme';
import { backupBefore } from '../ui/safetyBackup';
import { ImportReview } from '../ui/ImportReview';
import { importDiff, type ImportDiff } from '../logic/importDiff';

const monthName = (id: string) => new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, 15).toLocaleDateString(appLocale(), { month: 'long', year: 'numeric' });

/**
 * A yearly file, checked and previewed before anything is saved: each month's counts and totals, and everything
 * the app will skip, keep aside or store differently. Rows with mistakes block the import until they're fixed.
 */
export function YearFileSheet({ name: fileName, rows, rowNumbers, onClose, onImported, createBudget = false }: {
  name: string;
  rows: string[][];
  rowNumbers: number[];
  onClose: () => void;
  onImported: (count: number, planOnly: boolean) => void;
  createBudget?: boolean;
}) {
  const p = usePalette();
  const book = useBudgetStore((s) => s.budgets.find((b) => b.id === s.activeBudgetId));
  const months = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const accounts = useBudgetStore((s) => s.accounts);
  const activeCurrency = useBudgetStore((s) => s.preferences.currencyCode);
  const parsed = useMemo(() => parseYearFile(rows, rowNumbers), [rows, rowNumbers]);
  const fileCurrency = parsed.currency;
  const canAddToCurrent = !createBudget && book?.kind !== 'trip' && (!fileCurrency || fileCurrency === activeCurrency);
  const [intoCurrent, setIntoCurrent] = useState(false);
  const [name, setName] = useState(() => fileName.replace(/\.[^.]+$/, ''));
  const [newCurrency, setNewCurrency] = useState(fileCurrency ?? activeCurrency);
  const [error, setError] = useState('');
  const [changes, setChanges] = useState<ImportDiff | null>(null);
  const currency = intoCurrent ? activeCurrency : (fileCurrency ?? newCurrency.trim().toUpperCase());
  const money = (n: number) => formatMoney(n, currency);
  const plan = useMemo(
    () => (parsed.errors.length ? null : buildYearImport(parsed.records, { months: intoCurrent ? months : [], goals, accounts }, currency)),
    [parsed, intoCurrent, months, goals, accounts, currency],
  );
  const notes = plan?.notes;
  // Where the file's spending goes, by category, so a large "unclassified" share shows before importing.
  const byCategory = useMemo(() => {
    const names = new Map<string, string>();
    for (const { raw } of parsed.records) if (raw.record_type === 'category_budget') names.set(raw.category_id, raw.name);
    const totals = new Map<string, number>();
    for (const { raw } of parsed.records) {
      const kind = raw.transaction_kind ?? 'expense';
      if (raw.record_type !== 'transaction' || kind === 'income' || !raw.category_id) continue;
      totals.set(raw.category_id, (totals.get(raw.category_id) ?? 0) + (kind === 'refund' ? -1 : 1) * Number(raw.amount ?? 0));
    }
    const all = [...totals].map(([id, spent]) => ({ name: names.get(id) ?? id, spent })).sort((a, b) => b.spent - a.spent);
    return { rows: all, total: all.reduce((sum, r) => sum + r.spent, 0) };
  }, [parsed]);
  const outside = plan?.summary.reduce((s, m) => s + m.outside, 0) ?? 0;
  const review = plan?.summary.reduce((s, m) => s + m.review, 0) ?? 0;
  const newMonths = plan?.summary.filter((m) => !m.existing).length ?? 0;
  const corrected = plan?.notes.corrected ?? 0;
  const linesPlanned = plan?.notes.linesPlanned ?? 0;
  const nothingNew = !!plan && plan.added === 0 && newMonths === 0 && corrected === 0 && linesPlanned === 0;

  /** With `preview`, adding to the open budget first shows what it would change there. */
  const commit = (preview = false) => {
    try {
      if (!currencyOptions.some((option) => option.code === currency)) throw new Error(tr('Enter a valid three-letter currency code.'));
      if (!intoCurrent && !name.trim()) throw new Error(tr('Enter a name.'));
      const state = useBudgetStore.getState();
      // Built again from the latest data, so nothing changed since the preview is lost.
      const result = buildYearImport(parsed.records, { months: intoCurrent ? state.months : [], goals: state.goals, accounts: state.accounts }, currency);
      if (intoCurrent && preview) {
        const diff = importDiff(state.months, result.months);
        if (diff.payments.length || diff.plans.length) { setChanges(diff); return; }
      }
      if (intoCurrent) backupBefore('import');
      if (intoCurrent) state.updateState({ months: result.months, goals: result.goals, accounts: result.accounts });
      else {
        const next = { name: name.trim(), currencyCode: currency, months: result.months, kind: 'monthly' as const };
        if (createBudget) state.startWith(next, result.accounts);
        else state.createBudget(next);
        useBudgetStore.getState().updateState({ goals: result.goals, accounts: result.accounts });
      }
      const latest = result.summary.map((m) => m.monthId).sort().at(-1);
      if (latest) useImportNavigation.getState().showImport({ budgetId: useBudgetStore.getState().activeBudgetId, monthId: latest });
      onImported(result.added, false);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('Something went wrong.'));
    }
  };

  const noteLines: string[] = [];
  if (notes) {
    if (notes.linesPlanned) noteLines.push(trn(notes.linesPlanned, '{n} line gets its budget from the file.', '{n} lines get their budget from the file.'));
    if (notes.corrected) noteLines.push(trn(notes.corrected, '{n} payment imported before is filed differently in the file and moves to match it.', '{n} payments imported before are filed differently in the file and move to match it.'));
    if (notes.duplicates) noteLines.push(trn(notes.duplicates, '{n} record was imported before and is skipped.', '{n} records were imported before and are skipped.'));
    if (notes.candidates) noteLines.push(trn(notes.candidates, '{n} transaction matches one already in this budget by date, amount and category. It is added; check for doubles.', '{n} transactions match ones already in this budget by date, amount and category. They are added; check for doubles.'));
    if (notes.plansKept) noteLines.push(trn(notes.plansKept, '{n} category already exists; its budget is kept.', '{n} categories already exist; their budgets are kept.'));
    if (notes.unknownBudgets) noteLines.push(trn(notes.unknownBudgets, '{n} budget is blank in the file and stays unknown.', '{n} budgets are blank in the file and stay unknown.'));
    if (notes.mapped.refund) noteLines.push(trn(notes.mapped.refund, '{n} refund is stored as income.', '{n} refunds are stored as income.'));
    if (notes.mapped.transfer) noteLines.push(trn(notes.mapped.transfer, '{n} transfer is stored as spending.', '{n} transfers are stored as spending.'));
    if (notes.mapped.investment) noteLines.push(trn(notes.mapped.investment, '{n} investment is stored as spending.', '{n} investments are stored as spending.'));
    if (outside) noteLines.push(trn(outside, '{n} transaction is dated outside its budget month; its date is kept.', '{n} transactions are dated outside their budget month; their dates are kept.'));
    if (review) noteLines.push(trn(review, '{n} record is marked for review in the file.', '{n} records are marked for review in the file.'));
    if (notes.kept) noteLines.push(trn(notes.kept, '{n} source or note record is kept with its month but not shown.', '{n} source and note records are kept with their month but not shown.'));
  }

  if (changes) {
    return (
      <Sheet visible onClose={onClose}>
        <ScrollView contentContainerStyle={styles.content}>
          <ImportReview diff={changes} money={money} confirmLabel={tr('Import')} onConfirm={() => commit(false)} onBack={() => setChanges(null)} />
          {!!error && <Text accessibilityRole="alert" style={[t.caption, { color: p.negative }]}>{error}</Text>}
        </ScrollView>
      </Sheet>
    );
  }
  return (
    <Sheet visible onClose={onClose}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[t.title, { color: p.text }]}>{tr('Import yearly file')}</Text>
        <Text style={[t.caption, { color: p.textSecondary }]}>{fileName}</Text>

        {parsed.errors.length > 0 ? (
          <View style={[styles.box, { backgroundColor: p.fill }]}>
            <Text style={[t.bodyStrong, { color: p.negative }]}>{trn(parsed.errors.length, '{n} problem to fix in the file before importing:', '{n} problems to fix in the file before importing:')}</Text>
            {parsed.errors.slice(0, 25).map((e, i) => (
              <Text key={i} style={[t.caption, { color: p.text }]}>{e.message}</Text>
            ))}
            {parsed.errors.length > 25 && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('…and {n} more.', { n: parsed.errors.length - 25 })}</Text>}
            <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Nothing has been imported.')}</Text>
          </View>
        ) : (
          <>
            {canAddToCurrent && (
              <View style={{ gap: space.sm }}>
                {([false, true] as const).map((current) => (
                  <Pressable key={String(current)} accessibilityRole="radio" accessibilityState={{ checked: intoCurrent === current }} onPress={() => { setIntoCurrent(current); setError(''); }} style={[styles.option, { backgroundColor: intoCurrent === current ? p.accent : p.fill }]}>
                    <Text style={[t.body, { color: intoCurrent === current ? p.onAccent : p.text }]}>
                      {current ? tr('Add what is new to {name}', { name: book?.name ?? '' }) : tr('Create a new budget')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
            {!intoCurrent && (
              <View style={{ gap: space.sm }}>
                <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Name')}</Text>
                <TextInput value={name} onChangeText={(v) => { setName(v); setError(''); }} accessibilityLabel={tr('Name')} style={[t.body, styles.input, { color: p.text, backgroundColor: p.fill }]} />
                {!fileCurrency && (
                  <>
                    <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Currency')}</Text>
                    <TextInput value={newCurrency} onChangeText={(v) => { setNewCurrency(v.toUpperCase()); setError(''); }} autoCapitalize="characters" autoCorrect={false} maxLength={3} accessibilityLabel={tr('Currency')} style={[t.body, styles.input, { color: p.text, backgroundColor: p.fill }]} />
                  </>
                )}
              </View>
            )}

            {plan && (
              <>
                <Text style={[t.overline, { color: p.textSecondary, marginTop: space.sm }]}>{trn(plan.summary.length, '{n} month', '{n} months')}</Text>
                {plan.summary.map((m) => (
                  <View key={m.monthId} style={[styles.month, { borderBottomColor: p.hairline }]}>
                    <View style={styles.line}>
                      <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{monthName(m.monthId)}</Text>
                      <Text style={[t.caption, { color: p.textSecondary }]}>{trn(m.transactions, '{n} transaction', '{n} transactions')}</Text>
                    </View>
                    <Text style={[t.caption, { color: p.textSecondary }]}>
                      {tr('In {income} · Out {spent} · Planned {planned}', { income: money(m.income), spent: money(m.expenses), planned: money(m.planned) })}
                    </Text>
                    {(m.existing || m.duplicates > 0 || m.outside > 0 || m.review > 0) && (
                      <Text style={[t.caption, { color: p.warning }]}>
                        {[
                          m.existing ? tr('Already in this budget: only new records are added') : '',
                          m.duplicates ? trn(m.duplicates, '{n} already imported', '{n} already imported') : '',
                          m.outside ? trn(m.outside, '{n} dated outside the month', '{n} dated outside the month') : '',
                          m.review ? trn(m.review, '{n} to review', '{n} to review') : '',
                        ].filter(Boolean).join(' · ')}
                      </Text>
                    )}
                  </View>
                ))}
                {byCategory.rows.length > 0 && (
                  <>
                    <Text style={[t.overline, { color: p.textSecondary, marginTop: space.sm }]}>{tr('Spending by category')}</Text>
                    {byCategory.rows.slice(0, 10).map((r) => (
                      <View key={r.name} style={styles.line}>
                        <Text style={[t.caption, { color: p.text, flex: 1 }]} numberOfLines={1}>{r.name}</Text>
                        <Text style={[t.caption, { color: p.textSecondary }]}>
                          {money(r.spent)} · {Math.round((r.spent / Math.max(byCategory.total, 1)) * 100)}%
                        </Text>
                      </View>
                    ))}
                    {byCategory.rows.length > 10 && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('…and {n} more.', { n: byCategory.rows.length - 10 })}</Text>}
                  </>
                )}
                {(noteLines.length > 0 || parsed.warnings.length > 0) && (
                  <View style={[styles.box, { backgroundColor: p.fill }]}>
                    {noteLines.map((line, i) => <Text key={i} style={[t.caption, { color: p.text }]}>• {line}</Text>)}
                    {parsed.warnings.slice(0, 10).map((w, i) => <Text key={`w${i}`} style={[t.caption, { color: p.textSecondary }]}>• {w.message}</Text>)}
                    {parsed.warnings.length > 10 && <Text style={[t.caption, { color: p.textSecondary }]}>{tr('…and {n} more.', { n: parsed.warnings.length - 10 })}</Text>}
                  </View>
                )}
              </>
            )}
          </>
        )}
        {!!error && <Text accessibilityRole="alert" style={[t.caption, { color: p.negative }]}>{error}</Text>}
        {!parsed.errors.length && (
          <Button
            label={nothingNew ? tr('Nothing new to import') : !plan?.added && corrected ? trn(corrected, 'Correct {n} payment', 'Correct {n} payments') : !plan?.added && linesPlanned ? trn(linesPlanned, 'Plan {n} line', 'Plan {n} lines') : trn(plan?.added ?? 0, 'Import {n} record', 'Import {n} records')}
            onPress={() => commit(true)}
            disabled={!plan || nothingNew}
          />
        )}
        <Button label={tr('Cancel')} variant="secondary" onPress={onClose} />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.xl, gap: space.md },
  box: { borderRadius: 12, padding: space.md, gap: 6 },
  option: { padding: space.md, borderRadius: 10 },
  input: { padding: space.md, borderRadius: 10 },
  month: { paddingVertical: space.sm, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
