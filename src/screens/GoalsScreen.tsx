import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet, Platform } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore } from '../store/useBudgetStore';
import { createId, currency, inferThemeId, type Goal } from '../../budgetModel';
import { goalDateChoices, goalSourcesInBudgets, monthlyInto, monthlyNeeded } from '../logic/goals';
import { budgetMonthFor } from '../logic/period';
import { useToast } from '../ui/Toast';
import { useBooks, useGoalMoney } from '../ui/useGoalMoney';
import { fromDateKey, toDateKey } from '../logic/period';
import { appLocale } from '../logic/locale';
import { triggerHaptic } from '../utils/haptics';
import { usePalette, type as t, space } from '../ui/theme';
import { Screen, LargeTitle, ProgressBar, Button, Chip } from '../ui/primitives';
import { GoalLinksCard } from '../ui/YearReview';
import { Sheet } from '../ui/Sheet';
import { SwipeToDelete } from '../ui/SwipeToDelete';
import { deleteWithUndo } from '../ui/deleteWithUndo';
import { cleanAmountInput, toAmount } from './CategorySheet';
import { tr, trn } from '../i18n';

export function GoalsScreen() {
  const p = usePalette();
  const goals = useBudgetStore((s) => s.goals);
  // Goals are shared by every budget, so links from all of them count.
  const budgets = useBudgetStore((s) => s.budgets);
  const activeBudgetId = useBudgetStore((s) => s.activeBudgetId);
  const months = useBudgetStore((s) => s.months);
  const sources = useMemo(
    () => goalSourcesInBudgets(budgets.map((b) => (b.id === activeBudgetId ? { ...b, months } : b))),
    [budgets, activeBudgetId, months],
  );
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const updateState = useBudgetStore((s) => s.updateState);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formGoal, setFormGoal] = useState<Goal | 'new' | null>(null);
  const [amount, setAmount] = useState('');

  const selected = goals.find((g) => g.id === selectedId) ?? null;
  const totalTarget = goals.reduce((sum, g) => sum + g.target, 0);
  // What's in the goals now: saved, less what was spent from them.
  const money = useGoalMoney();
  const totalSaved = goals.reduce((sum, g) => sum + money.left(g), 0);
  const parsed = toAmount(amount);

  const close = () => {
    setSelectedId(null);
    setAmount('');
  };

  const apply = (sign: 1 | -1) => {
    if (!selected || parsed <= 0) return;
    const saved = Math.max(0, Math.round((selected.saved + sign * parsed) * 100) / 100);
    updateState({ goals: goals.map((g) => (g.id === selected.id ? { ...g, saved } : g)) });
    triggerHaptic('success');
    close();
  };

  const saveGoal = (goal: Goal) => {
    const exists = goals.some((g) => g.id === goal.id);
    updateState({ goals: exists ? goals.map((g) => (g.id === goal.id ? goal : g)) : [...goals, goal] });
    triggerHaptic('success');
    setFormGoal(null);
  };

  const deleteGoal = (id: string) => {
    updateState({ goals: goals.filter((g) => g.id !== id) });
    setFormGoal(null);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }} showsVerticalScrollIndicator={false}>
        <LargeTitle
          right={
            <Pressable onPress={() => setFormGoal('new')} hitSlop={10} accessibilityLabel={tr('New goal')}>
              <Feather name="plus" size={24} color={p.accent} />
            </Pressable>
          }
        >
          {tr('Goals')}
        </LargeTitle>
        <GoalLinksCard />

        {goals.length === 0 ? (
          <View style={styles.empty}>
            <Text style={[t.body, { color: p.textSecondary, textAlign: 'center', marginBottom: space.lg }]}>
              {tr('Save towards something: a trip, an emergency fund, a new laptop.')}
            </Text>
            <Button label={tr('Create a goal')} onPress={() => setFormGoal('new')} />
          </View>
        ) : (
          <>
            <View style={styles.summary}>
              <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Total saved')}</Text>
              <Text style={[t.display, { color: p.text, marginVertical: space.xs }]}>
                {currency(totalSaved, currencyCode)}
              </Text>
              <View style={{ marginTop: space.md }}>
                <ProgressBar ratio={totalTarget ? totalSaved / totalTarget : 0} color={p.positive} height={6} />
              </View>
              <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>
                {trn(goals.length, 'of {amount} across {n} goal', 'of {amount} across {n} goals', { amount: currency(totalTarget, currencyCode) })}
              </Text>
            </View>

            <View style={{ marginTop: space.lg }}>
              {goals.map((goal) => (
                <SwipeToDelete key={goal.id} onDelete={() => deleteWithUndo(goal.name, (s) => ({ goals: s.goals.filter((g) => g.id !== goal.id) }))}>
                  <GoalRow goal={goal} currencyCode={currencyCode} fundedBy={sources.get(goal.id)} onPress={() => setSelectedId(goal.id)} />
                </SwipeToDelete>
              ))}
            </View>
          </>
        )}
      </ScrollView>

      <Sheet visible={!!selected} onClose={close}>
        {selected && (
          <View style={styles.sheet}>
            <View style={styles.titleRow}>
              <Text style={[t.title, { color: p.text, flex: 1 }]} numberOfLines={1}>
                {selected.name}
              </Text>
              <Pressable
                onPress={() => {
                  close();
                  setFormGoal(selected);
                }}
                hitSlop={10}
              >
                <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Edit goal')}</Text>
              </Pressable>
            </View>
            <Text style={[t.caption, { color: p.textSecondary, marginTop: space.xs }]}>
              {tr('{spent} of {planned}', { spent: currency(selected.saved, currencyCode), planned: currency(selected.target, currencyCode) })}
            </Text>
            {((selected.spends ?? []).length > 0 || money.trips(selected).length > 0) && (
              <View style={[styles.fund, { borderColor: p.hairline }]}>
                <View style={styles.rowLine}>
                  <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]}>{tr('Saved')}</Text>
                  <Text style={[t.amount, { color: p.text }]}>{currency(selected.saved, currencyCode)}</Text>
                </View>
                {[...(selected.spends ?? [])].sort((a, b) => b.date.localeCompare(a.date)).map((x) => (
                  <View key={x.id} style={styles.rowLine}>
                    <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]} numberOfLines={1}>
                      {fromDateKey(x.date).toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' })}  {x.note || tr('Payment')}
                    </Text>
                    <Text style={[t.caption, { color: p.text }]}>−{currency(x.amount, currencyCode)}</Text>
                    <Pressable
                      hitSlop={8}
                      accessibilityLabel={tr('Delete')}
                      onPress={() => updateState({ goals: goals.map((g) => (g.id === selected.id ? { ...g, spends: (g.spends ?? []).filter((y) => y.id !== x.id) } : g)) })}
                    >
                      <Feather name="x" size={14} color={p.textTertiary} />
                    </Pressable>
                  </View>
                ))}
                {/* Trips paid from this goal: what each has spent so far. */}
                {money.trips(selected).map((trip) => (
                  <View key={trip.id} style={styles.rowLine}>
                    <Feather name="map" size={13} color={p.textSecondary} />
                    <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]} numberOfLines={1}>{tr('{name} (trip)', { name: trip.name })}</Text>
                    <Text style={[t.caption, { color: p.text }]}>−{currency(trip.spent, currencyCode)}</Text>
                  </View>
                ))}
                <View style={[styles.rowLine, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.hairline, paddingTop: space.sm }]}>
                  <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{tr('Left')}</Text>
                  <Text style={[t.amount, { color: money.left(selected) < 0 ? p.negative : p.text, fontWeight: '700' }]}>{currency(money.left(selected), currencyCode)}</Text>
                </View>
              </View>
            )}
            <TextInput
              value={amount}
              onChangeText={(v) => setAmount(cleanAmountInput(v))}
              placeholder="0"
              placeholderTextColor={p.textTertiary}
              keyboardType="decimal-pad"
              autoFocus
              style={[t.display, styles.input, { color: p.text, borderBottomColor: p.hairline }]}
            />
            <View style={{ gap: space.sm }}>
              <Button label={tr('Add to goal')} onPress={() => apply(1)} disabled={parsed <= 0} />
              <Button
                label={tr('Withdraw')}
                variant="secondary"
                onPress={() => apply(-1)}
                disabled={parsed <= 0 || parsed > selected.saved}
              />
            </View>
          </View>
        )}
      </Sheet>

      <GoalFormSheet
        goal={formGoal}
        index={goals.length}
        onSave={saveGoal}
        onDelete={deleteGoal}
        onClose={() => setFormGoal(null)}
      />
    </Screen>
  );
}

/**
 * Creates or edits a goal. `defaults` fill a new goal's name and target; `forLink` hides "Saved so far", since a
 * goal made for a category starts with what that category has already spent this month.
 */
export function GoalFormSheet({
  goal,
  index,
  defaults,
  forLink = false,
  onSave,
  onDelete,
  onClose,
}: {
  goal: Goal | 'new' | null;
  index: number;
  defaults?: { name: string; target: number };
  forLink?: boolean;
  onSave: (goal: Goal) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const p = usePalette();
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [saved, setSaved] = useState('');
  const [targetDate, setTargetDate] = useState<string | undefined>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isNew = goal === 'new';

  useEffect(() => {
    if (!goal) return;
    setConfirmDelete(false);
    setName(isNew ? defaults?.name ?? '' : goal.name);
    setTarget(isNew ? (defaults && defaults.target > 0 ? String(Math.round(defaults.target * 100) / 100) : '') : String(goal.target));
    setSaved(isNew ? '' : String(goal.saved));
    setTargetDate(isNew ? undefined : goal.targetDate);
  }, [goal, isNew, defaults]);

  const valid = name.trim().length > 0 && toAmount(target) > 0;

  const submit = () => {
    if (!valid || !goal) return;
    onSave({
      id: isNew ? createId('goal') : goal.id,
      name: name.trim(),
      target: toAmount(target),
      saved: toAmount(saved),
      themeId: isNew ? inferThemeId(name, index) : goal.themeId,
      ...(targetDate ? { targetDate } : {}),
    });
  };

  return (
    <Sheet visible={!!goal} onClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.titleRow}>
          <Text style={[t.title, { color: p.text }]}>{isNew ? tr('New goal') : tr('Edit goal')}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={tr('Close')}>
            <Feather name="x" size={22} color={p.textSecondary} />
          </Pressable>
        </View>
        <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Name')}</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={tr('e.g. Summer trip')}
          placeholderTextColor={p.textTertiary}
          autoFocus={isNew}
          style={[t.body, styles.field, { color: p.text, backgroundColor: p.fill }]}
        />
        <View style={styles.pair}>
          <View style={{ flex: 1 }}>
            <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Target')}</Text>
            <TextInput
              value={target}
              onChangeText={(v) => setTarget(cleanAmountInput(v))}
              placeholder="0"
              placeholderTextColor={p.textTertiary}
              keyboardType="decimal-pad"
              style={[t.amount, styles.field, { color: p.text, backgroundColor: p.fill }]}
            />
          </View>
          {!forLink && <View style={{ flex: 1 }}>
            <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Saved so far')}</Text>
            <TextInput
              value={saved}
              onChangeText={(v) => setSaved(cleanAmountInput(v))}
              placeholder="0"
              placeholderTextColor={p.textTertiary}
              keyboardType="decimal-pad"
              style={[t.amount, styles.field, { color: p.text, backgroundColor: p.fill }]}
            />
          </View>}
        </View>
        <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Target date')}</Text>
        {targetDate ? (
          <View style={styles.dateRow}>
            {Platform.OS === 'web' ? (
              <Text style={[t.body, { color: p.text, flex: 1 }]}>{formatGoalDate(targetDate)}</Text>
            ) : (
              <View style={{ flex: 1, alignItems: 'flex-start' }}>
                <DateTimePicker
                  value={fromDateKey(targetDate)}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'compact' : 'default'}
                  minimumDate={new Date()}
                  onChange={(_, selected) => selected && setTargetDate(toDateKey(selected))}
                />
              </View>
            )}
            <Pressable onPress={() => setTargetDate(undefined)} hitSlop={10}>
              <Text style={[t.caption, { color: p.textSecondary, fontWeight: '600' }]}>{tr('Remove')}</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => {
              // Starts six months out; the picker changes it.
              const d = new Date();
              setTargetDate(toDateKey(new Date(d.getFullYear(), d.getMonth() + 6, d.getDate())));
            }}
            style={[styles.field, styles.dateRow, { backgroundColor: p.fill }]}
            accessibilityRole="button"
          >
            <Feather name="calendar" size={16} color={p.accent} />
            <Text style={[t.body, { color: p.accent }]}>{tr('Add a target date')}</Text>
          </Pressable>
        )}
        <View style={{ marginTop: space.xl }}>
          <Button label={isNew ? tr('Create goal') : tr('Save')} onPress={submit} disabled={!valid} />
        </View>
        {!isNew && goal && (
          <Pressable
            onPress={() => (confirmDelete ? onDelete(goal.id) : setConfirmDelete(true))}
            style={styles.delete}
          >
            <Text style={[t.bodyStrong, { color: p.negative }]}>
              {confirmDelete ? tr('Tap again to delete') : tr('Delete goal')}
            </Text>
          </Pressable>
        )}
      </View>
    </Sheet>
  );
}

function GoalRow({
  goal,
  currencyCode,
  fundedBy,
  onPress,
}: {
  goal: Goal;
  currencyCode: string;
  fundedBy?: string[];
  onPress: () => void;
}) {
  const p = usePalette();
  // A goal spent from (a sinking fund) is about what's left in it, not its target.
  const money = useGoalMoney();
  const left = money.left(goal);
  // Spent from it directly or by a trip paid from it.
  const spent = Math.round((goal.saved - left) * 100) / 100;
  const fund = spent > 0.005 || money.trips(goal).length > 0;
  const ratio = fund ? (goal.saved > 0 ? Math.max(0, left) / goal.saved : 0) : goal.target > 0 ? goal.saved / goal.target : 0;
  const done = !fund && ratio >= 1;
  const perMonth = monthlyNeeded(goal);
  // What this month's plan puts into it, to set against what it needs.
  const books = useBooks();
  const now = budgetMonthFor();
  const monthly = books.find((b) => b.kind !== 'trip');
  const thisMonth = monthly?.months.find((m) => m.id === now);
  const into = thisMonth ? monthlyInto(goal.id, thisMonth.categories) : 0;
  const short = perMonth !== null ? Math.ceil(perMonth) - into : 0;
  const choices = !fund && !done && !goal.targetDate ? goalDateChoices(goal) : [];
  const setDate = (date: string) => {
    const s = useBudgetStore.getState();
    const before = s.goals;
    s.setGoals(before.map((g) => (g.id === goal.id ? { ...g, targetDate: date } : g)));
    triggerHaptic('success');
    useToast.getState().show(tr('{goal}: by {date}', { goal: goal.name, date: formatGoalDate(date) }), 'success', { label: tr('Undo'), run: () => useBudgetStore.getState().setGoals(before) });
  };
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: p.fill }]}>
      <View style={styles.rowLine}>
        <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>
          {goal.name}
        </Text>
        {fund ? (
          <Text style={[t.amount, { color: left < 0 ? p.negative : p.text }]}>{tr('{amount} left', { amount: currency(left, currencyCode) })}</Text>
        ) : (
          <Text style={[t.amount, { color: p.text }]}>
            {currency(goal.saved, currencyCode)}
            <Text style={{ color: p.textTertiary }}> / {currency(goal.target, currencyCode)}</Text>
          </Text>
        )}
      </View>
      <ProgressBar ratio={ratio} color={done ? p.positive : p.accent} />
      <Text style={[t.caption, { color: done ? p.positive : p.textSecondary }]}>
        {fund
          ? tr('{saved} saved · {spent} spent from it', { saved: currency(goal.saved, currencyCode), spent: currency(spent, currencyCode) })
          : done
            ? tr('Reached')
            : tr('{percent}% · {amount} to go', { percent: Math.round(ratio * 100), amount: currency(goal.target - goal.saved, currencyCode) })}
      </Text>
      {goal.targetDate && !done && (
        <View style={styles.funded}>
          <Feather name="calendar" size={12} color={perMonth === null ? p.warning : p.textSecondary} />
          <Text style={[t.caption, { color: perMonth === null ? p.warning : p.textSecondary, flexShrink: 1 }]} numberOfLines={1}>
            {perMonth === null
              ? tr('Target date passed')
              : `${tr('By {date}', { date: formatGoalDate(goal.targetDate) })} · ${tr('{amount} a month', { amount: currency(perMonth, currencyCode) })}`}
          </Text>
        </View>
      )}
      {goal.targetDate && !done && perMonth !== null && thisMonth && (
        <Text style={[t.caption, { color: short >= 1 ? p.warning : p.textSecondary }]}>
          {short >= 1
            ? into > 0
              ? tr('This month puts {amount} into it, {short} short.', { amount: currency(into, currencyCode), short: currency(short, currencyCode) })
              : tr('Nothing in this month’s plan goes into it yet.')
            : tr('This month puts {amount} into it: on track.', { amount: currency(into, currencyCode) })}
        </Text>
      )}
      {choices.length > 0 && (
        <View style={{ gap: space.xs }}>
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('By when? Pick a date to see what it needs each month.')}</Text>
          <View style={styles.chips}>
            {choices.map((x) => (
              <Chip
                key={x.date}
                variant="subtle"
                selected={false}
                label={`${fromDateKey(x.date).toLocaleDateString(appLocale(), { month: 'short', year: 'numeric' })} · ${tr('{amount} a month', { amount: currency(x.perMonth, currencyCode) })}`}
                onPress={() => setDate(x.date)}
              />
            ))}
          </View>
        </View>
      )}
      {fundedBy && (
        <View style={styles.funded}>
          <Feather name="link" size={12} color={p.textTertiary} />
          <Text style={[t.caption, { color: p.textTertiary, flexShrink: 1 }]} numberOfLines={1}>
            {tr('Funded from {names}', { names: fundedBy.join(', ') })}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const formatGoalDate = (key: string) => fromDateKey(key).toLocaleDateString(appLocale(), { day: 'numeric', month: 'short', year: 'numeric' });

const styles = StyleSheet.create({
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  summary: { paddingHorizontal: space.xl, paddingTop: space.sm },
  empty: { paddingHorizontal: space.xl, paddingTop: space.xxl },
  row: { paddingHorizontal: space.xl, paddingVertical: space.md, gap: space.sm },
  rowLine: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  sheet: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  label: { marginTop: space.lg, marginBottom: space.sm },
  field: { borderRadius: 10, paddingHorizontal: space.md, paddingVertical: space.md },
  pair: { flexDirection: 'row', gap: space.md },
  input: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: space.md, marginVertical: space.xl },
  delete: { alignItems: 'center', paddingVertical: space.md },
  funded: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fund: { marginTop: space.md, gap: space.sm, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: space.md },
});
