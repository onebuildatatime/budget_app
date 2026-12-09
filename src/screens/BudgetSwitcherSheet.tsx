import { TripGoalPicker } from '../ui/TripGoalPicker';
import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, getBudgetMonths, type BudgetBook } from '../store/useBudgetStore';
import { featuredCurrencyCodes, getMonthLabel } from '../../budgetModel';
import { mergeBookMonths, type MergeMode } from '../logic/books';
import { appLocale } from '../logic/locale';
import { useToast } from '../ui/Toast';
import { formatTripRange, budgetMonthFor } from '../logic/period';
import { triggerHaptic } from '../utils/haptics';
import { backupBefore } from '../ui/safetyBackup';
import { usePalette, type as t, space } from '../ui/theme';
import { Sheet } from '../ui/Sheet';
import { Button, Chip } from '../ui/primitives';
import { DateRangePicker } from '../ui/DateRangePicker';
import { BudgetWizard } from './BudgetWizard';
import { ConversionField, parseRate } from '../ui/ConversionField';
import { tr, trn } from '../i18n';

type Mode = { kind: 'list' } | { kind: 'new' } | { kind: 'edit'; book: BudgetBook } | { kind: 'delete'; book: BudgetBook } | { kind: 'merge'; book: BudgetBook };

export function BudgetSwitcherSheet({
  visible,
  monthId,
  startInNew = false,
  onClose,
  onImport,
}: {
  visible: boolean;
  monthId: string;
  startInNew?: boolean;
  onClose: () => void;
  onImport: () => void;
}) {
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const months = useBudgetStore((s) => s.months);
  const activeBook = useBudgetStore((s) => s.budgets.find((b) => b.id === s.activeBudgetId));
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const createBudget = useBudgetStore((s) => s.createBudget);

  useEffect(() => {
    if (visible) setMode(startInNew ? { kind: 'new' } : { kind: 'list' });
  }, [visible, startInNew]);

  const viewed = months.find((m) => m.id === monthId);
  const copySource =
    activeBook && activeBook.kind !== 'trip' && viewed && viewed.categories.length > 0
      ? { budgetName: activeBook.name, month: viewed }
      : undefined;

  return (
    <Sheet visible={visible} onClose={onClose}>
      {mode.kind === 'list' && (
        <BudgetList
          onClose={onClose}
          onNew={() => setMode({ kind: 'new' })}
          onEdit={(book) => setMode({ kind: 'edit', book })}
          onDelete={(book) => setMode({ kind: 'delete', book })}
        />
      )}
      {mode.kind === 'new' && (
        <BudgetWizard
          monthId={budgetMonthFor()}
          defaultCurrency={currencyCode}
          copySource={copySource}
          onCancel={() => (startInNew ? onClose() : setMode({ kind: 'list' }))}
          onImport={onImport}
          onCreate={(result) => {
            createBudget(result);
            triggerHaptic('success');
            onClose();
          }}
        />
      )}
      {mode.kind === 'edit' && (
        <EditBudget book={mode.book} onDone={() => setMode({ kind: 'list' })} onDelete={() => setMode({ kind: 'delete', book: mode.book })} onMerge={() => setMode({ kind: 'merge', book: mode.book })} />
      )}
      {mode.kind === 'merge' && <ConfirmMerge book={mode.book} onCancel={() => setMode({ kind: 'edit', book: mode.book })} onMerged={onClose} />}
      {mode.kind === 'delete' && <ConfirmDeleteBudget book={mode.book} onCancel={() => setMode({ kind: 'list' })} onDeleted={onClose} />}
    </Sheet>
  );
}

function BudgetList({
  onClose,
  onNew,
  onEdit,
  onDelete,
}: {
  onClose: () => void;
  onNew: () => void;
  onEdit: (book: BudgetBook) => void;
  onDelete: (book: BudgetBook) => void;
}) {
  const p = usePalette();
  const state = useBudgetStore();
  const { budgets, activeBudgetId, switchBudget } = state;

  return (
    <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.content}>
      <View style={styles.titleRow}>
        <Text style={[t.title, { color: p.text }]}>{tr('Budgets')}</Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={tr('Close')}>
          <Feather name="x" size={22} color={p.textSecondary} />
        </Pressable>
      </View>
      <Text style={[t.caption, { color: p.textSecondary, marginBottom: space.md }]}>
        {tr('Keep separate budgets side by side, like everyday spending and a trip. Accounts and goals are shared.')}
      </Text>
      {budgets.map((book) => {
        const active = book.id === activeBudgetId;
        const months = getBudgetMonths(state, book);
        const code = active ? state.preferences.currencyCode : book.currencyCode;
        const detail =
          book.kind === 'trip' && book.trip
            ? `${formatTripRange(book.trip)} · ${code}`
            : `${trn(months.length, '{n} month', '{n} months')} · ${code}`;
        return (
          <View
            key={book.id}
            style={[
              styles.bookRow,
              { borderColor: active ? p.accent : p.hairline, backgroundColor: active ? p.fill : 'transparent' },
            ]}
          >
            <Pressable
              style={styles.bookMain}
              onPress={() => {
                switchBudget(book.id);
                triggerHaptic('selection');
                onClose();
              }}
            >
              <Feather
                name={book.kind === 'trip' ? 'map' : 'calendar'}
                size={20}
                color={active ? p.accent : p.textTertiary}
              />
              <View style={{ flex: 1 }}>
                <Text style={[t.bodyStrong, { color: p.text }]} numberOfLines={1}>
                  {book.name}
                </Text>
                <Text style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{detail}</Text>
              </View>
              {active && <Feather name="check" size={18} color={p.accent} />}
            </Pressable>
            <Pressable onPress={() => onEdit(book)} style={styles.edit} accessibilityRole="button" accessibilityLabel={tr('Edit {name}', { name: book.name })}>
              <Feather name="edit-2" size={16} color={p.textSecondary} />
            </Pressable>
            <Pressable onPress={() => onDelete(book)} style={styles.edit} accessibilityRole="button" accessibilityLabel={tr('Delete {name}', { name: book.name })}>
              <Feather name="trash-2" size={18} color={p.negative} />
            </Pressable>
          </View>
        );
      })}
      <View style={{ marginTop: space.md }}>
        <Button label={tr('New budget')} variant="secondary" onPress={onNew} />
      </View>
    </ScrollView>
  );
}

function ConfirmDeleteBudget({ book, onCancel, onDeleted }: { book: BudgetBook; onCancel: () => void; onDeleted: () => void }) {
  const p = usePalette();
  const deleteBudget = useBudgetStore((s) => s.deleteBudget);
  return (
    <View style={[styles.content, { gap: space.md }]}>
      <Text style={[t.title, { color: p.text }]}>{tr('Delete {name}?', { name: book.name })}</Text>
      <Text style={[t.body, { color: p.textSecondary }]}>{tr('This permanently removes this budget and its transactions. Shared accounts and goal balances stay unchanged.')}</Text>
      <Pressable accessibilityRole="button" onPress={() => { backupBefore('delete'); deleteBudget(book.id); triggerHaptic('success'); onDeleted(); }} style={styles.delete}>
        <Text style={[t.bodyStrong, { color: p.negative }]}>{tr('Delete budget')}</Text>
      </Pressable>
      <Button label={tr('Cancel')} variant="secondary" onPress={onCancel} />
    </View>
  );
}

/** Moves a budget's months and payments into another budget, then deletes it. */
function ConfirmMerge({ book, onCancel, onMerged }: { book: BudgetBook; onCancel: () => void; onMerged: () => void }) {
  const p = usePalette();
  const state = useBudgetStore();
  const targets = state.budgets.filter((b) => b.id !== book.id && b.kind !== 'trip');
  const [targetId, setTargetId] = useState(() => (targets.some((b) => b.id === state.activeBudgetId) ? state.activeBudgetId : targets[0]?.id));
  const target = targets.find((b) => b.id === targetId);
  const source = getBudgetMonths(state, book);
  const targetMonths = target ? getBudgetMonths(state, target) : [];
  const both = source.filter((m) => targetMonths.some((x) => x.id === m.id && (x.categories.length || x.transactions.length)));
  const [mode, setMode] = useState<MergeMode>('add');
  const label = (id: string) => getMonthLabel(id, appLocale());
  const merge = () => {
    if (!target) return;
    const store = useBudgetStore.getState();
    // Merged in the open budget, so the target is opened first.
    if (store.activeBudgetId !== target.id) store.switchBudget(target.id);
    const now = useBudgetStore.getState();
    const from = now.budgets.find((b) => b.id === book.id);
    if (!from) return;
    const result = mergeBookMonths(now.months, getBudgetMonths(now, from), mode);
    now.updateState({ months: result.months });
    now.deleteBudget(book.id);
    triggerHaptic('success');
    useToast.getState().show(
      mode === 'replace' && result.replaced
        ? trn(result.replaced, '{n} month replaced', '{n} months replaced')
        : trn(result.added, '{n} payment merged', '{n} payments merged'),
      'success',
    );
    onMerged();
  };
  return (
    <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={[styles.content, { gap: space.md }]}>
      <Text style={[t.title, { color: p.text }]}>{tr('Merge {name}', { name: book.name })}</Text>
      <Text style={[t.body, { color: p.textSecondary }]}>{tr('Its months and payments move into the budget you pick, then {name} is deleted.', { name: book.name })}</Text>
      <Text style={[t.overline, { color: p.textSecondary }]}>{tr('Merge into')}</Text>
      {targets.map((b) => (
        <Pressable key={b.id} onPress={() => setTargetId(b.id)} style={[styles.option, { borderColor: targetId === b.id ? p.accent : p.hairline }]} accessibilityRole="radio" accessibilityState={{ checked: targetId === b.id }}>
          <Feather name={targetId === b.id ? 'check-circle' : 'circle'} size={18} color={targetId === b.id ? p.accent : p.textTertiary} />
          <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]} numberOfLines={1}>{b.name}</Text>
        </Pressable>
      ))}
      {both.length > 0 && (
        <>
          <Text style={[t.overline, { color: p.textSecondary }]}>{tr('In both: {months}', { months: both.map((m) => label(m.id)).join(', ') })}</Text>
          {([
            ['add', tr('Keep both, add what is new'), tr('Adds payments that aren’t there yet; the budgets stay.')],
            ['replace', tr('Use the version from {name}', { name: book.name }), tr('Replaces the whole month: budgets and payments.')],
          ] as const).map(([value, title, detail]) => (
            <Pressable key={value} onPress={() => setMode(value)} style={[styles.option, { borderColor: mode === value ? p.accent : p.hairline }]} accessibilityRole="radio" accessibilityState={{ checked: mode === value }}>
              <Feather name={mode === value ? 'check-circle' : 'circle'} size={18} color={mode === value ? p.accent : p.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={[t.bodyStrong, { color: p.text }]}>{title}</Text>
                <Text style={[t.caption, { color: p.textSecondary }]}>{detail}</Text>
              </View>
            </Pressable>
          ))}
        </>
      )}
      <Button label={tr('Merge')} onPress={merge} disabled={!target} />
      <Button label={tr('Cancel')} variant="secondary" onPress={onCancel} />
    </ScrollView>
  );
}

function EditBudget({ book, onDone, onDelete, onMerge }: { book: BudgetBook; onDone: () => void; onDelete: () => void; onMerge: () => void }) {
  const p = usePalette();
  const budgets = useBudgetStore((s) => s.budgets);
  const activeBudgetId = useBudgetStore((s) => s.activeBudgetId);
  const preferences = useBudgetStore((s) => s.preferences);
  const updateBudget = useBudgetStore((s) => s.updateBudget);
  const isActive = book.id === activeBudgetId;

  const [name, setName] = useState(book.name);
  const [currencyCode, setCurrencyCode] = useState(isActive ? preferences.currencyCode : book.currencyCode);
  const [dates, setDates] = useState<{ start: string | null; end: string | null }>({
    start: book.trip?.start ?? null,
    end: book.trip?.end ?? null,
  });
  const otherCurrency = budgets.find((b) => b.id !== book.id && b.kind !== 'trip');
  const homeCurrency =
    book.conversion?.currencyCode ??
    (otherCurrency ? (otherCurrency.id === activeBudgetId ? preferences.currencyCode : otherCurrency.currencyCode) : 'EUR');
  const [convert, setConvert] = useState(!!book.conversion);
  const [rate, setRate] = useState(book.conversion ? String(book.conversion.rate) : '');
  const [goalId, setGoalId] = useState<string | undefined>(book.goalId);

  const currencies = featuredCurrencyCodes.includes(currencyCode)
    ? featuredCurrencyCodes
    : [currencyCode, ...featuredCurrencyCodes];
  const isTrip = book.kind === 'trip';
  const valid = name.trim().length > 0 && (!isTrip || (dates.start && dates.end));

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} style={{ flexGrow: 0, flexShrink: 1 }}>
      <View style={styles.titleRow}>
        <Pressable onPress={onDone} hitSlop={12} accessibilityLabel={tr('Back')} style={styles.backRow}>
          <Feather name="chevron-left" size={24} color={p.text} />
          <Text style={[t.title, { color: p.text }]}>{tr('Edit budget')}</Text>
        </Pressable>
      </View>

      <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Name')}</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        style={[t.body, styles.field, { color: p.text, backgroundColor: p.fill }]}
      />

      {isTrip && (
        <>
          <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>
            {dates.start && dates.end ? formatTripRange({ start: dates.start, end: dates.end }) : tr('Pick the last day')}
          </Text>
          <DateRangePicker start={dates.start} end={dates.end} onChange={(s, e) => setDates({ start: s, end: e })} />
        </>
      )}

      <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Currency')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {currencies.map((code) => (
          <Chip key={code} label={code} selected={code === currencyCode} onPress={() => setCurrencyCode(code)} />
        ))}
      </ScrollView>
      <Text style={[t.caption, { color: p.textTertiary, marginTop: space.sm }]}>
        {tr("Changing currency doesn't convert existing amounts.")}
      </Text>

      {isTrip && (
        <ConversionField
          tripCurrency={currencyCode}
          homeCurrency={homeCurrency}
          enabled={convert}
          rate={rate}
          onChange={(on, r) => {
            setConvert(on);
            setRate(r);
          }}
        />
      )}

      {isTrip && <TripGoalPicker value={goalId} homeCurrency={homeCurrency} onChange={(id) => setGoalId(id)} />}

      <View style={{ marginTop: space.xl }}>
        <Button
          label={tr('Save')}
          disabled={!valid}
          onPress={() => {
            updateBudget(book.id, {
              name: name.trim(),
              currencyCode,
              ...(isTrip && dates.start && dates.end ? { trip: { start: dates.start, end: dates.end } } : {}),
              ...(isTrip
                ? {
                    conversion:
                      convert && currencyCode !== homeCurrency && parseRate(rate) > 0
                        ? { currencyCode: homeCurrency, rate: parseRate(rate) }
                        : null,
                    goalId: goalId ?? null,
                  }
                : {}),
            });
            onDone();
          }}
        />
      </View>
        {!isTrip && budgets.some((b) => b.id !== book.id && b.kind !== 'trip') && (
          <Pressable onPress={onMerge} style={styles.delete} accessibilityRole="button">
            <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Merge into another budget')}</Text>
          </Pressable>
        )}
        <Pressable
          onPress={onDelete}
          style={styles.delete}
          accessibilityRole="button"
        >
          <Text style={[t.bodyStrong, { color: p.negative }]}>
            {tr('Delete budget')}
          </Text>
        </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.xl, paddingBottom: space.md },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.sm,
  },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: -6 },
  bookRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, marginBottom: space.sm },
  bookMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  edit: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  label: { marginTop: space.lg, marginBottom: space.sm },
  field: { borderRadius: 10, paddingHorizontal: space.md, paddingVertical: space.md },
  chips: { gap: space.sm },
  delete: { alignItems: 'center', paddingVertical: space.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderRadius: 12, padding: space.md },
});
