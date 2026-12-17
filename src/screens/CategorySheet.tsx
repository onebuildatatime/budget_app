import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { createId, currency, type Category, type CategoryBucket, type ThemeId } from '../../budgetModel';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { usePalette, type as t, space } from '../ui/theme';
import { Sheet } from '../ui/Sheet';
import { Segmented, Button, Chip } from '../ui/primitives';
import { tr } from '../i18n';
import { isSavingsCategory } from '../logic/over';
import { isRepayCategory } from '../logic/trips';

/** `original`: the line's name when the sheet opened, so a rename can take its payments along. */
export type DraftSub = { key: string; name: string; amount: string; goalId?: string; original?: string };
export type DraftCategory = {
  id: string;
  name: string;
  bucket: CategoryBucket;
  planned: string;
  subs: DraftSub[];
  themeId: ThemeId;
  recurring: boolean;
  goalId?: string;
  /** Your choice of what the category is; unset, its name decides. */
  saving?: boolean;
  repay?: boolean;
  isNew?: boolean;
};

export const toAmount = (value: string) => {
  const n = parseFloat(value.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};

export const cleanAmountInput = (value: string) => value.replace(/[^0-9.,]/g, '');

const formatAmount = (n: number) => (n ? String(n) : '');

export function toDraft(c: Category): DraftCategory {
  return {
    id: c.id,
    name: c.name,
    bucket: c.bucket,
    planned: formatAmount(c.planned),
    subs: c.subcategories.map((name) => ({
      key: createId('sub'),
      name,
      original: name,
      amount: formatAmount(c.subcategoryBudgets?.[name] ?? 0),
      goalId: c.subcategoryGoals?.[name],
    })),
    themeId: c.themeId,
    recurring: c.recurring,
    goalId: c.goalId,
    ...(c.saving !== undefined ? { saving: c.saving } : {}),
    ...(c.repay !== undefined ? { repay: c.repay } : {}),
  };
}

export function fromDraft(d: DraftCategory): Category {
  const subs = d.subs
    .map((s) => ({ name: s.name.trim(), amount: toAmount(s.amount), goalId: s.goalId }))
    .filter((s, i, all) => s.name && all.findIndex((x) => x.name === s.name) === i);
  return {
    id: d.id,
    name: d.name.trim(),
    planned: toAmount(d.planned),
    subcategories: subs.map((s) => s.name),
    subcategoryBudgets: Object.fromEntries(subs.filter((s) => s.amount > 0).map((s) => [s.name, s.amount])),
    ...(d.goalId ? { goalId: d.goalId } : {}),
    ...(subs.some((s) => s.goalId)
      ? { subcategoryGoals: Object.fromEntries(subs.filter((s) => s.goalId).map((s) => [s.name, s.goalId!])) }
      : {}),
    bucket: d.bucket,
    themeId: d.themeId,
    recurring: d.recurring,
    ...(d.saving !== undefined ? { saving: d.saving } : {}),
    ...(d.repay !== undefined ? { repay: d.repay } : {}),
  };
}

const buckets = (): { value: CategoryBucket; label: string }[] => [
  { value: 'needs', label: tr('Needs') },
  { value: 'wants', label: tr('Wants') },
  { value: 'savings', label: tr('Savings') },
];

export function CategorySheet({
  category,
  currencyCode,
  onSave,
  onDelete,
  onClose,
  others = [],
  onCombine,
}: {
  category: DraftCategory | null;
  currencyCode: string;
  onSave: (category: DraftCategory) => void;
  /** Without it, the sheet has no Delete (the category's own screen leaves deleting to the month's editor). */
  onDelete?: (id: string) => void;
  onClose: () => void;
  /** Other categories this one can be folded into. */
  others?: { id: string; name: string }[];
  onCombine?: (intoId: string) => void;
}) {
  const p = usePalette();
  const [draft, setDraft] = useState<DraftCategory | null>(category);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [combining, setCombining] = useState(false);
  const [linkingSub, setLinkingSub] = useState<string | null>(null);
  // A new category's budget follows its lines' amounts until a budget is typed.
  const [plannedTyped, setPlannedTyped] = useState(false);
  const goals = useBudgetStore((s) => s.goals);
  const isTrip = useActiveBook()?.kind === 'trip';
  const showBuckets = useBudgetStore((s) => !!s.settings.showBuckets);
  const goalName = (id?: string) => goals.find((g) => g.id === id)?.name;

  useEffect(() => {
    setDraft(category);
    setPlannedTyped(false);
    setConfirmDelete(false);
    setCombining(false);
  }, [category]);

  if (!draft) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;

  const update = (patch: Partial<DraftCategory>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const updateSub = (key: string, patch: Partial<DraftSub>) => {
    const subs = draft.subs.map((s) => (s.key === key ? { ...s, ...patch } : s));
    const total = subs.reduce((sum, s) => sum + toAmount(s.amount), 0);
    update({ subs, ...(draft.isNew && !plannedTyped && 'amount' in patch ? { planned: total > 0 ? String(Math.round(total * 100) / 100) : '' } : {}) });
  };

  const split = draft.subs.reduce((sum, s) => sum + toAmount(s.amount), 0);
  const planned = toAmount(draft.planned);
  const canSave = draft.name.trim().length > 0;

  return (
    <Sheet visible={!!category} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.titleRow}>
          <Text style={[t.title, { color: p.text }]}>{draft.isNew ? tr('New category') : tr('Edit category')}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={tr('Close')}>
            <Feather name="x" size={22} color={p.textSecondary} />
          </Pressable>
        </View>

        <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Name')}</Text>
        <TextInput
          value={draft.name}
          onChangeText={(name) => update({ name })}
          placeholder={tr('e.g. Groceries')}
          placeholderTextColor={p.textTertiary}
          autoFocus={draft.isNew}
          style={[t.body, styles.field, { color: p.text, backgroundColor: p.fill }]}
        />

        {!isTrip && showBuckets && (
          <>
            <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Type')}</Text>
            <Segmented options={buckets()} value={draft.bucket} onChange={(bucket) => update({ bucket })} />
          </>
        )}

        {(() => {
          // What the category is, when its name doesn't say: shown checked as the app reads it now.
          const saving = isSavingsCategory({ name: draft.name, bucket: draft.bucket, saving: draft.saving });
          const repay = isRepayCategory({ name: draft.name, repay: draft.repay });
          const row = (on: boolean, label: string, detail: string, flip: () => void) => (
            <Pressable onPress={flip} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={styles.choice}>
              <Feather name={on ? 'check-square' : 'square'} size={20} color={on ? p.accent : p.textTertiary} />
              <View style={{ flex: 1 }}>
                <Text style={[t.body, { color: p.text }]}>{label}</Text>
                <Text style={[t.caption, { color: p.textSecondary }]}>{detail}</Text>
              </View>
            </Pressable>
          );
          return (
            <View style={{ marginTop: space.md }}>
              {!isTrip && !showBuckets && row(saving, tr('Money put aside'), tr('Savings or a fund: going above its budget is saving more, not overspending.'), () => update({ saving: !saving }))}
              {row(repay, tr('To pay back'), tr('What others paid for you: tick each off once paid back.'), () => update({ repay: !repay }))}
            </View>
          );
        })()}

        <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{isTrip ? tr('Budget') : tr('Monthly budget')}</Text>
        <TextInput
          value={draft.planned}
          onChangeText={(v) => {
            setPlannedTyped(true);
            update({ planned: cleanAmountInput(v) });
          }}
          placeholder="0"
          placeholderTextColor={p.textTertiary}
          keyboardType="decimal-pad"
          style={[t.amount, styles.field, { color: p.text, backgroundColor: p.fill }]}
        />

        {split > 0 && Math.abs(split - planned) >= 0.005 && (
          <Pressable onPress={() => update({ planned: String(Math.round(split * 100) / 100) })} hitSlop={8} accessibilityRole="button" style={{ marginTop: space.sm }}>
            <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Use the lines’ total: {amount}', { amount: currency(split, currencyCode) })}</Text>
          </Pressable>
        )}

        <View style={[styles.label, styles.subHeader]}>
          <Text style={[t.overline, { color: p.textSecondary }]}>{tr('Subcategories')}</Text>
          {split > 0 && (
            <Text style={[t.caption, { color: split > planned ? p.negative : p.textSecondary }]}>
              {tr('{spent} of {planned} split', { spent: currency(split, currencyCode), planned: currency(planned, currencyCode) })}
            </Text>
          )}
        </View>
        {draft.subs.map((s) => (
          <View key={s.key}>
          <View style={styles.subRow}>
            <TextInput
              value={s.name}
              onChangeText={(name) => updateSub(s.key, { name })}
              placeholder={tr('Name')}
              placeholderTextColor={p.textTertiary}
              style={[t.body, styles.field, { flex: 1, color: p.text, backgroundColor: p.fill }]}
            />
            <TextInput
              value={s.amount}
              onChangeText={(v) => updateSub(s.key, { amount: cleanAmountInput(v) })}
              placeholder={tr('Amount')}
              placeholderTextColor={p.textTertiary}
              keyboardType="decimal-pad"
              style={[t.amount, styles.field, styles.subAmount, { color: p.text, backgroundColor: p.fill }]}
            />
            <Pressable
              onPress={() => update({ subs: draft.subs.filter((x) => x.key !== s.key) })}
              hitSlop={8}
              accessibilityLabel={tr('Remove {name}', { name: s.name || tr('subcategory') })}
            >
              <Feather name="minus-circle" size={20} color={p.negative} />
            </Pressable>
          </View>
          {goals.length > 0 && (
            <Pressable
              onPress={() => setLinkingSub(linkingSub === s.key ? null : s.key)}
              style={styles.subGoal}
              accessibilityLabel={tr('Link {name} to a goal', { name: s.name || tr('subcategory') })}
            >
              <Feather name="target" size={13} color={s.goalId ? p.accent : p.textTertiary} />
              <Text style={[t.caption, { color: s.goalId ? p.accent : p.textTertiary }]}>
                {s.goalId ? tr('Pays into {goal}', { goal: goalName(s.goalId) ?? tr('a goal') }) : tr('Link to a goal')}
              </Text>
            </Pressable>
          )}
          {linkingSub === s.key && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.goalChips}>
              <Chip label={tr('None')} variant="subtle" selected={!s.goalId} onPress={() => updateSub(s.key, { goalId: undefined })} />
              {goals.map((g) => (
                <Chip
                  key={g.id}
                  label={g.name}
                  variant="subtle"
                  selected={s.goalId === g.id}
                  onPress={() => {
                    updateSub(s.key, { goalId: g.id });
                    setLinkingSub(null);
                  }}
                />
              ))}
            </ScrollView>
          )}
          </View>
        ))}
        <Pressable
          onPress={() => update({ subs: [...draft.subs, { key: createId('sub'), name: '', amount: '' }] })}
          style={styles.addSub}
        >
          <Feather name="plus-circle" size={20} color={p.accent} />
          <Text style={[t.body, { color: p.accent }]}>{tr('Add subcategory')}</Text>
        </Pressable>
        <Text style={[t.caption, { color: p.textTertiary }]}>{tr('Subcategory amounts are optional.')}</Text>

        {goals.length > 0 && (
          <>
            <Text style={[t.overline, styles.label, { color: p.textSecondary }]}>{tr('Pays into a goal')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.goalChips}>
              <Chip label={tr('None')} selected={!draft.goalId} onPress={() => update({ goalId: undefined })} />
              {goals.map((g) => (
                <Chip key={g.id} label={g.name} selected={draft.goalId === g.id} onPress={() => update({ goalId: g.id })} />
              ))}
            </ScrollView>
            <Text style={[t.caption, { color: p.textTertiary, marginTop: space.xs }]}>
              {tr("Money you log here from now on is added to the goal automatically. A subcategory's own link takes priority.")}
            </Text>
          </>
        )}

        {!draft.isNew && onCombine && others.length > 0 && (
          <>
            <Pressable onPress={() => setCombining((v) => !v)} style={styles.combine} accessibilityRole="button">
              <Feather name="git-merge" size={16} color={p.accent} />
              <Text style={[t.body, { color: p.accent }]}>{tr('Combine with another category')}</Text>
            </Pressable>
            {combining && (
              <>
                <Text style={[t.caption, { color: p.textTertiary, marginBottom: space.sm }]}>
                  {tr('Its payments and subcategories move to the one you pick.')}
                </Text>
                <View style={styles.combineChips}>
                  {others.map((o) => (
                    <Chip key={o.id} label={o.name} selected={false} onPress={() => onCombine(o.id)} />
                  ))}
                </View>
              </>
            )}
          </>
        )}

        <View style={styles.actions}>
          <Button label={draft.isNew ? tr('Add category') : tr('Done')} onPress={() => onSave(draft)} disabled={!canSave} />
          {!draft.isNew && onDelete && (
            <Pressable
              onPress={() => (confirmDelete ? onDelete(draft.id) : setConfirmDelete(true))}
              style={styles.delete}
            >
              <Text style={[t.bodyStrong, { color: p.negative }]}>
                {confirmDelete ? tr('Tap again to delete') : tr('Delete category')}
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  choice: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.sm, minHeight: 44 },
  combine: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, marginTop: space.md },
  combineChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  content: { paddingHorizontal: space.xl, paddingBottom: space.md },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.sm,
  },
  label: { marginTop: space.lg, marginBottom: space.sm },
  subHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  field: {
    borderRadius: 10,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  subAmount: { width: 96, textAlign: 'right' },
  subGoal: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -2, marginBottom: space.sm, marginLeft: 2 },
  goalChips: { gap: space.sm, paddingBottom: space.sm },
  addSub: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  actions: { marginTop: space.xl, gap: space.sm },
  delete: { alignItems: 'center', paddingVertical: space.md },
});
