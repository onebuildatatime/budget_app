import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, getBudgetMonths, type BudgetBook } from '../store/useBudgetStore';
import { featuredCurrencyCodes, getMonthId } from '../../budgetModel';
import { formatTripRange } from '../logic/period';
import { triggerHaptic } from '../utils/haptics';
import { usePalette, type as t, space } from '../ui/theme';
import { Sheet } from '../ui/Sheet';
import { Button, Chip } from '../ui/primitives';
import { DateRangePicker } from '../ui/DateRangePicker';
import { BudgetWizard } from './BudgetWizard';
import { ConversionField, parseRate } from '../ui/ConversionField';
import { tr, trn } from '../i18n';

type Mode = { kind: 'list' } | { kind: 'new' } | { kind: 'edit'; book: BudgetBook } | { kind: 'delete'; book: BudgetBook };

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
          monthId={getMonthId(new Date())}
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
        <EditBudget book={mode.book} onDone={() => setMode({ kind: 'list' })} onDelete={() => setMode({ kind: 'delete', book: mode.book })} />
      )}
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
      <Pressable accessibilityRole="button" onPress={() => { deleteBudget(book.id); triggerHaptic('success'); onDeleted(); }} style={styles.delete}>
        <Text style={[t.bodyStrong, { color: p.negative }]}>{tr('Delete budget')}</Text>
      </Pressable>
      <Button label={tr('Cancel')} variant="secondary" onPress={onCancel} />
    </View>
  );
}

function EditBudget({ book, onDone, onDelete }: { book: BudgetBook; onDone: () => void; onDelete: () => void }) {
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
                  }
                : {}),
            });
            onDone();
          }}
        />
      </View>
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
});
