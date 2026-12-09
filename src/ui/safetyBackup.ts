import { useBudgetStore } from '../store/useBudgetStore';
import { buildBackup } from '../logic/backup';
import { writeSafetyBackup, type SafetyReason } from '../logic/files';
import { isNative } from '../logic/device';
import { t } from '../i18n';
import { useToast } from './Toast';

/**
 * Keeps a copy of everything as it is now, just before an import, a restore, an iCloud update or deleting a budget
 * changes it, so it can be undone from Menu › Backups. Runs whether or not daily backups are on. Never throws: a
 * copy that couldn't be saved is said out loud and remembered, so Menu shows it.
 */
export function backupBefore(reason: SafetyReason) {
  if (!isNative) return;
  const state = useBudgetStore.getState();
  if (!state.onboarded) return;
  try {
    writeSafetyBackup(JSON.stringify(buildBackup(state)), reason);
    state.updateSettings({ lastBackupAt: Date.now() });
  } catch {
    backupFailed();
  }
}

/** Remembers that a backup couldn't be saved and says so. */
export function backupFailed() {
  useBudgetStore.getState().updateSettings({ lastBackupFailedAt: Date.now() });
  useToast.getState().show(t("A backup couldn't be saved. Check your phone's free space."), 'warning');
}
