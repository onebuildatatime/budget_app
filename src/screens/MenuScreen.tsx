import React, { useEffect, useState, type ReactNode } from 'react';
import { View, Text, ScrollView, Pressable, Switch, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { currency, currencyOptions, getMonthId, getMonthLabel } from '../../budgetModel';
import { buildBackup, parseBackup, transactionsCsv, type BackupData } from '../logic/backup';
import { materializeBooks } from '../logic/books';
import { exportYearFile } from '../logic/yearFile';
import { pickTextFile, shareTextFile } from '../logic/files';
import { formatTripRange, toDateKey, budgetMonthFor, monthPeriod, suggestedStartDay } from '../logic/period';
import { triggerHaptic } from '../utils/haptics';
import { biometricLabel, canUseLock, cancelDailyReminder, cancelWeeklySummary, isNative, scheduleDailyReminder, scheduleWeeklySummary, unlock } from '../logic/device';
import { weeklySummaryText } from '../logic/smart';
import { appLocale } from '../logic/locale';
import { fromDateKey } from '../logic/period';
import { cloudSupported } from '../logic/cloud';
import { disableSync, enableSync } from '../logic/sync';
import { languages, systemLanguage, tr, trn, type LanguageChoice } from '../i18n';
import { usePalette, type as t, space } from '../ui/theme';
import { LookPicker } from '../ui/LookPicker';
import { Screen, LargeTitle, SectionLabel, Divider, Button } from '../ui/primitives';
import { Sheet } from '../ui/Sheet';
import { type ImportedFile } from '../logic/csvImport';
import { pickImportFiles } from '../logic/importFile';
import { ImportSheet } from './CsvImportSheet';
import { PlanWithAiSheet } from './PlanWithAiSheet';

type Notice = { tone: 'ok' | 'error'; text: string } | null;

export function MenuScreen({
  monthId,
  onOpenBudgets,
  onOpenSwitcher,
  onEditBudget,
  onNewBudget,
  onNewBook,
  onOpenAccounts,
  onOpenCurrency,
  onOpenTrends,
}: {
  monthId: string;
  onOpenBudgets: () => void;
  onOpenSwitcher: () => void;
  onEditBudget: () => void;
  onNewBudget: () => void;
  onNewBook: () => void;
  onOpenAccounts: () => void;
  onOpenCurrency: () => void;
  onOpenTrends: () => void;
}) {
  const p = usePalette();
  const book = useActiveBook();
  const monthCount = useBudgetStore((s) => s.months.length);
  const hasMonth = useBudgetStore((s) => s.months.some((m) => m.id === monthId));
  const budgetCount = useBudgetStore((s) => s.budgets.length);
  const accountCount = useBudgetStore((s) => s.accounts.length);
  const preferences = useBudgetStore((s) => s.preferences);
  const updateState = useBudgetStore((s) => s.updateState);
  const restoreBackup = useBudgetStore((s) => s.restoreBackup);
  const settings = useBudgetStore((s) => s.settings);
  const updateSettings = useBudgetStore((s) => s.updateSettings);
  const [lockLabel, setLockLabel] = useState('Face ID');
  const [languageOpen, setLanguageOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (isNative) biometricLabel().then(setLockLabel);
  }, []);
  const currencyLabel = currencyOptions.find((o) => o.code === preferences.currencyCode)?.label;
  const isTrip = book?.kind === 'trip';
  const budgetName = book?.name ?? tr('Budget');
  const languageName = (code: string) => languages.find((l) => l.code === code)?.name ?? code;

  const [notice, setNotice] = useState<Notice>(null);
  const [pending, setPending] = useState<BackupData | null>(null);
  const [importFiles, setImportFiles] = useState<ImportedFile[] | null>(null);

  const today = toDateKey(new Date());

  const run = async (action: () => Promise<string | void>) => {
    setNotice(null);
    try {
      const message = await action();
      if (message) setNotice({ tone: 'ok', text: message });
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : tr('Something went wrong.') });
    }
  };

  const backUp = () =>
    run(async () => {
      const backup = buildBackup(useBudgetStore.getState());
      await shareTextFile(`budget-buddy-backup-${today}.json`, JSON.stringify(backup, null, 2), 'application/json');
      return tr('Backup ready. Save it somewhere safe, like iCloud Drive or Google Drive.');
    });

  const exportYear = () =>
    run(async () => {
      const state = useBudgetStore.getState();
      const book = state.budgets.find((b) => b.id === state.activeBudgetId);
      const safe = (book?.name ?? 'budget').replace(/[^\w-]+/g, '-');
      await shareTextFile(`${safe}-yearly-${today}.csv`, exportYearFile(state.months, state.goals, state.accounts, state.preferences.currencyCode), 'text/csv');
      return tr('Yearly file exported.');
    });

  const exportCsv = () =>
    run(async () => {
      const state = useBudgetStore.getState();
      await shareTextFile(`budget-buddy-transactions-${today}.csv`, transactionsCsv(materializeBooks(state), state.accounts), 'text/csv');
      return tr('Transactions exported.');
    });

  const chooseBackup = () =>
    run(async () => {
      const text = await pickTextFile();
      if (text !== null) setPending(parseBackup(text));
    });

  const chooseCsv = () =>
    run(async () => {
      const files = await pickImportFiles();
      if (files) setImportFiles(files);
    });

  const changeReminderTime = (deltaMinutes: number) =>
    run(async () => {
      const total = (settings.reminder.hour * 60 + settings.reminder.minute + deltaMinutes + 24 * 60) % (24 * 60);
      const reminder = { enabled: true, hour: Math.floor(total / 60), minute: total % 60 };
      updateSettings({ reminder });
      await scheduleDailyReminder(reminder.hour, reminder.minute);
    });

  const pendingStats = pending && {
    budgets: pending.budgets.length,
    months: pending.budgets.reduce((n, b) => n + b.months.length, 0),
    transactions: pending.budgets.reduce((n, b) => n + b.months.reduce((m, x) => m + x.transactions.length, 0), 0),
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
        <LargeTitle>{tr('Menu')}</LargeTitle>

        <SectionLabel>{tr('Budget')}</SectionLabel>
        <Row
          icon={isTrip ? 'map' : 'briefcase'}
          label={budgetName}
          detail={
            isTrip && book?.trip
              ? formatTripRange(book.trip)
              : budgetCount > 1
                ? tr('Switch between your {n} budgets', { n: budgetCount })
                : tr('Switch or add budgets')
          }
          onPress={onOpenSwitcher}
        />
        <Divider inset={space.xl + 32} />
        {!isTrip && (
          <>
            <Row icon="calendar" label={tr('Months')} value={`${monthCount}`} onPress={onOpenBudgets} />
            <Divider inset={space.xl + 32} />
          </>
        )}
        {hasMonth && (
          <>
            <Row
              icon="sliders"
              label={isTrip ? tr('Edit trip budget') : tr('Edit {month}', { month: getMonthLabel(monthId, appLocale()) })}
              detail={isTrip ? tr('Total, categories and subcategories') : tr('Income, categories and subcategories')}
              onPress={onEditBudget}
            />
            <Divider inset={space.xl + 32} />
          </>
        )}
        <Row icon="bar-chart-2" label={tr('Trends')} onPress={onOpenTrends} />
        <Divider inset={space.xl + 32} />
        {!isTrip && (
          <>
            <Row icon="plus-circle" label={tr('Set up another month')} onPress={onNewBudget} />
            <Divider inset={space.xl + 32} />
          </>
        )}
        <Row icon="plus-square" label={tr('New budget')} detail={tr('Monthly, or for a trip or event')} onPress={onNewBook} />

        <SectionLabel>{tr('Money')}</SectionLabel>
        <Row icon="credit-card" label={tr('Accounts')} value={`${accountCount}`} onPress={onOpenAccounts} />
        <Divider inset={space.xl + 32} />
        <Row
          icon="dollar-sign"
          label={tr('Currency')}
          detail={tr('For {name}', { name: budgetName })}
          value={currencyLabel ?? preferences.currencyCode}
          onPress={onOpenCurrency}
        />

        <SectionLabel>{tr('Data')}</SectionLabel>
        {cloudSupported && (
          <>
            <SwitchRow
              icon="cloud"
              label={tr('Sync with iCloud')}
              detail={
                settings.icloud.enabled
                  ? settings.icloud.lastSyncAt
                    ? tr('On. Last synced {time}', { time: syncTime(settings.icloud.lastSyncAt) })
                    : tr('On')
                  : tr('Keep your iPhone and iPad up to date')
              }
              value={settings.icloud.enabled}
              disabled={syncing}
              onChange={(on) =>
                run(async () => {
                  if (!on) return disableSync();
                  setSyncing(true);
                  try {
                    await enableSync();
                  } finally {
                    setSyncing(false);
                  }
                  return tr('iCloud sync is on. Turn it on with the same Apple Account on your other devices.');
                })
              }
            />
            <Divider inset={space.xl + 32} />
          </>
        )}
        <Row icon="upload-cloud" label={tr('Back up everything')} detail={tr('All budgets, goals and accounts in one file')} onPress={backUp} />
        <Divider inset={space.xl + 32} />
        <Row icon="download-cloud" label={tr('Restore from a backup')} onPress={chooseBackup} />
        <Divider inset={space.xl + 32} />
        <Row icon="file-text" label={tr('Export transactions')} detail={tr('CSV for Excel, Numbers or Sheets')} onPress={exportCsv} />
        <Divider inset={space.xl + 32} />
        <Row icon="layers" label={tr('Export yearly file')} detail={tr('This budget with plans, income and sources, to import again')} onPress={exportYear} />
        <Divider inset={space.xl + 32} />
        <Row icon="download" label={tr('Import from file')} onPress={chooseCsv} />
        <Divider inset={space.xl + 32} />
        <Row icon="message-circle" label={tr('Plan with AI')} detail={tr('Make a budget with ChatGPT or Claude, then import it')} onPress={() => setPlanOpen(true)} />
        {notice && (
          <View style={[styles.notice, { backgroundColor: p.fill }]}>
            <Feather
              name={notice.tone === 'ok' ? 'check-circle' : 'alert-circle'}
              size={16}
              color={notice.tone === 'ok' ? p.positive : p.negative}
            />
            <Text style={[t.caption, { color: p.text, flex: 1 }]}>{notice.text}</Text>
          </View>
        )}
        <Text style={[t.caption, styles.footnote, { color: p.textTertiary }]}>
          {settings.icloud.enabled
            ? tr('Your data is stored on this phone and in your iCloud account. Budget Buddy has no servers.')
            : tr('Your data is stored only on this phone. Back up regularly so you can restore it on a new one.')}
        </Text>

        <SectionLabel>{tr('Preferences')}</SectionLabel>
        <Row
          icon="globe"
          label={tr('Language')}
          value={languageName(settings.language === 'system' ? systemLanguage : settings.language)}
          onPress={() => setLanguageOpen(true)}
        />
        <Divider inset={space.xl + 32} />
        <MonthStartRow />
        <Divider inset={space.xl + 32} />
        {!isNative && (
          <Text style={[t.caption, styles.footnote, { color: p.textTertiary, paddingTop: 0, paddingBottom: space.sm }]}>
            {tr('Reminders, app lock and automatic backups work in the iPhone and Android app.')}
          </Text>
        )}
        <SwitchRow
          icon="trending-up"
          label={tr('Pace warnings')}
          detail={tr('On Home, when a category is heading over its budget')}
          value={settings.paceWarnings}
          onChange={(on) => updateSettings({ paceWarnings: on })}
        />
        <SwitchRow
          icon="calendar"
          label={tr('Weekly summary')}
          detail={tr("Sundays at 18:00: what's left this month")}
          value={settings.weeklySummary}
          disabled={!isNative}
          onChange={(on) =>
            run(async () => {
              if (!on) {
                await cancelWeeklySummary();
                updateSettings({ weeklySummary: false });
                return;
              }
              const state = useBudgetStore.getState();
              const body = weeklySummaryText(state.months.find((m) => m.id === budgetMonthFor()), new Date(), (n) => currency(n, state.preferences.currencyCode), tr) ?? tr('See how your month is going.');
              const ok = await scheduleWeeklySummary(body, true);
              if (!ok) throw new Error(tr('Allow notifications for Budget Buddy in your phone settings to get reminders.'));
              updateSettings({ weeklySummary: true });
            })
          }
        />
        <SwitchRow
          icon="bell"
          label={tr('Daily reminder')}
          detail={
            settings.reminder.enabled
              ? tr('Every day at {time}', { time: timeLabel(settings.reminder.hour, settings.reminder.minute) })
              : tr('A nudge to log what you spent')
          }
          value={settings.reminder.enabled}
          disabled={!isNative}
          onChange={(on) =>
            run(async () => {
              if (!on) {
                await cancelDailyReminder();
                updateSettings({ reminder: { ...settings.reminder, enabled: false } });
                return;
              }
              const ok = await scheduleDailyReminder(settings.reminder.hour, settings.reminder.minute);
              if (!ok) throw new Error(tr('Allow notifications for Budget Buddy in your phone settings to get reminders.'));
              updateSettings({ reminder: { ...settings.reminder, enabled: true } });
            })
          }
        />
        {settings.reminder.enabled && (
          <View style={styles.timeRow}>
            <Pressable
              accessibilityLabel={tr('Earlier')}
              hitSlop={10}
              onPress={() => changeReminderTime(-30)}
              style={[styles.timeButton, { backgroundColor: p.fill }]}
            >
              <Feather name="minus" size={16} color={p.text} />
            </Pressable>
            <Text style={[t.bodyStrong, { color: p.text, minWidth: 90, textAlign: 'center' }]}>
              {timeLabel(settings.reminder.hour, settings.reminder.minute)}
            </Text>
            <Pressable
              accessibilityLabel={tr('Later')}
              hitSlop={10}
              onPress={() => changeReminderTime(30)}
              style={[styles.timeButton, { backgroundColor: p.fill }]}
            >
              <Feather name="plus" size={16} color={p.text} />
            </Pressable>
          </View>
        )}
        <Divider inset={space.xl + 32} />
        <SwitchRow
          icon="lock"
          label={tr('Lock with {method}', { method: lockLabel })}
          detail={tr('Asks when you open the app')}
          value={settings.lock}
          disabled={!isNative}
          onChange={(on) =>
            run(async () => {
              if (on) {
                if (!(await canUseLock())) throw new Error(tr('Set up {method} or a passcode on your phone first.', { method: lockLabel }));
                if (!(await unlock())) return;
              }
              updateSettings({ lock: on });
            })
          }
        />
        <Divider inset={space.xl + 32} />
        <SwitchRow
          icon="archive"
          label={tr('Automatic backups')}
          detail={
            settings.autoBackup
              ? tr('Daily, last 7 kept in Files › Budget Buddy › Backups') +
                (settings.lastAutoBackup
                  ? '. ' +
                    tr('Last: {date}', {
                      date: fromDateKey(settings.lastAutoBackup).toLocaleDateString(appLocale(), { month: 'short', day: 'numeric' }),
                    })
                  : '')
              : tr('Off')
          }
          value={settings.autoBackup}
          disabled={!isNative}
          onChange={(on) => updateSettings({ autoBackup: on })}
        />

        <SectionLabel>{tr('Appearance')}</SectionLabel>
        <LookPicker />
        <Text style={[t.caption, { color: p.textTertiary, paddingHorizontal: space.xl }]}>
          {tr("Looks with a light version follow your phone's light or dark setting.")}
        </Text>
      </ScrollView>

      <Sheet visible={!!pending} onClose={() => setPending(null)}>
        {pending && pendingStats && (
          <View style={styles.sheet}>
            <Text style={[t.title, { color: p.text }]}>{tr('Replace your data?')}</Text>
            <Text style={[t.body, { color: p.textSecondary, marginTop: space.sm }]}>
              {tr('This backup has: {contents}.', {
                contents: [
                  trn(pendingStats.budgets, '{n} budget', '{n} budgets'),
                  trn(pendingStats.months, '{n} month', '{n} months'),
                  trn(pendingStats.transactions, '{n} transaction', '{n} transactions'),
                  trn(pending.goals.length, '{n} goal', '{n} goals'),
                  trn(pending.accounts.length, '{n} account', '{n} accounts'),
                ].join(', '),
              })}
            </Text>
            <Text style={[t.body, { color: p.warning, marginTop: space.md }]}>
              {tr('Everything currently in the app will be replaced. Back up first if you might need it.')}
            </Text>
            <View style={{ gap: space.sm, marginTop: space.xl }}>
              <Button
                label={tr('Replace with backup')}
                onPress={() => {
                  restoreBackup(pending);
                  setPending(null);
                  triggerHaptic('success');
                  setNotice({ tone: 'ok', text: tr('Backup restored.') });
                }}
              />
              <Button label={tr('Cancel')} variant="secondary" onPress={() => setPending(null)} />
            </View>
          </View>
        )}
      </Sheet>

      {importFiles && <ImportSheet files={importFiles} onClose={() => setImportFiles(null)} onImported={(count, planOnly) => {
        setImportFiles(null);
        setNotice({ tone: 'ok', text: planOnly ? tr('Budget created.') : tr('{n} transactions added.', { n: count }) });
        triggerHaptic('success');
      }} />}

      <Sheet visible={languageOpen} onClose={() => setLanguageOpen(false)}>
        <View style={styles.sheet}>
          <Text style={[t.title, { color: p.text, marginBottom: space.md }]}>{tr('Language')}</Text>
          {(['system', ...languages.map((l) => l.code)] as LanguageChoice[]).map((code) => {
            const selected = settings.language === code;
            return (
              <Pressable
                key={code}
                onPress={() => {
                  setLanguageOpen(false);
                  updateSettings({ language: code });
                }}
                style={({ pressed }) => [styles.languageRow, pressed && { backgroundColor: p.fill }]}
              >
                <Text style={[t.body, { color: p.text, flex: 1 }]}>
                  {code === 'system' ? tr('Same as phone ({language})', { language: languageName(systemLanguage) }) : languageName(code)}
                </Text>
                {selected && <Feather name="check" size={18} color={p.accent} />}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
      <PlanWithAiSheet visible={planOpen} monthId={monthId} onClose={() => setPlanOpen(false)} />
    </Screen>
  );
}

const syncTime = (at: number) => {
  const date = new Date(at);
  const today = toDateKey(date) === toDateKey(new Date());
  return today
    ? date.toLocaleTimeString(appLocale(), { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString(appLocale(), { month: 'short', day: 'numeric' });
};

const timeLabel = (hour: number, minute: number) =>
  new Date(2026, 0, 1, hour, minute).toLocaleTimeString(appLocale(), { hour: 'numeric', minute: '2-digit' });

function SwitchRow({
  icon,
  label,
  detail,
  value,
  disabled,
  onChange,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  detail?: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const p = usePalette();
  return (
    <View style={[styles.row, disabled && { opacity: 0.5 }]}>
      <Feather name={icon} size={18} color={p.textSecondary} style={{ width: 20 }} />
      <View style={{ flex: 1 }}>
        <Text style={[t.body, { color: p.text }]}>{label}</Text>
        {detail && <Text style={[t.caption, { color: p.textSecondary, marginTop: 1 }]}>{detail}</Text>}
      </View>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: p.accent, false: p.hairline }}
        accessibilityLabel={label}
      />
    </View>
  );
}

/** The day budget months start: the 1st, or payday. Suggests the day the history shows. */
function MonthStartRow() {
  const p = usePalette();
  const day = useBudgetStore((s) => s.settings.monthStartDay);
  const months = useBudgetStore((s) => s.months);
  const updateSettings = useBudgetStore((s) => s.updateSettings);
  const suggested = suggestedStartDay(months);
  const set = (next: number) => {
    triggerHaptic('selection');
    updateSettings({ monthStartDay: Math.min(28, Math.max(1, next)) });
  };
  const label = (d: number) => (d === 1 ? tr('The 1st') : tr('Day {n}', { n: d }));
  const range = day === 1 ? null : monthPeriod(budgetMonthFor());
  return (
    <View style={[styles.row, { flexWrap: 'wrap' }]}>
      <Feather name="sunrise" size={18} color={p.textSecondary} style={{ width: 20 }} />
      <View style={{ flex: 1 }}>
        <Text style={[t.body, { color: p.text }]}>{tr('Budget month starts')}</Text>
        <Text style={[t.caption, { color: p.textSecondary, marginTop: 1 }]}>
          {range
            ? tr('{month} runs {start} to {end}', {
                month: getMonthLabel(budgetMonthFor(), appLocale()),
                start: range.start.toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' }),
                end: range.end.toLocaleDateString(appLocale(), { day: 'numeric', month: 'short' }),
              })
            : tr('Calendar months, or from payday')}
        </Text>
        {suggested && suggested !== day && (
          <Pressable onPress={() => set(suggested)} hitSlop={6}>
            <Text style={[t.caption, { color: p.accent, fontWeight: '600', marginTop: 4 }]}>{tr('Your months usually start on day {n}. Use it', { n: suggested })}</Text>
          </Pressable>
        )}
      </View>
      <Pressable onPress={() => set(day - 1)} hitSlop={8} style={[styles.timeButton, { backgroundColor: p.fill }]} accessibilityLabel={tr('Earlier')}>
        <Feather name="minus" size={16} color={p.text} />
      </Pressable>
      <Text style={[t.bodyStrong, { color: p.text, minWidth: 64, textAlign: 'center' }]}>{label(day)}</Text>
      <Pressable onPress={() => set(day + 1)} hitSlop={8} style={[styles.timeButton, { backgroundColor: p.fill }]} accessibilityLabel={tr('Later')}>
        <Feather name="plus" size={16} color={p.text} />
      </Pressable>
    </View>
  );
}

function Row({
  icon,
  label,
  detail,
  value,
  onPress,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  detail?: string;
  value?: ReactNode;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: p.fill }]}>
      <Feather name={icon} size={18} color={p.textSecondary} style={{ width: 20 }} />
      <View style={{ flex: 1 }}>
        <Text style={[t.body, { color: p.text }]}>{label}</Text>
        {detail && <Text style={[t.caption, { color: p.textSecondary, marginTop: 1 }]}>{detail}</Text>}
      </View>
      {value !== undefined && <Text style={[t.body, { color: p.textSecondary }]}>{value}</Text>}
      <Feather name="chevron-right" size={18} color={p.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.xl, paddingVertical: 14 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginHorizontal: space.xl,
    marginTop: space.sm,
    padding: space.md,
    borderRadius: 10,
  },
  footnote: { paddingHorizontal: space.xl, paddingTop: space.sm },
  sheet: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.md },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingLeft: space.xl + 32,
    paddingBottom: space.md,
  },
  languageRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderRadius: 10 },
  timeButton: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
