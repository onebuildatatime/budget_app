import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, Switch, StyleSheet, Platform } from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { applyGoalContribution } from '../logic/goals';
import { useGoalMoney } from '../ui/useGoalMoney';
import { budgetAlert } from '../logic/alerts';
import { revertPayment } from '../logic/paymentUndo';
import { useToast } from '../ui/Toast';
import { clampToPeriod, addDays, daysLeftInPeriod, isoForDay, monthPeriod, sameDay, tripPeriod } from '../logic/period';
import { tagLabel, transactionTags } from '../logic/yearInsights';
import { categoriesByUse, favourites, recentPayments, guessByAmount, learnCategories, subcategoriesWithHistory, suggestCategory } from '../logic/smart';
import { categoryIdentity } from '../logic/yearInsights';
import { copiedTransaction, createId, currency, INCOME_CATEGORY_ID, UNCATEGORIZED_CATEGORY_ID, type Category, type Transaction } from '../../budgetModel';
import { triggerHaptic } from '../utils/haptics';
import type { ExpenseDraft } from '../logic/links';
import { usePalette, type as t, space } from '../ui/theme';
import { Sheet } from '../ui/Sheet';
import { Segmented, Chip, Button } from '../ui/primitives';
import { appLocale, decimalSeparator } from '../logic/locale';
import { tr } from '../i18n';

type Kind = 'expense' | 'income';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'] as const;

// Hermes on iOS has no Intl.NumberFormat.formatToParts, so derive symbol and position from a sample.
const currencyLayout = (code: string) => {
  const sample = currency(1, code).trim();
  const symbol = sample.replace(/[\d.,\s\u00a0\u202f]/g, '') || code;
  return { symbol, before: sample.indexOf(symbol) === 0 };
};

const toAmountString = (n: number) => String(Math.round(n * 100) / 100);

export function AddTransactionSheet({
  visible,
  monthId,
  transaction,
  draft,
  onClose,
}: {
  visible: boolean;
  monthId: string;
  transaction?: Transaction | null;
  /** Prefilled amount and note for a new expense (from Siri or Shortcuts). */
  draft?: ExpenseDraft;
  onClose: () => void;
}) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const accounts = useBudgetStore((s) => s.accounts);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const goals = useBudgetStore((s) => s.goals);
  const updateState = useBudgetStore((s) => s.updateState);
  const month = months.find((m) => m.id === monthId);
  const editing = !!transaction;
  const book = useActiveBook();
  const trip = book?.kind === 'trip' ? book.trip : undefined;
  const periodKey = trip ? `${trip.start}_${trip.end}` : monthId;

  const [kind, setKind] = useState<Kind>('expense');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [subcategory, setSubcategory] = useState<string | undefined>();
  /** A goal whose saved money pays for this (a sinking fund), instead of this month's budget. */
  const [fundId, setFundId] = useState<string | null>(null);
  const goalMoney = useGoalMoney();
  const [showFunds, setShowFunds] = useState(false);
  const [accountId, setAccountId] = useState<string | undefined>();
  const [date, setDate] = useState(() => new Date());
  const [recurring, setRecurring] = useState(false);
  /** Money back on something bought: taken off its category, not income. */
  const [refund, setRefund] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  // The category was picked by hand: a suggestion never overrides it.
  const [picked, setPicked] = useState(false);
  // The category came from the amount (similar payments before), so a new amount may change it again.
  const [guessed, setGuessed] = useState<number | null>(null);
  const learned = useMemo(() => learnCategories(months), [months]);
  const quick = useMemo(() => {
    if (!month || trip) return [];
    // The last few payments first, then the ones made most often; each once.
    const seen = new Set<string>();
    return [...recentPayments(months, monthId), ...favourites(months, monthId)]
      .map((f) => ({ ...f, category: month.categories.find((c) => categoryIdentity(c) === f.identity) }))
      .filter((f) => {
        const key = `${f.note.toLowerCase()}|${(f.subcategory ?? '').toLowerCase()}|${f.amount.toFixed(2)}|${f.identity}`;
        if (!f.category || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 8);
  }, [months, month, monthId, trip]);

  const period = trip ? tripPeriod(trip) : monthPeriod(monthId);

  useEffect(() => {
    if (!visible) return;
    const range = trip ? tripPeriod(trip) : monthPeriod(monthId);
    setConfirmDelete(false);
    setShowDatePicker(false);
    setFundId(null);
    setShowFunds(false);
    setPicked(!!transaction || !!draft?.categoryId);
    setGuessed(null);
    setShowDetails(!!transaction && (!!transaction.note || !!transaction.recurring || !!transaction.subcategory || (accounts.length > 1 && !!transaction.accountId)));
    if (transaction) {
      setKind(transaction.kind === 'income' ? 'income' : 'expense');
      setAmount(toAmountString(Math.abs(transaction.amount)));
      setRefund(transaction.kind !== 'income' && transaction.amount < 0);
      setNote(transaction.note ?? '');
      setCategoryId(transaction.kind === 'income' ? undefined : transaction.categoryId);
      setSubcategory(transaction.subcategory);
      setAccountId(transaction.accountId);
      setDate(new Date(transaction.happenedAt));
      setRecurring(!!transaction.recurring);
    } else {
      setKind('expense');
      setRefund(false);
      setAmount(draft?.amount ?? '');
      setNote(draft?.note ?? '');
      setShowDetails(!!draft?.note || !!draft?.subcategory);
      setCategoryId(draft?.categoryId ?? UNCATEGORIZED_CATEGORY_ID);
      setSubcategory(draft?.subcategory);
      setAccountId(accounts.find((a) => a.kinds.includes('spending'))?.id ?? accounts[0]?.id);
      setDate(clampToPeriod(new Date(), range));
      setRecurring(false);
    }
  }, [visible, transaction, draft, accounts, periodKey]);

  const subcategories = useMemo(() => (month ? subcategoriesWithHistory(months, month, categoryId) : []), [months, month, categoryId]);
  const suggestion = useMemo(
    () => (kind === 'expense' && !editing && month && note.trim() ? suggestCategory(note, month, learned) : null),
    [kind, editing, month, note, learned],
  );
  const suggestedName = suggestion ? month?.categories.find((c) => c.id === suggestion.categoryId)?.name : undefined;
  const applied = !!suggestion && suggestion.categoryId === categoryId && (suggestion.subcategory ?? undefined) === subcategory;
  const applySuggestion = () => {
    if (!suggestion) return;
    setCategoryId(suggestion.categoryId);
    setSubcategory(suggestion.subcategory);
  };
  // A sure match fills in the category while it's still untouched (or only guessed from the amount).
  useEffect(() => {
    if (suggestion?.sure && !picked && (categoryId === UNCATEGORIZED_CATEGORY_ID || guessed !== null)) {
      applySuggestion();
      setGuessed(null);
    }
  }, [suggestion?.categoryId, suggestion?.subcategory, suggestion?.sure]);
  // Before any note: the category alike amounts usually went to, kept up to date as the amount is typed.
  useEffect(() => {
    if (!visible || editing || kind !== 'expense' || picked || !month || trip || (suggestion?.sure && note.trim())) return;
    if (categoryId !== UNCATEGORIZED_CATEGORY_ID && guessed === null) return;
    const guess = guessByAmount(months, month, parseFloat(amount), date);
    if (guess) {
      setCategoryId(guess.categoryId);
      setSubcategory(guess.subcategory);
      setGuessed(guess.count);
    } else if (guessed !== null) {
      setCategoryId(UNCATEGORIZED_CATEGORY_ID);
      setSubcategory(undefined);
      setGuessed(null);
    }
  }, [amount, date, kind, picked, visible, categoryId]);
  const ordered = useMemo(() => (month ? categoriesByUse(months, month) : []), [months, month]);
  const atStart = date <= period.start;
  const atEnd = date >= period.end;
  const dateLabel = sameDay(date, new Date())
    ? tr('Today')
    : date.toLocaleDateString(appLocale(), { weekday: 'short', month: 'short', day: 'numeric' });

  const value = parseFloat(amount);
  const categoryValid = kind === 'income' || categoryId === UNCATEGORIZED_CATEGORY_ID || month?.categories.some((c) => c.id === categoryId);
  const fund = kind === 'expense' && !editing && !refund ? goals.find((g) => g.id === fundId) : undefined;
  const canSave = Number.isFinite(value) && value > 0 && (!!fund || !!categoryValid) && !!month;

  const press = (key: (typeof KEYS)[number]) => {
    triggerHaptic('selection');
    setAmount((current) => {
      if (key === 'del') return current.slice(0, -1);
      if (key === '.') return current.includes('.') ? current : (current || '0') + '.';
      const [, decimals] = current.split('.');
      if (decimals !== undefined && decimals.length >= 2) return current;
      if (current === '0') return key;
      if (current.replace('.', '').length >= 7) return current;
      return current + key;
    });
  };

  /** A subcategory picked from an earlier month joins this month's category. */
  const withSubcategory = (categories: Category[], tx?: Transaction) =>
    !tx?.subcategory
      ? categories
      : categories.map((c) =>
          c.id === tx.categoryId && !c.subcategories.some((s) => s.toLowerCase() === tx.subcategory!.toLowerCase()) ? { ...c, subcategories: [...c.subcategories, tx.subcategory!] } : c,
        );

  const writeTransactions = (
    update: (list: Transaction[]) => Transaction[],
    before?: Transaction,
    after?: Transaction,
  ) => {
    if (!month) return;
    updateState({
      months: months.map((m) =>
        m.id === month.id ? { ...m, categories: withSubcategory(m.categories, after), transactions: update(m.transactions), updatedAt: Date.now() } : m,
      ),
      goals: applyGoalContribution(goals, month.categories, before, after),
    });
  };

  /** Undo for a saved, changed or deleted payment: only that payment goes back, with its goal money. */
  const undo = (monthId: string, before?: Transaction, after?: Transaction) => ({
    label: tr('Undo'),
    run: () => {
      const s = useBudgetStore.getState();
      s.updateState(revertPayment(s.months, s.goals, monthId, before, after));
    },
  });

  const save = () => {
    if (!canSave) return;
    if (fund) {
      // Paid with money already saved: off the fund, not this month's spending.
      const spend = { id: createId('spend'), amount: value, note: note.trim(), date: isoForDay(date).slice(0, 10) };
      const next = { ...fund, spends: [...(fund.spends ?? []), spend] };
      updateState({ goals: goals.map((g) => (g.id === fund.id ? next : g)) });
      useToast.getState().show(tr('Paid from {name}: {amount} left', { name: fund.name, amount: currency(goalMoney.left(next), currencyCode) }), 'info', {
        label: tr('Undo'),
        run: () => {
          const s = useBudgetStore.getState();
          s.updateState({ goals: s.goals.map((g) => (g.id === fund.id ? { ...g, spends: (g.spends ?? []).filter((x) => x.id !== spend.id) } : g)) });
        },
      });
      triggerHaptic('success');
      onClose();
      return;
    }
    const next: Transaction = {
      id: transaction?.id ?? createId('txn'),
      kind,
      categoryId: kind === 'expense' ? categoryId! : INCOME_CATEGORY_ID,
      subcategory: kind === 'expense' ? subcategory : undefined,
      accountId,
      amount: kind === 'expense' && refund ? -value : value,
      note: note.trim(),
      happenedAt: isoForDay(date),
      recurring: !trip && recurring,
      // An edited import is still that record: re-importing its file mustn't add it again.
      ...(transaction?.importId ? { importId: transaction.importId } : {}),
      ...(transaction?.raw ? { raw: transaction.raw } : {}),
    };
    writeTransactions(
      (list) => (editing ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]),
      transaction ?? undefined,
      next,
    );
    const category = month?.categories.find((c) => c.id === next.categoryId);
    let alert: ReturnType<typeof budgetAlert> = null;
    if (category && next.kind === 'expense') {
      const spentElsewhere = month!.transactions
        .filter((x) => x.kind !== 'income' && x.categoryId === category.id && x.id !== next.id)
        .reduce((sum, x) => sum + x.amount, 0);
      const previous = transaction && transaction.categoryId === category.id && transaction.kind !== 'income' ? transaction.amount : 0;
      alert = budgetAlert(category.name, category.planned, spentElsewhere + previous, spentElsewhere + next.amount);
    }
    // Every save can be taken back; a budget warning, when there is one, says so with the same Undo.
    const saved = editing ? tr('Payment saved') : next.kind === 'income' ? tr('Income added') : tr('Payment added');
    useToast.getState().show(alert?.message ?? saved, alert?.tone ?? 'success', undo(month!.id, transaction ?? undefined, next));
    triggerHaptic('success');
    onClose();
  };

  // Today, when it falls in this sheet's month (or trip): a payment opened from the list can be made again.
  const today = new Date();
  const canRepeat = editing && !!transaction && !!month && transaction.amount > 0 && daysLeftInPeriod(period, today) !== null;
  const repeat = () => {
    if (!transaction || !month) return;
    const copy: Transaction = { ...copiedTransaction(transaction), id: createId('txn'), happenedAt: isoForDay(today), recurring: false };
    writeTransactions((list) => [...list, copy], undefined, copy);
    useToast.getState().show(tr('Added again today'), 'success', undo(month.id, undefined, copy));
    triggerHaptic('success');
    onClose();
  };

  const remove = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    writeTransactions((list) => list.filter((x) => x.id !== transaction?.id), transaction ?? undefined);
    if (month && transaction) useToast.getState().show(tr('Payment deleted'), 'info', undo(month.id, transaction));
    triggerHaptic('success');
    onClose();
  };

  const saveLabel =
    kind === 'expense' && !categoryValid && value > 0
      ? tr('Pick a category')
      : editing
        ? tr('Save changes')
        : kind === 'income'
          ? tr('Add income')
          : tr('Add expense');

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.content} bounces={false}>
        <View style={styles.topRow}>
          <View style={{ width: 200 }}>
            <Segmented
              value={kind}
              onChange={(next) => { setKind(next); if (next === 'expense' && !categoryId) setCategoryId(UNCATEGORIZED_CATEGORY_ID); }}
              options={[
                { value: 'expense', label: tr('Expense') },
                { value: 'income', label: tr('Income') },
              ]}
            />
          </View>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={tr('Close')}>
            <Feather name="x" size={22} color={p.textSecondary} />
          </Pressable>
        </View>

        <View style={styles.amountBlock}>
          <Text
            style={[t.display, { fontSize: 52, color: amount ? p.text : p.textTertiary }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {(() => {
              const { symbol, before } = currencyLayout(currencyCode);
              const [whole, fraction] = (amount || '0').split('.');
              const grouped = Number(whole).toLocaleString(appLocale());
              const shown = fraction === undefined ? grouped : `${grouped}${decimalSeparator()}${fraction}`;
              return before ? `${symbol}${shown}` : `${shown} ${symbol}`;
            })()}
          </Text>
          {trip && book?.conversion && value > 0 && (
            <Text style={[t.caption, { color: p.textSecondary, marginTop: space.xs }]}>
              ≈ {currency(value * book.conversion.rate, book.conversion.currencyCode)}
            </Text>
          )}
          <View style={styles.dateRow}>
            <Pressable
              onPress={() => setDate((d) => addDays(d, -1))}
              disabled={atStart}
              hitSlop={10}
              accessibilityLabel={tr('Previous day')}
            >
              <Feather name="chevron-left" size={18} color={atStart ? p.hairline : p.textSecondary} />
            </Pressable>
            {Platform.OS === 'web' ? (
              <Text style={[t.caption, { color: p.textSecondary, minWidth: 110, textAlign: 'center' }]}>{dateLabel}</Text>
            ) : (
              <Pressable onPress={() => setShowDatePicker((current) => !current)} accessibilityRole="button" accessibilityLabel={tr('Date')}>
                <Text style={[t.caption, { color: p.accent, minWidth: 110, textAlign: 'center' }]}>{dateLabel} ▾</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => setDate((d) => addDays(d, 1))}
              disabled={atEnd}
              hitSlop={10}
              accessibilityLabel={tr('Next day')}
            >
              <Feather name="chevron-right" size={18} color={atEnd ? p.hairline : p.textSecondary} />
            </Pressable>
          </View>
          {showDatePicker && Platform.OS !== 'web' && (
            <DateTimePicker
              value={clampToPeriod(date, period)}
              mode="date"
              display={Platform.OS === 'ios' ? 'inline' : 'default'}
              minimumDate={period.start}
              maximumDate={period.end}
              onChange={(event: DateTimePickerEvent, selected?: Date) => {
                if (Platform.OS !== 'ios') setShowDatePicker(false);
                if (event.type === 'set' && selected) setDate(clampToPeriod(selected, period));
              }}
            />
          )}
        </View>

        {kind === 'expense' && !editing && !amount && quick.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {quick.map((f) => (
              <Chip
                key={`${f.note}-${f.subcategory}-${f.amount}-${f.identity}`}
                variant="subtle"
                label={`${f.note || f.subcategory || f.category!.name} · ${toAmountString(f.amount)}`}
                selected={false}
                onPress={() => {
                  triggerHaptic('selection');
                  setPicked(true);
                  setAmount(toAmountString(f.amount));
                  setNote(f.note);
                  setCategoryId(f.category!.id);
                  setSubcategory(f.subcategory && f.category!.subcategories.includes(f.subcategory) ? f.subcategory : undefined);
                }}
              />
            ))}
          </ScrollView>
        )}

        {kind === 'expense' && !editing && !trip && goals.length > 0 && !showFunds && (
          <Pressable onPress={() => setShowFunds(true)} hitSlop={8} accessibilityRole="button" style={[styles.detailsToggle, { paddingVertical: 0 }]}>
            <Feather name="target" size={13} color={p.accent} />
            <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Pay from a fund')}</Text>
          </Pressable>
        )}
        {kind === 'expense' && !editing && !trip && goals.length > 0 && showFunds && (
          <View style={{ gap: space.xs }}>
            <Text style={[t.caption, { color: p.textSecondary, paddingHorizontal: space.xl }]}>{tr('Paid from')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label={tr('This month')} selected={!fund} onPress={() => setFundId(null)} />
              {goals.map((g) => (
                <Chip key={g.id} label={tr('{name} · {amount} left', { name: g.name, amount: currency(goalMoney.left(g), currencyCode) })} selected={g.id === fundId} onPress={() => setFundId(g.id)} />
              ))}
            </ScrollView>
            {fund && (
              <Text style={[t.caption, { color: p.textSecondary, paddingHorizontal: space.xl }]}>
                {tr('Comes off the money saved in {name}, not this month’s budget.', { name: fund.name })}
              </Text>
            )}
          </View>
        )}

        {kind === 'expense' && !fund && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label={tr('Uncategorised')} selected={categoryId === UNCATEGORIZED_CATEGORY_ID} onPress={() => { setPicked(true); setGuessed(null); setCategoryId(UNCATEGORIZED_CATEGORY_ID); setSubcategory(undefined); }} />
            {ordered.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                selected={c.id === categoryId}
                onPress={() => {
                  setPicked(true);
                  setGuessed(null);
                  setCategoryId(c.id);
                  setSubcategory(undefined);
                }}
              />
            ))}
          </ScrollView>
        )}
        {kind === 'expense' && !fund && guessed !== null && !picked && (
          <View style={styles.guess}>
            <Feather name="zap" size={13} color={p.accent} />
            <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]} numberOfLines={1}>
              {tr('Guessed from {n} similar payments. Tap another to change.', { n: guessed })}
            </Text>
          </View>
        )}

        <Pressable onPress={() => setShowDetails((current) => !current)} accessibilityRole="button" accessibilityState={{ expanded: showDetails }} style={styles.detailsToggle}>
          <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{showDetails ? tr('Hide details') : tr('More details')}</Text>
          <Feather name={showDetails ? 'chevron-up' : 'chevron-down'} size={16} color={p.accent} />
        </Pressable>

        {showDetails && kind === 'expense' && !fund && subcategories.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {subcategories.map((name) => (
              <Chip
                key={name}
                label={name}
                variant="subtle"
                selected={name === subcategory}
                onPress={() => setSubcategory((current) => (current === name ? undefined : name))}
              />
            ))}
          </ScrollView>
        )}

        {showDetails && accounts.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {accounts.map((a) => (
              <Pressable key={a.id} onPress={() => setAccountId(a.id)} style={styles.account}>
                <Feather
                  name={a.id === accountId ? 'check-circle' : 'circle'}
                  size={16}
                  color={a.id === accountId ? p.accent : p.textTertiary}
                />
                <Text style={[t.caption, { color: a.id === accountId ? p.text : p.textSecondary }]}>{a.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        {showDetails && <TextInput
          value={note}
          onChangeText={setNote}
          placeholder={tr('Add a note')}
          placeholderTextColor={p.textTertiary}
          returnKeyType="done"
          style={[t.body, styles.note, { color: p.text, backgroundColor: p.fill }]}
        />}
        {showDetails && suggestion && suggestedName && (
          <Pressable onPress={applySuggestion} disabled={applied} style={[styles.suggestion, { backgroundColor: applied ? 'transparent' : p.fill }]} accessibilityRole="button">
            <Feather name={applied ? 'check' : 'zap'} size={14} color={p.accent} />
            <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]} numberOfLines={1}>
              {applied ? tr('From your history: {where}', { where: [suggestedName, suggestion.subcategory].filter(Boolean).join(' › ') })
                : tr('Usually {where} ({n}×). Tap to use.', { where: [suggestedName, suggestion.subcategory].filter(Boolean).join(' › '), n: suggestion.count })}
            </Text>
          </Pressable>
        )}

        {showDetails && kind === 'expense' && !fund && (
          <View style={styles.repeatRow}>
            <Feather name="corner-down-left" size={16} color={p.textSecondary} />
            <Text style={[t.body, { color: p.text, flex: 1 }]}>{tr('Refund')}</Text>
            <Switch
              value={refund}
              onValueChange={(on) => { setRefund(on); if (on) setRecurring(false); }}
              trackColor={{ true: p.accent, false: p.hairline }}
              accessibilityLabel={tr('Refund')}
              accessibilityHint={tr('Money back: it comes off this category.')}
            />
          </View>
        )}

        {showDetails && !trip && !refund && (
          <View style={styles.repeatRow}>
            <Feather name="repeat" size={16} color={p.textSecondary} />
            <Text style={[t.body, { color: p.text, flex: 1 }]}>{tr('Repeats every month')}</Text>
            <Switch
              value={recurring}
              onValueChange={setRecurring}
              trackColor={{ true: p.accent, false: p.hairline }}
              accessibilityLabel={tr('Repeats every month')}
            />
          </View>
        )}

        <View style={styles.pad}>
          {KEYS.map((key) => (
            <Pressable
              key={key}
              onPress={() => press(key)}
              onLongPress={key === 'del' ? () => setAmount('') : undefined}
              style={({ pressed }) => [styles.key, pressed && { backgroundColor: p.fill }]}
              accessibilityLabel={key === 'del' ? tr('Delete') : key}
            >
              {key === 'del' ? (
                <Feather name="delete" size={22} color={p.text} />
              ) : (
                <Text style={[t.title, { color: p.text, fontWeight: '400' }]}>
                  {key === '.' ? decimalSeparator() : key}
                </Text>
              )}
            </Pressable>
          ))}
        </View>

        {transaction?.raw && <ImportDetails raw={transaction.raw} />}
      </ScrollView>
      <View style={styles.footer}>
        <Button label={saveLabel} onPress={save} disabled={!canSave} />
        {canRepeat && <Button label={tr('Add again today')} variant="secondary" onPress={repeat} />}
        {editing && (
          <Pressable onPress={remove} style={styles.delete}>
            <Text style={[t.bodyStrong, { color: p.negative }]}>
              {confirmDelete ? tr('Tap again to delete') : tr('Delete transaction')}
            </Text>
          </Pressable>
        )}
      </View>
    </Sheet>
  );
}

/** Where an imported transaction came from and how it was recorded then, for checking it against the original. */
function ImportDetails({ raw }: { raw: NonNullable<Transaction['raw']> }) {
  const p = usePalette();
  const tags = transactionTags({ raw } as Transaction);
  const status = raw.review_status === 'needs_review' ? tr('Needs review') : raw.review_status === 'unresolved' ? tr('Unresolved') : raw.review_status === 'verified' ? tr('Verified') : '';
  const lines: [string, string][] = [
    [tr('Original category'), raw.original_category ?? ''],
    [tr('Original item'), raw.original_subcategory ?? ''],
    [tr('Original description'), raw.original_description ?? raw.source_text ?? ''],
    [tr('Tags'), tags.map(tagLabel).join(', ')],
    [tr('Source'), [raw.source_id, raw.source_location].filter(Boolean).join(' · ')],
    [tr('Review'), status],
  ];
  const shown = lines.filter(([, value]) => value);
  if (!shown.length) return null;
  return (
    <View style={[styles.importBox, { backgroundColor: p.fill }]}>
      <Text style={[t.overline, { color: p.textSecondary }]}>{tr('From import')}</Text>
      {shown.map(([label, value]) => (
        <View key={label} style={{ flexDirection: 'row', gap: space.sm }}>
          <Text style={[t.caption, { color: p.textSecondary, width: 120 }]}>{label}</Text>
          <Text style={[t.caption, { color: label === tr('Review') && raw.review_status !== 'verified' ? p.warning : p.text, flex: 1 }]}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  guess: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -space.xs, marginBottom: space.sm },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: space.md, paddingVertical: space.sm },
  importBox: { borderRadius: 12, padding: space.md, gap: 6, marginTop: space.md },
  content: {
    paddingHorizontal: space.xl,
    paddingBottom: space.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.sm,
  },
  amountBlock: {
    alignItems: 'center',
    paddingTop: space.xl,
    paddingBottom: space.lg,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
  },
  chips: {
    gap: space.sm,
    paddingBottom: space.md,
  },
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingRight: space.md,
  },
  note: {
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    marginBottom: space.sm,
  },
  pad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: space.md,
  },
  key: {
    width: '33.333%',
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  delete: { alignItems: 'center', paddingVertical: space.md },
  detailsToggle: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44 },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm },
  repeatRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs },
});
