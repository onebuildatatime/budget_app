import React, { useState } from 'react';
import { isOver, isSavingsCategory } from '../logic/over';
import { View, Text, ScrollView, Pressable, TextInput, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useActiveBook, useBudgetStore } from '../store/useBudgetStore';
import { setCategoryKind } from '../logic/categoryKind';
import { useTripSummaries } from '../ui/useGoalMoney';
import { isTripLine, lineKey } from '../logic/trips';
import { budgetMonthFor } from '../logic/period';
import { addMonths, createId, currency, inferThemeId, sortTransactions, transactionLabel, type Category, type Goal, type Transaction } from '../../budgetModel';
import { relinkGoals, withoutTransaction } from '../logic/goals';
import { appLocale } from '../logic/locale';
import { triggerHaptic } from '../utils/haptics';
import { usePalette, type as t, space, toneColor, type Palette } from '../ui/theme';
import { isBillsCategory } from '../logic/bills';
import { billsToCome } from '../logic/wrapUps';
import { useToast } from '../ui/Toast';
import { Screen, Header, SectionLabel, ProgressBar, Divider, Chip } from '../ui/primitives';
import { TransactionRow } from '../ui/TransactionRow';
import { GoalFormSheet } from './GoalsScreen';
import { CategorySheet, cleanAmountInput, fromDraft, toAmount, toDraft, type DraftCategory } from './CategorySheet';
import { SwipeToDelete } from '../ui/SwipeToDelete';
import { deleteWithUndo } from '../ui/deleteWithUndo';
import { categoryIdentity } from '../logic/yearInsights';
import { tr, trn } from '../i18n';
import { usualSubcategory } from '../logic/smart';

/** Whose goal link is being changed: the whole category's (`null`) or one subcategory's. */
type Scope = { sub: string | null };

export function CategoryScreen({
  monthId,
  categoryId,
  onBack,
  onEditBudget,
  onEditTransaction,
  onAddExpense,
}: {
  monthId: string;
  categoryId: string;
  onBack: () => void;
  onEditBudget: () => void;
  onEditTransaction: (tx: Transaction) => void;
  /** Starts a new expense in this category, and in `subcategory` when given. */
  onAddExpense: (subcategory?: string) => void;
}) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const tripChoices = useBudgetStore((s) => s.settings.tripLines);
  const inTripBook = useActiveBook()?.kind === 'trip';
  // Lines shown in Trips: named like a trip, found as a day out, or switched on.
  const shownTrips = new Set(useTripSummaries().filter((x) => x.from).map((x) => lineKey(x.name)));
  /** "Show in Trips" for a line of a monthly budget: a trip kept in the month (see logic/trips). */
  const tripSwitch = (line: string) => {
    if (inTripBook) return null;
    const on = tripChoices?.[lineKey(line)] ?? (isTripLine(line) || shownTrips.has(lineKey(line)));
    const flip = () => {
      const s = useBudgetStore.getState();
      s.updateSettings({ tripLines: { ...(s.settings.tripLines ?? {}), [lineKey(line)]: !on } });
      useToast.getState().show(on ? tr('{name} taken out of Trips', { name: line }) : tr('{name} shown in Trips', { name: line }), 'success');
    };
    return (
      <Pressable onPress={flip} hitSlop={8} style={styles.inlineLink} accessibilityRole="switch" accessibilityState={{ checked: on }}>
        <Feather name="map-pin" size={14} color={on ? p.accent : p.textTertiary} />
        <Text style={[t.caption, { color: on ? p.accent : p.textTertiary }]}>{on ? tr('Shown in Trips') : tr('Show in Trips')}</Text>
      </Pressable>
    );
  };
  const updateState = useBudgetStore((s) => s.updateState);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const month = months.find((m) => m.id === monthId);
  const finished = monthId < budgetMonthFor();
  const category = month?.categories.find((c) => c.id === categoryId);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAmount, setNewAmount] = useState('');
  // This category in the edit sheet (name, budget, lines), saved straight to the month.
  const [editing, setEditing] = useState<DraftCategory | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [linking, setLinking] = useState<Scope | null>(null);
  const [newGoal, setNewGoal] = useState<{ scope: Scope; defaults: { name: string; target: number } } | null>(null);
  const [editGoal, setEditGoal] = useState<Goal | null>(null);
  const [budgetFocus, setBudgetFocus] = useState<string | null>(null);

  if (!month || !category) {
    return (
      <Screen>
        <Header title={tr('Category')} onBack={onBack} />
      </Screen>
    );
  }

  const money = (n: number) => currency(n, currencyCode);
  /** Saves a changed category; when its goal links change, this month's spending moves with them. */
  const saveCategory = (next: Category, nextGoals: Goal[] = goals) =>
    updateState({
      months: months.map((m) =>
        m.id === monthId ? { ...m, categories: m.categories.map((c) => (c.id === categoryId ? next : c)), updatedAt: Date.now() } : m,
      ),
      goals: sameLinks(category, next) ? nextGoals : relinkGoals(nextGoals, month.transactions, category, next),
    });

  const transactions = sortTransactions(
    month.transactions.filter((x) => x.kind !== 'income' && x.categoryId === categoryId),
    'recent',
  );
  const spent = transactions.reduce((sum, x) => sum + x.amount, 0);
  const left = category.planned - spent;
  const ratio = category.planned > 0 ? spent / category.planned : 0;
  const inSubs = category.subcategories.reduce((sum, s) => sum + (category.subcategoryBudgets?.[s] ?? 0), 0);

  const bills = isBillsCategory(category);
  const groups = category.subcategories.map((name) => {
    const items = transactions.filter((x) => x.subcategory === name);
    return { name, items, spent: items.reduce((sum, x) => sum + x.amount, 0), budget: category.subcategoryBudgets?.[name] ?? 0 };
  });
  const unbudgetedBills = groups.filter((g) => g.budget <= 0 && g.spent > 0);
  // Bills paid last month with nothing paid yet this month (month under way only).
  const toCome = bills && monthId === budgetMonthFor() ? billsToCome(month, months.find((m) => m.id === addMonths(monthId, -1))).filter((b) => b.categoryId === categoryId) : [];
  const useWhatWasPaid = () => {
    const before = useBudgetStore.getState().months;
    saveCategory({
      ...category,
      subcategoryBudgets: { ...category.subcategoryBudgets, ...Object.fromEntries(unbudgetedBills.map((g) => [g.name, Math.round(g.spent * 100) / 100])) },
    });
    triggerHaptic('success');
    useToast.getState().show(trn(unbudgetedBills.length, '{n} budget set', '{n} budgets set'), 'success', { label: tr('Undo'), run: () => useBudgetStore.getState().updateState({ months: before }) });
  };
  const unsorted = transactions.filter((x) => !x.subcategory || !category.subcategories.includes(x.subcategory));
  const unsortedSpent = unsorted.reduce((sum, x) => sum + x.amount, 0);

  /** Adds a line, with its budget when one was typed, in one step. */
  const addSubcategory = () => {
    const name = newName.trim();
    const amount = toAmount(newAmount);
    setNewName('');
    setNewAmount('');
    setAdding(false);
    if (!name || category.subcategories.some((s) => s.toLowerCase() === name.toLowerCase())) return;
    saveCategory({ ...category, subcategories: [...category.subcategories, name], ...(amount > 0 ? { subcategoryBudgets: { ...category.subcategoryBudgets, [name]: amount } } : {}) });
    if (amount > 0) fillLaterMonths(name, amount);
    triggerHaptic('success');
  };

  /** The edit sheet's changes, kept with what it doesn't show (a yearly file's key and rows); a renamed line takes
   *  its payments along. */
  const saveEdit = (d: DraftCategory) => {
    const next: Category = {
      ...fromDraft(d),
      ...(category.key ? { key: category.key } : {}),
      ...(category.raw ? { raw: category.raw } : {}),
      ...(category.subRaw ? { subRaw: category.subRaw } : {}),
    };
    const renamed = new Map(d.subs.filter((s) => s.original && s.name.trim() && s.original !== s.name.trim()).map((s) => [s.original!, s.name.trim()]));
    const before = useBudgetStore.getState().months;
    const kindChanged = next.saving !== category.saving || next.repay !== category.repay;
    const updated = months.map((m) =>
        m.id === monthId
          ? {
              ...m,
              categories: m.categories.map((c) => (c.id === categoryId ? next : c)),
              transactions: renamed.size ? m.transactions.map((x) => (x.categoryId === categoryId && x.subcategory && renamed.has(x.subcategory) ? { ...x, subcategory: renamed.get(x.subcategory) } : x)) : m.transactions,
              updatedAt: Date.now(),
            }
          : m,
      );
    updateState({
      months: kindChanged ? setCategoryKind(updated, category, { saving: next.saving, repay: next.repay }) : updated,
      goals: sameLinks(category, next) ? goals : relinkGoals(goals, month.transactions, category, next),
    });
    setEditing(null);
    triggerHaptic('success');
    useToast.getState().show(tr('{name} saved', { name: next.name }), 'success', { label: tr('Undo'), run: () => useBudgetStore.getState().updateState({ months: before }) });
  };

  /** Removes a subcategory with its budget and goal link; its transactions stay in the category. */
  const deleteSubcategory = (name: string) => {
    deleteWithUndo(name, (s) => {
      const { [name]: _budget, ...budgets } = category.subcategoryBudgets ?? {};
      const { [name]: _goal, ...links } = category.subcategoryGoals ?? {};
      const next: Category = { ...category, subcategories: category.subcategories.filter((x) => x !== name), subcategoryBudgets: budgets, subcategoryGoals: links };
      return {
        goals: relinkGoals(s.goals, month.transactions, category, next),
        months: s.months.map((m) =>
          m.id === monthId
            ? {
                ...m,
                categories: m.categories.map((c) => (c.id === categoryId ? next : c)),
                transactions: m.transactions.map((x) => (x.categoryId === categoryId && x.subcategory === name ? { ...x, subcategory: undefined } : x)),
                updatedAt: Date.now(),
              }
            : m,
        ),
      };
    });
  };
  /** Sets a subcategory's own budget; 0 removes it. */
  const setSubBudget = (name: string, amount: number) => {
    const { [name]: _old, ...rest } = category.subcategoryBudgets ?? {};
    if ((category.subcategoryBudgets?.[name] ?? 0) === amount) return;
    saveCategory({ ...category, subcategoryBudgets: amount > 0 ? { ...rest, [name]: amount } : rest });
    if (amount > 0) fillLaterMonths(name, amount);
  };
  /** A line's budget, once typed, also goes to the months after it where that line has no budget yet. */
  const fillLaterMonths = (name: string, amount: number) => {
    const identity = categoryIdentity(category);
    const now = useBudgetStore.getState();
    let any = false;
    const next = now.months.map((m) => {
      if (m.id <= monthId) return m;
      let changed = false;
      const categories = m.categories.map((c) => {
        if (categoryIdentity(c) !== identity) return c;
        const line = c.subcategories.find((x) => x.toLowerCase() === name.toLowerCase());
        if (!line || (c.subcategoryBudgets?.[line] ?? 0) > 0) return c;
        changed = true;
        return { ...c, subcategoryBudgets: { ...(c.subcategoryBudgets ?? {}), [line]: amount } };
      });
      if (!changed) return m;
      any = true;
      return { ...m, categories, updatedAt: Date.now() };
    });
    if (any) now.updateState({ months: next });
  };
  const deleteTransaction = (tx: Transaction) =>
    deleteWithUndo(tx.note?.trim() || tr('Transaction'), (s) => withoutTransaction(s.months, s.goals, monthId, tx));

  const linkGoal = (scope: Scope, goalId: string | undefined, nextGoals: Goal[] = goals) => {
    if (scope.sub === null) {
      const { goalId: _old, ...rest } = category;
      saveCategory(goalId ? { ...rest, goalId } : rest, nextGoals);
    } else {
      const links = { ...(category.subcategoryGoals ?? {}) };
      if (goalId) links[scope.sub] = goalId;
      else delete links[scope.sub];
      saveCategory({ ...category, subcategoryGoals: links }, nextGoals);
    }
    setLinking(null);
    triggerHaptic('success');
  };

  // A goal with the same name is reused rather than made twice.
  const createGoal = (scope: Scope, name: string, target: number) => {
    const existing = goals.find((g) => g.name.trim().toLowerCase() === name.toLowerCase());
    if (existing) return linkGoal(scope, existing.id);
    const goal: Goal = { id: createId('goal'), name, target, saved: 0, themeId: inferThemeId(name, goals.length) };
    linkGoal(scope, goal.id, [...goals, goal]);
  };

  /** The goal line and, when open, the picker. `colors` lets it sit on the summary card. */
  const goalLink = (
    scope: Scope,
    current: string | undefined,
    defaultName: string,
    defaultTarget: number,
    colors = { on: p.accent, off: p.textTertiary },
  ) => {
    const isOpen = linking !== null && linking.sub === scope.sub;
    const goal = goals.find((g) => g.id === current);
    return (
      <View style={{ gap: space.sm }}>
        <Pressable onPress={() => setLinking(isOpen ? null : scope)} hitSlop={8} style={styles.inlineLink} accessibilityRole="button">
          <Feather name="target" size={14} color={goal ? colors.on : colors.off} />
          <Text style={[t.caption, { color: goal ? colors.on : colors.off, flexShrink: 1 }]} numberOfLines={1}>
            {goal ? `${tr('Pays into {goal}', { goal: goal.name })} · ${money(goal.saved)} / ${money(goal.target)}` : tr('Link to a goal')}
          </Text>
        </Pressable>
        {isOpen && (
          <View style={[styles.chips, { backgroundColor: p.elevated, borderRadius: 14, padding: space.sm }]}>
            {goal && (
              <Chip
                label={tr('Edit goal')}
                variant="subtle"
                selected={false}
                onPress={() => {
                  setLinking(null);
                  setEditGoal(goal);
                }}
              />
            )}
            {current && <Chip label={tr('Unlink')} variant="subtle" selected={false} onPress={() => linkGoal(scope, undefined)} />}
            {goals.map((g) => (
              <Chip key={g.id} label={`${g.name} · ${money(g.saved)}`} variant="subtle" selected={current === g.id} onPress={() => linkGoal(scope, g.id)} />
            ))}
            <Chip
              label={`+ ${tr('New goal')}`}
              variant="subtle"
              selected={false}
              onPress={() => {
                // A goal of this name exists already (listed above), so don't suggest the name again.
                const taken = goals.some((g) => g.name.trim().toLowerCase() === defaultName.trim().toLowerCase());
                setNewGoal({ scope, defaults: { name: taken ? '' : defaultName, target: defaultTarget } });
              }}
            />
          </View>
        )}
      </View>
    );
  };

  // The summary bar is split by subcategory, so it shows where the money went as well as how much.
  const scale = Math.max(category.planned, spent, 1);
  const segments = [...groups.map((g) => g.spent), unsortedSpent].filter((v) => v > 0);
  // Above plan in a savings category is extra saved, in green; elsewhere red only when clearly over.
  const extraSaved = isSavingsCategory(category) && left < -0.005;
  const over = left < 0 && !extraSaved;
  const clearlyOver = !extraSaved && isOver(spent, category.planned);
  // Looks whose accent is the summary card's own colour (Forest & Lime) use the highlight for the button instead.
  const buttonColor = p.accent === p.hero ? p.heroAmount : p.accent;
  const buttonText = p.accent === p.hero ? p.hero : p.onAccent;

  return (
    <Screen>
      <Header
        title={category.name}
        onBack={onBack}
        right={
          <Pressable onPress={() => setEditing(toDraft(category))} hitSlop={10}>
            <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Edit')}</Text>
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.hero, { backgroundColor: p.hero, borderColor: p.heroBorder }]}>
          <View style={styles.heroTop}>
            <View style={{ flex: 1 }}>
              <Text style={[t.caption, { color: p.onHeroMuted }]}>{extraSaved ? tr('Extra saved') : over ? tr('Over budget') : tr('Left to spend')}</Text>
              <Text style={[t.number, styles.big, { color: clearlyOver ? p.heroNegative : over ? p.warning : p.heroAmount }]} numberOfLines={1} adjustsFontSizeToFit>
                {money(Math.abs(left))}
              </Text>
            </View>
            <View style={[styles.pill, { backgroundColor: p.heroTrack }]}>
              <Text style={[t.caption, { color: p.onHero, fontWeight: '700' }]}>{Math.round(ratio * 100)}%</Text>
            </View>
          </View>

          <View style={[styles.stack, { backgroundColor: p.heroTrack }]}>
            {segments.map((value, i) => (
              <View
                key={i}
                style={{
                  width: `${(value / scale) * 100}%`,
                  backgroundColor: over ? p.heroNegative : p.heroPositive,
                  opacity: 1 - (i % 4) * 0.2,
                  borderRightWidth: i < segments.length - 1 ? 2 : 0,
                  borderColor: p.hero,
                }}
              />
            ))}
          </View>

          <View style={styles.stats}>
            <Stat label={tr('Spent')} value={money(spent)} p={p} />
            <View style={[styles.statRule, { backgroundColor: p.heroTrack }]} />
            <Stat label={tr('Planned')} value={money(category.planned)} p={p} />
            {inSubs > 0 && (
              <>
                <View style={[styles.statRule, { backgroundColor: p.heroTrack }]} />
                <Stat label={tr('In subcategories')} value={money(inSubs)} p={p} />
              </>
            )}
          </View>

          <View style={[styles.heroFoot, { borderTopColor: p.heroTrack }]}>
            {goalLink({ sub: null }, category.goalId, category.name, category.planned, { on: p.heroAmount, off: p.onHeroMuted })}
          </View>
          <Pressable
            onPress={() => onAddExpense()}
            style={({ pressed }) => [styles.addExpense, { backgroundColor: buttonColor, opacity: pressed ? 0.85 : 1 }]}
            accessibilityRole="button"
          >
            <Feather name="plus" size={18} color={buttonText} />
            <Text style={[t.bodyStrong, { color: buttonText }]}>{tr('Add expense')}</Text>
          </Pressable>
        </View>

        <SectionLabel
          right={
            <Pressable onPress={() => setAdding(true)} hitSlop={10} style={styles.inlineLink} accessibilityRole="button">
              <Feather name="plus" size={14} color={p.accent} />
              <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Subcategory')}</Text>
            </Pressable>
          }
        >
          {tr('Subcategories')}
        </SectionLabel>

        {toCome.length > 0 && (
          <View style={[styles.cardWrap, styles.paidRow, { backgroundColor: p.fill }]}>
            <Feather name="clock" size={16} color={p.accent} />
            <Text style={[t.caption, { color: p.text, flex: 1 }]}>
              {tr('Still to come: {list}', { list: toCome.map((b) => `${b.line} ${money(b.amount)}`).join(' · ') })}
            </Text>
          </View>
        )}

        {/* Bills paid but with no budget of their own (a sheet plans the category only): one tap makes each bill's
            budget what was paid. Asked, never done unasked. */}
        {bills && !finished && unbudgetedBills.length > 0 && (
          <Pressable onPress={useWhatWasPaid} accessibilityRole="button" style={[styles.cardWrap, styles.paidRow, { backgroundColor: p.fill }]}>
            <Feather name="check-circle" size={16} color={p.accent} />
            <Text style={[t.caption, { color: p.text, flex: 1 }]}>
              {trn(unbudgetedBills.length, '{n} paid bill has no budget. Use what was paid as its budget?', '{n} paid bills have no budget. Use what was paid as their budgets?')}
            </Text>
            <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Use')}</Text>
          </Pressable>
        )}

        {adding && (
          <View style={[styles.cardWrap, styles.card, styles.addRow, { borderColor: p.hairline, backgroundColor: p.elevated }]}>
            <TextInput
              autoFocus
              value={newName}
              onChangeText={setNewName}
              returnKeyType="next"
              placeholder={tr('Name')}
              placeholderTextColor={p.textTertiary}
              style={[t.body, { color: p.text, flex: 1, paddingVertical: space.md }]}
            />
            <TextInput
              value={newAmount}
              onChangeText={(v) => setNewAmount(cleanAmountInput(v))}
              onSubmitEditing={addSubcategory}
              keyboardType="decimal-pad"
              returnKeyType="done"
              placeholder={tr('Budget')}
              placeholderTextColor={p.textTertiary}
              style={[t.amount, styles.budgetInput, { color: p.text, backgroundColor: p.fill }]}
            />
            <Pressable onPress={addSubcategory} hitSlop={10}>
              <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Done')}</Text>
            </Pressable>
          </View>
        )}

        {groups.map((g) => {
          const expanded = open === g.name;
          // Without its own budget, the bar measures against what it usually takes (a fund topped up each month
          // fills up), else shows its share of the category's plan.
          // A finished month is history: its lines show what was paid, with no budget to ask for.
          // A line in a category with a plan is covered by it (a sheet plans categories, not each line): no prompt.
          // A bill without its own budget is done once paid: what was paid is its plan.
          const paid = g.budget <= 0 && g.spent > 0 && bills;
          const usual = g.budget > 0 || finished || paid ? null : usualSubcategory(months, g.name, monthId, 6, categoryIdentity(category));
          const target = g.budget > 0 ? g.budget : paid ? g.spent : usual ?? 0;
          const subRatio = target > 0 ? g.spent / target : category.planned > 0 ? g.spent / category.planned : 0;
          const done = target > 0 && Math.abs(g.spent - target) < (g.budget > 0 || paid ? 0.005 : 0.5);
          const subOver = g.budget > 0 && g.spent > g.budget + 0.005;
          const linked = category.subcategoryGoals?.[g.name];
          return (
            <View key={g.name} style={styles.cardWrap}>
            <SwipeToDelete onDelete={() => deleteSubcategory(g.name)} radius={18} background={p.elevated}>
            <View style={[styles.card, { borderColor: expanded ? p.accent : p.hairline, backgroundColor: p.elevated }]}>
              <Pressable onPress={() => setOpen(expanded ? null : g.name)} style={styles.cardHead} accessibilityRole="button" accessibilityState={{ expanded }}>
                <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={p.accent} style={{ marginTop: 1 }} />
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={styles.line}>
                    <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]} numberOfLines={1}>
                      {g.name}
                    </Text>
                    {linked && <Feather name="target" size={15} color={p.accent} />}
                    {done && <Feather name="check-circle" size={15} color={p.positive} />}
                  </View>
                  <View style={styles.line}>
                    <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]} numberOfLines={1}>
                      {g.budget > 0
                        ? tr('{spent} of {planned}', { spent: money(g.spent), planned: money(g.budget) })
                        : tr('{amount} spent', { amount: money(g.spent) })}
                    </Text>
                    {paid && <Text style={[t.caption, { color: p.positive, fontWeight: '600' }]}>{tr('Paid')}</Text>}
                    {g.budget <= 0 && usual !== null && (
                      <Text style={[t.caption, { color: done ? p.positive : p.textSecondary, fontWeight: done ? '600' : '400' }]}>
                        {done ? tr('Done') : tr('usually {amount}', { amount: money(usual) })}
                      </Text>
                    )}
                    {g.budget <= 0 && usual === null && !paid && !finished && category.planned <= 0 && (
                      <Pressable
                        onPress={() => {
                          // Most often the budget is what was paid (a bill or membership): set that, and open the
                          // subcategory so it can be changed.
                          if (g.spent > 0) setSubBudget(g.name, Math.round(g.spent * 100) / 100);
                          else setBudgetFocus(g.name);
                          setOpen(g.name);
                        }}
                        hitSlop={8}
                      >
                        <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Set budget')}</Text>
                      </Pressable>
                    )}
                    {g.budget > 0 && (
                      <Text style={[t.caption, { color: subOver ? p.negative : done ? p.positive : p.textSecondary, fontWeight: done || subOver ? '600' : '400' }]}>
                        {done
                          ? tr('Done')
                          : subOver
                            ? tr('{amount} over', { amount: money(g.spent - g.budget) })
                            : tr('{amount} left', { amount: money(g.budget - g.spent) })}
                      </Text>
                    )}
                  </View>
                  <ProgressBar ratio={subRatio} color={target <= 0 ? p.textTertiary : done ? p.positive : g.budget > 0 ? toneColor(p, subRatio) : p.textSecondary} height={7} />
                </View>
              </Pressable>
              {expanded && (
                <View style={[styles.expanded, { borderTopColor: p.hairline }]}>
                  <View style={styles.line}>
                    <Text style={[t.caption, { color: p.textSecondary, flex: 1 }]}>{tr('Budget')}</Text>
                    <TextInput
                      key={`${g.name}-${g.budget}`}
                      defaultValue={g.budget > 0 ? String(g.budget) : ''}
                      autoFocus={budgetFocus === g.name}
                      onFocus={() => setBudgetFocus(null)}
                      onEndEditing={(e) => setSubBudget(g.name, toAmount(cleanAmountInput(e.nativeEvent.text)))}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor={p.textTertiary}
                      style={[t.body, styles.budgetInput, { color: p.text, backgroundColor: p.bg }]}
                    />
                  </View>
                  {goalLink({ sub: g.name }, linked, g.name, g.budget || g.spent)}
                  {tripSwitch(g.name)}
                  {g.items.map((tx) => (
                    <SwipeToDelete key={tx.id} onDelete={() => deleteTransaction(tx)} radius={10} background={p.bg}>
                      <CompactRow tx={tx} money={money} p={p} onPress={() => onEditTransaction(tx)} />
                    </SwipeToDelete>
                  ))}
                  <Pressable onPress={() => onAddExpense(g.name)} hitSlop={8} style={styles.inlineLink} accessibilityRole="button">
                    <Feather name="plus-circle" size={15} color={p.accent} />
                    <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Add expense')}</Text>
                  </Pressable>
                </View>
              )}
            </View>
            </SwipeToDelete>
            </View>
          );
        })}

        {unsorted.length > 0 && (
          <>
            <SectionLabel>{category.subcategories.length > 0 ? tr('No subcategory') : tr('Transactions')}</SectionLabel>
            {unsorted.map((tx, i) => (
              <View key={tx.id}>
                <SwipeToDelete onDelete={() => deleteTransaction(tx)}>
                  <TransactionRow transaction={tx} categoryName={category.name} currencyCode={currencyCode} onPress={() => onEditTransaction(tx)} />
                </SwipeToDelete>
                {i < unsorted.length - 1 && <Divider inset={space.xl + 36 + space.md} />}
              </View>
            ))}
          </>
        )}
        {transactions.length === 0 && category.subcategories.length === 0 && (
          <Text style={[t.body, { color: p.textSecondary, paddingHorizontal: space.xl, marginTop: space.lg }]}>{tr('Nothing spent here yet.')}</Text>
        )}
      </ScrollView>
      <GoalFormSheet
        goal={newGoal ? 'new' : null}
        index={goals.length}
        defaults={newGoal?.defaults}
        forLink
        onSave={(goal) => {
          if (newGoal) createGoal(newGoal.scope, goal.name, goal.target);
          setNewGoal(null);
        }}
        onDelete={() => setNewGoal(null)}
        onClose={() => setNewGoal(null)}
      />
      <GoalFormSheet
        goal={editGoal}
        index={goals.length}
        onSave={(goal) => {
          updateState({ goals: goals.map((g) => (g.id === goal.id ? goal : g)) });
          triggerHaptic('success');
          setEditGoal(null);
        }}
        onDelete={(id) => {
          updateState({ goals: goals.filter((g) => g.id !== id) });
          setEditGoal(null);
        }}
        onClose={() => setEditGoal(null)}
      />
      <CategorySheet category={editing} currencyCode={currencyCode} onSave={saveEdit} onClose={() => setEditing(null)} />
    </Screen>
  );
}

const sameLinks = (a: Category, b: Category) =>
  a.goalId === b.goalId && JSON.stringify(a.subcategoryGoals ?? {}) === JSON.stringify(b.subcategoryGoals ?? {});

function Stat({ label, value, p }: { label: string; value: string; p: Palette }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[t.caption, { color: p.onHeroMuted }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[t.number, { color: p.onHero, fontSize: 17 }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

/** A transaction inside a subcategory: the subcategory is already the heading, so show date and note only. */
function CompactRow({ tx, money, p, onPress }: { tx: Transaction; money: (n: number) => string; p: Palette; onPress: () => void }) {
  const date = new Date(tx.happenedAt).toLocaleDateString(appLocale(), { month: 'short', day: 'numeric' });
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.compact, { backgroundColor: p.bg }, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      <Text style={[t.caption, { color: p.textSecondary, width: 52 }]}>{date}</Text>
      <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>
        {transactionLabel(tx)}
      </Text>
      <Text style={[t.body, { color: p.text }]}>{money(tx.amount)}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  paidRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: 14, minHeight: 44 },
  hero: { marginHorizontal: space.lg, marginTop: space.sm, padding: space.lg, borderRadius: 24, borderWidth: 1, gap: space.md },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  big: { fontSize: 40, letterSpacing: -1, marginTop: 2 },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  stack: { height: 12, borderRadius: 6, overflow: 'hidden', flexDirection: 'row' },
  stats: { flexDirection: 'row', alignItems: 'stretch', gap: space.md },
  statRule: { width: 1 },
  heroFoot: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md },
  addExpense: { height: 46, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  inlineLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  cardWrap: { marginHorizontal: space.lg, marginBottom: space.sm },
  card: { borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  cardHead: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  expanded: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm },
  compact: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  budgetInput: { minWidth: 110, textAlign: 'right', borderRadius: 10, paddingHorizontal: space.md, paddingVertical: 6 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg },
});
