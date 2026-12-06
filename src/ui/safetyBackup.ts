import { useBudgetStore } from '../store/useBudgetStore';
import { buildBackup } from '../logic/backup';
import { writeSafetyBackup } from '../logic/files';
import { isNative } from '../logic/device';

/**
 * Keeps a copy of everything as it is now, just before an import, a restore or deleting a budget changes it, so it can be
 * undone from Menu › Backups. Runs whether or not daily backups are on. Never throws.
 */
export function backupBefore(reason: 'import' | 'restore' | 'delete') {
  if (!isNative) return;
  try {
    const state = useBudgetStore.getState();
    if (!state.onboarded) return;
    writeSafetyBackup(JSON.stringify(buildBackup(state)), reason);
    state.updateSettings({ lastBackupAt: Date.now() });
  } catch {
    // A failed safety copy must not block the import; the daily backup still runs.
  }
}
