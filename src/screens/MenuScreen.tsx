import React, { useEffect, useState, type ReactNode } from 'react';
import { View, Text, ScrollView, Pressable, Switch, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore, useActiveBook } from '../store/useBudgetStore';
import { currency, currencyOptions, getMonthLabel } from '../../budgetModel';
import { buildBackup, parseBackup, transactionsCsv, type BackupData } from '../logic/backup';
import { materializeBooks } from '../logic/books';
import { exportYearFile } from '../logic/yearFile';
import { listBackups, pickTextFile, readBackupFile, shareTextFile, type BackupEntry } from '../logic/files';
import { backupBefore } from '../ui/safetyBackup';
import { formatTripRange, toDateKey, budgetMonthFor, monthPeriod, suggestedStartDay } from '../logic/period';
import { triggerHaptic } from '../utils/haptics';
import { biometricLabel, canUseLock, cancelWeeklySummary, isNative, scheduleWeeklySummary, unlock } from '../logic/device';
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

type Notice = { tone: 'ok' | 'error'; text: string } | null;

export function MenuScreen({
  monthId,
  onOpenBudgets,
  onOpenSwitcher,
  onEditBudget,
  onOpenAccounts,
  onOpenCurrency,
}: {
  monthId: string;
  onOpenBudgets: () => void;
  onOpenSwitcher: () => void;
  onEditBudget: () => void;
  onOpenAccounts: () => void;
  onOpenCurrency: () => void;
}) {
  const p = usePalette();
  const book = useActiveBook();
  const monthCount = useBudgetStore((s) => s.months.length);
  const hasMonth = useBudgetStore((s) => s.months.some((m) => m.id === monthId));
  const budgetCount = useBudgetStore((s) => s.budgets.length);
  const accountCount = useBudgetStore((s) => s.accounts.length);
  const preferences = useBudgetStore((s) => s.preferences);
  const restoreBackup = useBudgetStore((s) => s.restoreBackup);
  const settings = useBudgetStore((s) => s.settings);
  const updateSettings = useBudgetStore((s) => s.updateSettings);
  const [lockLabel, setLockLabel] = useState('Face ID');
  const [languageOpen, setLanguageOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [sheet, setSheet] = useState<'backup' | 'export' | null>(null);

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

  const [recent, setRecent] = useState<BackupEntry[]>([]);
  useEffect(() => {
    if (sheet !== 'backup') return;
    try {
      setRecent(listBackups().slice(0, 6));
    } catch {
      setRecent([]);
    }
  }, [sheet]);
  const when = (at: Date, withTime: boolean) =>
    at.toLocaleString(appLocale(), withTime ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' });
  const lastBackup = settings.lastBackupAt
    ? when(new Date(settings.lastBackupAt), true)
    : settings.lastAutoBackup
      ? when(fromDateKey(settings.lastAutoBackup), false)
      : null;
  const openBackup = (entry: BackupEntry) =>
    run(async () => {
      setPending(parseBackup(await readBackupFile(entry.name)));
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

        <Row
          icon="dollar-sign"
          label={tr('Currency')}
          detail={tr('For {name}', { name: budgetName })}
          value={currencyLabel ?? preferences.currencyCode}
          onPress={onOpenCurrency}
        />
        {/* Accounts are optional: until one is added, they wait at the bottom of Preferences. */}
        {accountCount > 0 && (
          <>
            <Divider inset={space.xl + 32} />
            <Row icon="credit-card" label={tr('Accounts')} value={`${accountCount}`} onPress={onOpenAccounts} />
          </>
        )}

        <SectionLabel>{tr('Data')}</SectionLabel>
        <Row icon="download" label={tr('Import a sheet')} detail={tr('Budget sheet, yearly file or bank export')} onPress={chooseCsv} />
        <Divider inset={space.xl + 32} />
        <Row
          icon="archive"
          label={tr('Backups')}
          detail={(settings.lastBackupFailedAt ?? 0) > (settings.lastBackupAt ?? 0) ? tr("The last backup couldn't be saved") : lastBackup ? tr('Last backup: {when}', { when: lastBackup }) : settings.autoBackup ? tr('Automatic, daily') : tr('Back up or restore everything')}
          onPress={() => setSheet('backup')}
        />
        <Divider inset={space.xl + 32} />
        <Row icon="upload" label={tr('Export')} detail={tr('Spreadsheet or yearly file')} onPress={() => setSheet('export')} />
        {cloudSupported && (
          <>
            <Divider inset={space.xl + 32} />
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
          </>
        )}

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
        <SwitchRow
          icon="layers"
          label={tr('Needs, wants and savings')}
          detail={tr('Group categories this way in the editor and charts')}
          value={!!settings.showBuckets}
          onChange={(on) => updateSettings({ showBuckets: on })}
        />
        <Divider inset={space.xl + 32} />
        {!isNative && (
          <Text style={[t.caption, styles.footnote, { color: p.textTertiary, paddingTop: 0, paddingBottom: space.sm }]}>
            {tr('Reminders, app lock and automatic backups work in the iPhone and Android app.')}
          </Text>
        )}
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

        {accountCount === 0 && (
          <>
            <Divider inset={space.xl + 32} />
            <Row icon="credit-card" label={tr('Accounts')} detail={tr('Optional: which account each payment came from')} onPress={onOpenAccounts} />
          </>
        )}

        <SectionLabel>{tr('Appearance')}</SectionLabel>
        <LookPicker />
        <Text style={[t.caption, { color: p.textTertiary, paddingHorizontal: space.xl }]}>
          {tr("Looks with a light version follow your phone's light or dark setting.")}
        </Text>
      </ScrollView>

      <Sheet visible={sheet === 'backup'} onClose={() => setSheet(null)}>
        <View style={styles.sheet}>
          <Text style={[t.title, { color: p.text, marginBottom: space.sm }]}>{tr('Backups')}</Text>
          <SwitchRow
            icon="archive"
            label={tr('Automatic backups')}
            detail={
              settings.autoBackup
                ? tr('Daily, last 7 kept in Files › Budget Buddy › Backups') +
                  (settings.lastAutoBackup
                    ? '. ' + tr('Last: {date}', { date: fromDateKey(settings.lastAutoBackup).toLocaleDateString(appLocale(), { month: 'short', day: 'numeric' }) })
                    : '')
                : tr('Off')
            }
            value={settings.autoBackup}
            disabled={!isNative}
            onChange={(on) => updateSettings({ autoBackup: on })}
          />
          <Row icon="upload-cloud" label={tr('Back up everything')} detail={tr('All budgets, goals and accounts in one file')} onPress={() => { setSheet(null); backUp(); }} />
          {recent.length > 0 && (
            <>
              <Text style={[t.caption, { color: p.textSecondary, marginTop: space.md, marginBottom: space.xs }]}>{tr('On this phone · tap one to restore it')}</Text>
              {recent.map((entry) => (
                <Row
                  key={entry.name}
                  icon={entry.kind === 'daily' ? 'clock' : 'shield'}
                  label={when(entry.at, entry.kind !== 'daily')}
                  detail={entry.kind === 'import' ? tr('Before an import') : entry.kind === 'restore' ? tr('Before a restore') : entry.kind === 'delete' ? tr('Before deleting a budget') : entry.kind === 'sync' ? tr('Before an iCloud update') : tr('Daily backup')}
                  onPress={() => { setSheet(null); openBackup(entry); }}
                />
              ))}
            </>
          )}
          <Row icon="download-cloud" label={tr('Restore from a backup')} detail={recent.length ? tr('Choose a file from elsewhere') : undefined} onPress={() => { setSheet(null); chooseBackup(); }} />
        </View>
      </Sheet>
      <Sheet visible={sheet === 'export'} onClose={() => setSheet(null)}>
        <View style={styles.sheet}>
          <Text style={[t.title, { color: p.text, marginBottom: space.sm }]}>{tr('Export')}</Text>
          <Row icon="file-text" label={tr('Spreadsheet')} detail={tr('CSV for Excel, Numbers or Sheets')} onPress={() => { setSheet(null); exportCsv(); }} />
          <Row icon="layers" label={tr('Yearly file')} detail={tr('This budget with plans, income and sources, to import again')} onPress={() => { setSheet(null); exportYear(); }} />
        </View>
      </Sheet>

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
              {isNative ? tr('Everything currently in the app will be replaced. A copy of it is kept in Backups first, so you can go back.') : tr('Everything currently in the app will be replaced. Back up first if you might need it.')}
            </Text>
            <View style={{ gap: space.sm, marginTop: space.xl }}>
              <Button
                label={tr('Replace with backup')}
                onPress={() => {
                  backupBefore('restore');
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
