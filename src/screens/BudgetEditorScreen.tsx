import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import {
  categoryBucketOrder,
  createId,
  currency,
  getMonthLabel,
  inferThemeId,
  type CategoryBucket,
} from '../../budgetModel';
import { bucketTargets, buildTemplateCategories } from '../budgetTemplate';
import { triggerHaptic } from '../utils/haptics';
import { usePalette, type as t, space } from '../ui/theme';
import { Screen, Header, SectionLabel, Divider, Button } from '../ui/primitives';
import { Sheet } from '../ui/Sheet';
import {
  CategorySheet,
  cleanAmountInput,
  fromDraft,
  toAmount,
  toDraft,
  type DraftCategory,
} from './CategorySheet';
import { TemplateSheet } from './TemplateSheet';
import { tr, trn } from '../i18n';
import { usualSpending } from '../logic/smart';
import { appLocale } from '../logic/locale';
import { combineCategories, combineInAllMonths, duplicateCategories, duplicatePayments } from '../logic/sameCategory';
import { useToast } from '../ui/Toast';

const bucketLabel = (bucket: CategoryBucket) =>
  bucket === 'needs' ? tr('Needs') : bucket === 'wants' ? tr('Wants') : tr('Savings');

const snapshot = (income: number, cats: DraftCategory[]) => JSON.stringify({ income, cats: cats.map(fromDraft) });

export function BudgetEditorScreen({ monthId, onBack }: { monthId: string; onBack: () => void }) {
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const months = useBudgetStore((s) => s.months);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const updateState = useBudgetStore((s) => s.updateState);
  const month = months.find((m) => m.id === monthId);
  const isTrip = useActiveBook()?.kind === 'trip';

  const [income, setIncome] = useState(() => month?.monthlyLimit ?? '');
  const [cats, setCats] = useState<DraftCategory[]>(() => month?.categories.map(toDraft) ?? []);
  const [original] = useState(() => snapshot(toAmount(month?.monthlyLimit ?? ''), month?.categories.map(toDraft) ?? []));
  const [editing, setEditing] = useState<DraftCategory | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Categories folded into another while editing: dropped id -> kept id. Their payments move on save.
  const [moves, setMoves] = useState<Record<string, string>>({});
  // Categories put together on purpose (their budgets add up), rather than duplicates.
  const [summed, setSummed] = useState<string[]>([]);
  // Payments counted twice, removed on save.
  const [removed, setRemoved] = useState<string[]>([]);

  if (!month) return null;

  const incomeValue = toAmount(income);
  const assigned = cats.reduce((sum, c) => sum + toAmount(c.planned), 0);
  const diff = Math.round((incomeValue - assigned) * 100) / 100;
  const dirty = snapshot(incomeValue, cats) !== original || removed.length > 0;

  const back = () => (dirty ? setDiscardOpen(true) : onBack());

  // A draft back to a category, keeping what the editor doesn't show (a yearly file's key and rows), so the
  // category stays linked to its history in other months.
  const toCategory = (d: DraftCategory) => {
    const before = month.categories.find((c) => c.id === d.id);
    return {
      ...fromDraft(d),
      ...(before?.key ? { key: before.key } : {}),
      ...(before?.raw ? { raw: before.raw } : {}),
      ...(before?.subRaw ? { subRaw: before.subRaw } : {}),
    };
  };
  const movedTo = (id: string) => {
    let to = id;
    for (let i = 0; moves[to] && i < 10; i += 1) to = moves[to];
    return to;
  };
  const transactions = (removed.length ? month.transactions.filter((tx) => !removed.includes(tx.id)) : month.transactions).map((tx) =>
    moves[tx.categoryId] ? { ...tx, categoryId: movedTo(tx.categoryId) } : tx,
  );
  const duplicates = isTrip ? [] : duplicateCategories({ categories: cats.map(toCategory), transactions });
  const doubles = duplicatePayments({ categories: cats.map(toCategory), transactions });
  const catName = (id: string) => cats.find((c) => c.id === id)?.name ?? '';

  /** `together`: two different categories made one (budgets add up, both names kept), not a duplicate. */
  const combine = (keepId: string, dropId: string, together = false) => {
    const combined = combineCategories({ categories: cats.map(toCategory), transactions }, keepId, dropId, together ? 'sum' : 'larger');
    const found = combined.categories.find((c) => c.id === keepId);
    const dropName = cats.find((c) => c.id === dropId)?.name ?? '';
    if (!found) return;
    const kept = together && !found.name.toLowerCase().includes(dropName.toLowerCase()) ? { ...found, name: `${found.name} & ${dropName}` } : found;
    setCats((current) => current.filter((c) => c.id !== dropId).map((c) => (c.id === keepId ? toDraft(kept) : c)));
    setMoves((current) => ({ ...current, [dropId]: keepId }));
    if (together) setSummed((current) => [...current, dropId]);
    setEditing(null);
    triggerHaptic('success');
  };

  const combineAll = () => {
    let draft = { categories: cats.map(toCategory), transactions };
    const moved: Record<string, string> = {};
    for (const d of duplicates) {
      draft = combineCategories(draft, d.keep.id, d.drop.id);
      moved[d.drop.id] = d.keep.id;
    }
    setCats(draft.categories.map(toDraft));
    setMoves((current) => ({ ...current, ...moved }));
    triggerHaptic('success');
  };

  const save = () => {
    let next = months.map((m) =>
      m.id === month.id
        ? { ...m, monthlyLimit: String(incomeValue), categories: cats.map(toCategory), transactions, updatedAt: Date.now() }
        : m,
    );
    // A combine counts for every month, so the history keeps one category.
    let others = 0;
    for (const [dropId, keepId] of Object.entries(moves)) {
      const drop = month.categories.find((c) => c.id === dropId);
      const kept = cats.find((c) => c.id === movedTo(keepId));
      if (!drop || !kept) continue;
      const r = combineInAllMonths(next, toCategory(kept), drop, month.id, summed.includes(dropId) ? 'sum' : 'larger');
      next = r.months;
      others += r.changed;
    }
    const before = months;
    updateState({ months: next });
    if (others > 0) {
      useToast.getState().show(trn(others, 'Also combined in {n} other month', 'Also combined in {n} other months'), 'info', {
        label: tr('Undo'),
        run: () => useBudgetStore.getState().updateState({ months: before }),
      });
    }
    triggerHaptic('success');
    onBack();
  };

  const newCategory = (bucket: CategoryBucket) =>
    setEditing({
      id: createId('cat'),
      name: '',
      bucket,
      planned: '',
      subs: [],
      themeId: inferThemeId('', cats.length),
      recurring: false,
      isNew: true,
    });

  const saveCategory = (draft: DraftCategory) => {
    const { isNew, ...rest } = draft;
    const cleaned = toDraft(fromDraft(rest));
    setCats((current) => (isNew ? [...current, cleaned] : current.map((c) => (c.id === draft.id ? cleaned : c))));
    setEditing(null);
  };

  const applyTemplate = (value: number) => {
    setIncome(String(value));
    setCats(buildTemplateCategories(value).map(toDraft));
    setTemplateOpen(false);
    triggerHaptic('success');
  };

  return (
    <Screen>
      <Header
        title={isTrip ? tr('Trip budget') : tr('Budget')}
        onBack={back}
        right={
          isTrip ? undefined : (
            <Pressable onPress={() => setTemplateOpen(true)} hitSlop={10}>
              <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>50/30/20</Text>
            </Pressable>
          )
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space.xl }}>
          <View style={styles.incomeRow}>
            <Text style={[t.body, { color: p.text, flex: 1 }]}>{isTrip ? tr('Trip total') : tr('Monthly income')}</Text>
            <TextInput
              value={income}
              onChangeText={(v) => setIncome(cleanAmountInput(v))}
              keyboardType="decimal-pad"
              selectTextOnFocus
              style={[t.amount, styles.input, { color: p.text, backgroundColor: p.fill }]}
            />
          </View>

          <View style={styles.summary}>
            <Text style={[t.caption, { color: p.textSecondary }]}>
              {diff === 0 ? tr('Fully assigned') : diff > 0 ? tr('Left to assign') : tr('Over-assigned by')}
            </Text>
            <Text
              style={[
                t.display,
                { color: diff === 0 ? p.positive : diff > 0 ? p.text : p.negative, marginTop: space.xs },
              ]}
            >
              {currency(Math.abs(diff), currencyCode)}
            </Text>
            <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>
              {tr('{spent} of {planned} assigned', { spent: currency(assigned, currencyCode), planned: currency(incomeValue, currencyCode) })}
            </Text>
          </View>

          {doubles.length > 0 && (
            <View style={[styles.duplicates, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
              <Text style={[t.bodyStrong, { color: p.text }]}>
                {trn(doubles.length, '{n} payment is counted twice', '{n} payments are counted twice')}
              </Text>
              <Text style={[t.caption, { color: p.textSecondary, marginTop: 2, marginBottom: space.sm }]}>
                {tr('Same day, amount and name as another payment this month.')}
              </Text>
              {doubles.map((tx) => (
                <View key={tx.id} style={styles.duplicateRow}>
                  <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={1}>
                    {tx.subcategory || tx.note || catName(tx.categoryId)}
                    <Text style={{ color: p.textTertiary }}>{` · ${catName(tx.categoryId)}`}</Text>
                  </Text>
                  <Text style={[t.body, { color: p.text }]}>{currency(tx.amount, currencyCode)}</Text>
                </View>
              ))}
              <Pressable
                onPress={() => {
                  setRemoved((current) => [...current, ...doubles.map((tx) => tx.id)]);
                  triggerHaptic('success');
                }}
                style={styles.combineAll}
                accessibilityRole="button"
              >
                <Text style={[t.bodyStrong, { color: p.accent }]}>{trn(doubles.length, 'Remove the copy', 'Remove the copies')}</Text>
              </Pressable>
            </View>
          )}

          {duplicates.length > 0 && (
            <View style={[styles.duplicates, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
              <Text style={[t.bodyStrong, { color: p.text }]}>
                {trn(duplicates.length, 'This looks like a duplicate', 'These look like duplicates')}
              </Text>
              <Text style={[t.caption, { color: p.textSecondary, marginTop: 2, marginBottom: space.sm }]}>
                {tr('Combining moves the payments over and keeps the larger budget.')}
              </Text>
              {duplicates.map((d) => (
                <View key={d.drop.id} style={styles.duplicateRow}>
                  <Text style={[t.body, { color: p.text, flex: 1 }]} numberOfLines={2}>
                    {d.drop.name.trim().toLowerCase() === d.keep.name.trim().toLowerCase()
                      ? tr('{name}, listed twice', { name: d.keep.name })
                      : tr('{drop} into {keep}', { drop: d.drop.name, keep: d.keep.name })}
                  </Text>
                  <Pressable onPress={() => combine(d.keep.id, d.drop.id)} hitSlop={8} accessibilityRole="button">
                    <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Combine')}</Text>
                  </Pressable>
                </View>
              ))}
              {duplicates.length > 1 && (
                <Pressable onPress={combineAll} style={styles.combineAll} accessibilityRole="button">
                  <Text style={[t.bodyStrong, { color: p.accent }]}>{tr('Combine all')}</Text>
                </Pressable>
              )}
            </View>
          )}

          {(isTrip ? (['wants'] as const) : categoryBucketOrder).map((bucket) => {
            const inBucket = isTrip ? cats : cats.filter((c) => c.bucket === bucket);
            const total = inBucket.reduce((sum, c) => sum + toAmount(c.planned), 0);
            const share = incomeValue > 0 ? Math.round((total / incomeValue) * 100) : 0;
            const target = bucketTargets[bucket] * 100;
            const offTarget = bucket === 'savings' ? share < target : share > target;
            return (
              <View key={bucket}>
                <SectionLabel
                  right={
                    isTrip ? undefined : <Text style={[t.caption, { color: p.textSecondary }]}>
                      {currency(total, currencyCode)} ·{' '}
                      <Text style={{ color: offTarget ? p.warning : p.textSecondary }}>{share}%</Text>
                      <Text style={{ color: p.textTertiary }}> {tr('of {percent}%', { percent: target })}</Text>
                    </Text>
                  }
                >
                  {isTrip ? tr('Categories') : bucketLabel(bucket)}
                </SectionLabel>
                {inBucket.map((c) => (
                  <View key={c.id}>
                    <View style={styles.row}>
                      <Pressable onPress={() => setEditing(c)} style={styles.rowMain}>
                        <Text style={[t.body, { color: p.text }]} numberOfLines={1}>
                          {c.name}
                        </Text>
                        <Text style={[t.caption, { color: p.textTertiary, marginTop: 2 }]} numberOfLines={1}>
                          {c.subs.length ? c.subs.map((s) => s.name).join(', ') : tr('No subcategories')}
                        </Text>
                        {(() => {
                          const usual = usualSpending(months, month.categories.find((x) => x.id === c.id) ?? { name: c.name }, month.id);
                          if (!usual || usual.typical <= 0) return null;
                          const same = Math.abs(toAmount(c.planned) - usual.typical) < 1;
                          return (
                            <View style={styles.usualRow}>
                              <Text style={[t.caption, { color: usual.over >= Math.ceil(usual.months / 2) ? p.warning : p.textSecondary }]} numberOfLines={1}>
                                {tr('Usually {amount}', { amount: currency(usual.typical, currencyCode) })}
                                {usual.over >= Math.ceil(usual.months / 2) ? ` · ${trn(usual.over, 'over budget {n} of the last {total} months', 'over budget {n} of the last {total} months', { total: usual.months })}` : ''}
                                {usual.over === 0 && usual.under >= Math.ceil(usual.months / 2) ? ` · ${tr('mostly left unused')}` : ''}
                              </Text>
                              {!same && (
                                <Pressable onPress={() => setCats((current) => current.map((x) => (x.id === c.id ? { ...x, planned: String(usual.typical) } : x)))} hitSlop={8}>
                                  <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Use')}</Text>
                                </Pressable>
                              )}
                            </View>
                          );
                        })()}
                      </Pressable>
                      <TextInput
                        value={c.planned}
                        onChangeText={(v) =>
                          setCats((current) =>
                            current.map((x) => (x.id === c.id ? { ...x, planned: cleanAmountInput(v) } : x)),
                          )
                        }
                        placeholder="0"
                        placeholderTextColor={p.textTertiary}
                        keyboardType="decimal-pad"
                        selectTextOnFocus
                        style={[t.amount, styles.input, { color: p.text, backgroundColor: p.fill }]}
                      />
                      <Pressable onPress={() => setEditing(c)} hitSlop={8} accessibilityLabel={tr('Edit {name}', { name: c.name })}>
                        <Feather name="chevron-right" size={18} color={p.textTertiary} />
                      </Pressable>
                    </View>
                    <Divider inset={space.xl} />
                  </View>
                ))}
                <Pressable onPress={() => newCategory(bucket)} style={styles.addRow}>
                  <Feather name="plus" size={18} color={p.accent} />
                  <Text style={[t.body, { color: p.accent }]}>{tr('Add category')}</Text>
                </Pressable>
              </View>
            );
          })}
          {!isTrip && (
            <Pressable onPress={() => setDeleteOpen(true)} style={styles.deleteMonth} accessibilityRole="button">
              <Text style={[t.bodyStrong, { color: p.negative }]}>{tr('Delete {month}', { month: getMonthLabel(month.id, appLocale()) })}</Text>
            </Pressable>
          )}
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: p.hairline, paddingBottom: Math.max(insets.bottom, space.lg) }]}>
          <Button label={dirty ? tr('Save') : tr('No changes')} onPress={save} disabled={!dirty || incomeValue <= 0} />
        </View>
      </KeyboardAvoidingView>

      <CategorySheet
        category={editing}
        currencyCode={currencyCode}
        onSave={saveCategory}
        others={cats.filter((c) => c.id !== editing?.id && !editing?.isNew).map((c) => ({ id: c.id, name: c.name }))}
        onCombine={(intoId) => editing && combine(intoId, editing.id, true)}
        onDelete={(id) => {
          setCats((current) => current.filter((c) => c.id !== id));
          setEditing(null);
        }}
        onClose={() => setEditing(null)}
      />

      <TemplateSheet
        visible={templateOpen}
        initialIncome={income}
        currencyCode={currencyCode}
        existingCount={cats.length}
        onApply={applyTemplate}
        onClose={() => setTemplateOpen(false)}
      />

      <Sheet visible={discardOpen} onClose={() => setDiscardOpen(false)}>
        <View style={styles.discard}>
          <Text style={[t.title, { color: p.text }]}>{tr('Discard changes?')}</Text>
          <Text style={[t.caption, { color: p.textSecondary, marginTop: space.xs, marginBottom: space.xl }]}>
            {tr("Your budget edits haven't been saved.")}
          </Text>
          <View style={{ gap: space.sm }}>
            <Button label={tr('Keep editing')} onPress={() => setDiscardOpen(false)} />
            <Button
              label={tr('Discard')}
              variant="secondary"
              onPress={() => {
                setDiscardOpen(false);
                onBack();
              }}
            />
          </View>
        </View>
      </Sheet>
      <Sheet visible={deleteOpen} onClose={() => setDeleteOpen(false)}>
        <View style={styles.discard}>
          <Text style={[t.title, { color: p.text }]}>{tr('Delete {month}?', { month: getMonthLabel(month.id, appLocale()) })}</Text>
          <Text style={[t.caption, { color: p.textSecondary, marginTop: space.xs, marginBottom: space.xl }]}>
            {trn(month.transactions.length, 'Removes its budget and {n} payment from this budget. Goal balances stay unchanged.', 'Removes its budget and {n} payments from this budget. Goal balances stay unchanged.')}
          </Text>
          <View style={{ gap: space.sm }}>
            <Pressable
              onPress={() => {
                const state = useBudgetStore.getState();
                state.updateState({ months: state.months.filter((m) => m.id !== month.id) });
                triggerHaptic('success');
                setDeleteOpen(false);
                onBack();
              }}
              style={styles.deleteMonth}
              accessibilityRole="button"
            >
              <Text style={[t.bodyStrong, { color: p.negative }]}>{tr('Delete month')}</Text>
            </Pressable>
            <Button label={tr('Cancel')} variant="secondary" onPress={() => setDeleteOpen(false)} />
          </View>
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  duplicates: { marginHorizontal: space.xl, marginTop: space.lg, padding: space.lg, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  combineAll: { alignItems: 'center', paddingTop: space.md },
  duplicateRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  deleteMonth: { alignItems: 'center', paddingVertical: space.lg },
  usualRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 4 },
  incomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingVertical: space.sm,
  },
  summary: {
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
  },
  rowMain: { flex: 1 },
  input: {
    width: 112,
    textAlign: 'right',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: 8,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
  },
  footer: {
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  discard: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.md },
});
