import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Share, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { compareMonthIds, currency, getMonthId, getMonthLabel } from '../../budgetModel';
import { aiPrompt, buildPlanMonth, exportPlan, parsePlan, PlanError, type ParsedPlan } from '../logic/planFormat';
import { pickTextFile, shareTextFile } from '../logic/files';
import { appLocale } from '../logic/locale';
import { useImportNavigation } from '../store/useImportNavigation';
import { triggerHaptic } from '../utils/haptics';
import { usePalette, type as t, space } from '../ui/theme';
import { Button } from '../ui/primitives';
import { Sheet } from '../ui/Sheet';
import { useToast } from '../ui/Toast';
import { tr, trn } from '../i18n';
import { budgetMonthFor } from '../logic/period';

/**
 * Plan a budget with ChatGPT or Claude: share a prompt that explains the plan format (with the current budget to
 * start from), then paste or open the plan the AI writes and import it.
 */
export function PlanWithAiSheet({ visible, monthId, onClose }: { visible: boolean; monthId: string; onClose: () => void }) {
  const p = usePalette();
  const months = useBudgetStore((s) => s.months);
  const goals = useBudgetStore((s) => s.goals);
  const currencyCode = useBudgetStore((s) => s.preferences.currencyCode);
  const book = useActiveBook();
  const [text, setText] = useState('');
  const [intoCurrent, setIntoCurrent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setText('');
    setError('');
  }, [visible]);

  const viewed = months.find((m) => m.id === monthId) ?? [...months].sort((a, b) => compareMonthIds(b.id, a.id))[0];
  const currentPlan = viewed && viewed.categories.length > 0 && book ? exportPlan(book.name, currencyCode, viewed, goals) : undefined;

  const parsed = useMemo((): { plan?: ParsedPlan; error?: string } => {
    if (!text.trim()) return {};
    try {
      return { plan: parsePlan(text) };
    } catch (e) {
      return { error: e instanceof PlanError ? e.message : tr('Something went wrong.') };
    }
  }, [text]);
  const plan = parsed.plan;
  const planMonth = plan?.monthId ?? budgetMonthFor();
  const planCurrency = plan?.currency ?? currencyCode;
  // A plan can become a month of this budget only where that month is still empty, in the same currency.
  const existing = months.find((m) => m.id === planMonth);
  const canAddHere = book?.kind !== 'trip' && planCurrency === currencyCode && (!existing || (existing.categories.length === 0 && existing.transactions.length === 0));

  useEffect(() => setIntoCurrent(canAddHere), [canAddHere]);

  const askAi = async () => {
    try {
      await Share.share({ message: aiPrompt(currentPlan) });
    } catch {
      setError(tr('Something went wrong.'));
    }
  };

  const openFile = async () => {
    try {
      const content = await pickTextFile();
      if (content !== null) setText(content);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('Something went wrong.'));
    }
  };

  const exportCurrent = async () => {
    if (!currentPlan) return;
    try {
      await shareTextFile('budget-plan.csv', currentPlan, 'text/csv');
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('Something went wrong.'));
    }
  };

  const importPlan = () => {
    if (!plan) return;
    const state = useBudgetStore.getState();
    const built = buildPlanMonth(plan, planMonth, planCurrency, state.goals);
    if (intoCurrent && canAddHere) {
      state.updateState({
        months: [...state.months.filter((m) => m.id !== planMonth), built.month].sort((a, b) => compareMonthIds(a.id, b.id)),
        goals: built.goals,
      });
    } else {
      state.createBudget({ name: plan.name || tr('Planned budget'), currencyCode: planCurrency, months: [built.month], kind: 'monthly' });
      useBudgetStore.getState().updateState({ goals: built.goals });
    }
    useImportNavigation.getState().showImport({ budgetId: useBudgetStore.getState().activeBudgetId, monthId: planMonth });
    triggerHaptic('success');
    useToast.getState().show(tr('Plan imported'), 'success');
    onClose();
  };

  const total = plan ? plan.categories.reduce((sum, c) => sum + (c.planned || c.subs.reduce((s, x) => s + x.planned, 0)), 0) : 0;

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={[t.title, { color: p.text }]}>{tr('Plan with AI')}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={tr('Close')}>
            <Feather name="x" size={22} color={p.textSecondary} />
          </Pressable>
        </View>
        <Text style={[t.body, { color: p.textSecondary }]}>
          {tr('Plan your budget in a chat with ChatGPT or Claude, then bring the finished plan back here.')}
        </Text>

        <Step n={1} title={tr('Ask AI')} p={p}>
          <Text style={[t.caption, { color: p.textSecondary }]}>
            {currentPlan
              ? tr('Shares a message that explains the plan format, with your current budget to start from. Send it to ChatGPT or Claude.')
              : tr('Shares a message that explains the plan format. Send it to ChatGPT or Claude.')}
          </Text>
          <Button label={tr('Share message for AI')} variant="secondary" onPress={askAi} />
        </Step>

        <Step n={2} title={tr('Bring the plan back')} p={p}>
          <Text style={[t.caption, { color: p.textSecondary }]}>{tr('Copy the plan from the chat and paste it here, or open it as a file.')}</Text>
          <TextInput
            value={text}
            onChangeText={(v) => {
              setText(v);
              setError('');
            }}
            multiline
            placeholder={'kind,name,amount,category,…'}
            placeholderTextColor={p.textTertiary}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.paste, { color: p.text, backgroundColor: p.fill }]}
          />
          <Pressable onPress={openFile} hitSlop={8} style={styles.link} accessibilityRole="button">
            <Feather name="file-text" size={15} color={p.accent} />
            <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Open a file instead')}</Text>
          </Pressable>
        </Step>

        {plan && (
          <View style={[styles.summary, { backgroundColor: p.fill }]}>
            <Text style={[t.bodyStrong, { color: p.text }]}>{plan.name || tr('Planned budget')}</Text>
            <Text style={[t.caption, { color: p.textSecondary }]}>
              {getMonthLabel(planMonth, appLocale())} · {trn(plan.categories.length, '{n} category', '{n} categories')} · {currency(total, planCurrency)}
              {plan.goals.length > 0 ? ` · ${trn(plan.goals.length, '{n} goal', '{n} goals')}` : ''}
            </Text>
            {canAddHere && (
              <View style={styles.choice}>
                {([true, false] as const).map((here) => (
                  <Pressable
                    key={String(here)}
                    onPress={() => setIntoCurrent(here)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: intoCurrent === here }}
                    style={[styles.option, { borderColor: intoCurrent === here ? p.accent : p.hairline, backgroundColor: p.elevated }]}
                  >
                    <Feather name={intoCurrent === here ? 'check-circle' : 'circle'} size={16} color={intoCurrent === here ? p.accent : p.textTertiary} />
                    <Text style={[t.caption, { color: p.text, flex: 1 }]}>
                      {here ? tr('Add as {month} of {name}', { month: getMonthLabel(planMonth, appLocale()), name: book?.name ?? '' }) : tr('Make it a new budget')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}
        {!!(parsed.error || error) && <Text style={[t.caption, { color: p.negative }]}>{parsed.error || error}</Text>}
        <Button label={tr('Import plan')} onPress={importPlan} disabled={!plan} />

        {currentPlan && (
          <Pressable onPress={exportCurrent} style={[styles.link, { alignSelf: 'center', marginTop: space.sm }]} accessibilityRole="button">
            <Feather name="share" size={15} color={p.accent} />
            <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{tr('Export this budget as a plan')}</Text>
          </Pressable>
        )}
      </ScrollView>
    </Sheet>
  );
}

function Step({ n, title, p, children }: { n: number; title: string; p: ReturnType<typeof usePalette>; children: React.ReactNode }) {
  return (
    <View style={styles.step}>
      <View style={styles.stepHead}>
        <View style={[styles.badge, { backgroundColor: p.accent }]}>
          <Text style={[t.caption, { color: p.onAccent, fontWeight: '700' }]}>{n}</Text>
        </View>
        <Text style={[t.bodyStrong, { color: p.text }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { gap: space.sm, marginTop: space.sm },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  paste: { minHeight: 110, maxHeight: 200, borderRadius: 12, padding: space.md, fontSize: 13, fontFamily: 'Menlo', textAlignVertical: 'top' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  summary: { borderRadius: 14, padding: space.md, gap: 4 },
  choice: { gap: space.sm, marginTop: space.sm },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: 12, borderWidth: 1 },
});
