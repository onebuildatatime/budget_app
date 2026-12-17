import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import { useBudgetStore } from '../store/useBudgetStore';
import { materializeBooks } from '../logic/books';
import { WIDGET_FILE, WIDGET_GROUP, widgetSnapshot } from '../logic/widgetData';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';

/** Writes what the Home Screen widget shows into the folder it shares with the app. Quietly does nothing elsewhere. */
export function writeWidget() {
  if (Platform.OS !== 'ios') return;
  try {
    const dir = Paths.appleSharedContainers?.[WIDGET_GROUP];
    if (!dir) return;
    const s = useBudgetStore.getState();
    const books = materializeBooks({ budgets: s.budgets, activeBudgetId: s.activeBudgetId, months: s.months, preferences: s.preferences, activeMonthId: s.activeMonthId });
    const snap = widgetSnapshot(
      books,
      {
        left: (amount) => tr('{amount} left', { amount }),
        over: (amount) => tr('{amount} over', { amount }),
        of: (amount) => tr('of {amount}', { amount }),
        days: (n) => trn(n, '{n} day left', '{n} days left'),
        lastDay: tr('Last day of the month'),
      },
      appLocale(),
    );
    const file = new File(dir, WIDGET_FILE);
    if (!snap) {
      if (file.exists) file.delete();
      return;
    }
    if (!file.exists) file.create();
    file.write(JSON.stringify(snap));
  } catch {
    // The widget keeps what it showed last; the app is unaffected.
  }
}

/** Keeps the widget's numbers current: on launch and shortly after the months change. */
export function startWidgetSync() {
  writeWidget();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = useBudgetStore.subscribe((s, prev) => {
    if (s.months === prev.months && s.budgets === prev.budgets && s.preferences === prev.preferences) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(writeWidget, 1000);
  });
  return () => {
    if (timer) clearTimeout(timer);
    unsubscribe();
  };
}
