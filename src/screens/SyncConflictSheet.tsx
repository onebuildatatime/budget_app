import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { acceptIncoming, keepLocal, useSyncPrompt } from '../logic/sync';
import { triggerHaptic } from '../utils/haptics';
import { usePalette, type as t, space } from '../ui/theme';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/primitives';
import { useToast } from '../ui/Toast';
import { tr, trn } from '../i18n';
import { appLocale } from '../logic/locale';

/** Shown when iCloud has newer data from another device and this phone has unsynced changes too. */
export function SyncConflictSheet() {
  const p = usePalette();
  const incoming = useSyncPrompt((s) => s.incoming);
  const [saving, setSaving] = useState(false);

  const when = incoming
    ? new Date(incoming.exportedAt).toLocaleString(appLocale(), {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
  const transactions = incoming
    ? incoming.data.budgets.reduce((n, b) => n + b.months.reduce((m, x) => m + x.transactions.length, 0), 0)
    : 0;

  const keep = async () => {
    setSaving(true);
    try {
      await keepLocal();
    } catch (e) {
      useToast.getState().show(e instanceof Error ? e.message : tr('Something went wrong.'), 'over');
    } finally {
      setSaving(false);
    }
  };

  // Dismissing without choosing asks again next time.
  const later = () => useSyncPrompt.setState({ incoming: null });

  return (
    <Sheet visible={!!incoming} onClose={() => { if (!saving) later(); }}>
      {incoming && (
        <View style={styles.content}>
          <Text style={[t.title, { color: p.text }]}>{tr('Which data should Budget Buddy keep?')}</Text>
          <Text style={[t.body, { color: p.textSecondary, marginTop: space.sm }]}>
            {tr('Your other device saved changes on {date}. This phone has changes that haven\'t synced yet.', {
              date: when,
            })}
          </Text>
          <Text style={[t.caption, { color: p.textSecondary, marginTop: space.md }]}>
            {[
              trn(incoming.data.budgets.length, '{n} budget', '{n} budgets'),
              trn(transactions, '{n} transaction', '{n} transactions'),
              trn(incoming.data.goals.length, '{n} goal', '{n} goals'),
            ].join(' · ')}
          </Text>
          <View style={{ gap: space.sm, marginTop: space.xl }}>
            <Button
              label={tr("Use the other device's data")}
              disabled={saving}
              onPress={() => {
                acceptIncoming();
                triggerHaptic('success');
              }}
            />
            <Button label={tr("Keep this phone's data")} variant="secondary" onPress={keep} disabled={saving} />
          </View>
          <Text style={[t.caption, { color: p.textTertiary, marginTop: space.md }]}>
            {tr("The data you don't choose is replaced on all your devices. Back up first if you might need it.")}
          </Text>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.md },
});
