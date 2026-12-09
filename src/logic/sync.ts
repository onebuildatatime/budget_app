import { create } from 'zustand';
import { useBudgetStore } from '../store/useBudgetStore';
import { buildBackup, parseBackup, type BackupData } from './backup';
import { cloudAvailable, cloudSupported, readCloudFile, writeCloudFile } from './cloud';
import { decideSync, writeSnapshot } from './syncRules';
import { useToast } from '../ui/Toast';
import { backupBefore } from '../ui/safetyBackup';
import { t } from '../i18n';

/** One file in the app's iCloud Drive folder holds the latest data from whichever device saved last. */
export const SYNC_FILE = 'budget-buddy-sync.json';

export type Incoming = { data: BackupData; exportedAt: string };

/** Set when iCloud has newer data from another device and this phone has unsynced changes too. */
export const useSyncPrompt = create<{ incoming: Incoming | null }>(() => ({ incoming: null }));

let busy = false;

const icloudSettings = () => useBudgetStore.getState().settings.icloud;
const patchIcloud = (patch: Partial<ReturnType<typeof icloudSettings>>) =>
  useBudgetStore.getState().updateSettings({ icloud: { ...icloudSettings(), ...patch } });

const syncOn = () => {
  const state = useBudgetStore.getState();
  return cloudSupported && state.onboarded && state.settings.icloud.enabled;
};

/** Uploads this device's data if it changed since the last sync (or always, with force). */
export async function pushToCloud(force = false) {
  if (!syncOn()) return;
  if (!force && useSyncPrompt.getState().incoming) return;
  const state = useBudgetStore.getState();
  if (!force && state.settings.icloud.lastSyncAt !== undefined && state.updatedAt <= state.settings.icloud.lastSyncAt) return;
  const file = { ...buildBackup(state), deviceId: state.deviceId };
  await writeSnapshot(state.updatedAt, () => writeCloudFile(SYNC_FILE, JSON.stringify(file)),
    (updatedAt) => patchIcloud({ lastSyncAt: updatedAt }));
}

/** Reads iCloud and applies or offers newer data from another device. */
export async function pullFromCloud(): Promise<'none' | 'applied' | 'ask'> {
  if (!syncOn()) return 'none';
  const text = await readCloudFile(SYNC_FILE);
  if (!text) return 'none';
  let meta: { deviceId?: string; exportedAt?: string };
  try {
    meta = JSON.parse(text);
  } catch {
    throw new Error(t('The iCloud backup could not be read. Your local data was not changed.'));
  }
  if (!meta || typeof meta !== 'object' || typeof meta.exportedAt !== 'string' || !Number.isFinite(Date.parse(meta.exportedAt))) {
    throw new Error(t('The iCloud backup could not be read. Your local data was not changed.'));
  }
  // Never overwrite a malformed remote file just because its metadata resembles our own.
  const data = parseBackup(text);
  const state = useBudgetStore.getState();
  const decision = decideSync({
    localDeviceId: state.deviceId,
    remoteDeviceId: meta.deviceId,
    remoteExportedAt: meta.exportedAt,
    lastSeenRemote: state.settings.icloud.lastSeenRemote,
    localUpdatedAt: state.updatedAt,
    lastSyncAt: state.settings.icloud.lastSyncAt,
  });
  if (decision === 'ignore') return 'none';
  const incoming = { data, exportedAt: meta.exportedAt };
  if (decision === 'apply') {
    applyIncoming(incoming);
    useToast.getState().show(t('Updated with changes from your other device.'), 'success');
    return 'applied';
  }
  useSyncPrompt.setState({ incoming });
  return 'ask';
}

function applyIncoming({ data, exportedAt }: Incoming) {
  // The other device's copy replaces everything here: keep this phone's version first.
  backupBefore('sync');
  useBudgetStore.getState().restoreBackup(data);
  // Stamped after the restore, so the restored data doesn't count as a new local change.
  patchIcloud({ lastSeenRemote: exportedAt, lastSyncAt: Date.now() });
}

/** The user chose the other device's data. */
export function acceptIncoming() {
  const { incoming } = useSyncPrompt.getState();
  if (incoming) applyIncoming(incoming);
  useSyncPrompt.setState({ incoming: null });
}

/** The user kept this phone's data: it replaces the copy in iCloud. */
export async function keepLocal() {
  const { incoming } = useSyncPrompt.getState();
  if (!incoming) return;
  if (busy || !syncOn()) throw new Error(t('Something went wrong.'));
  busy = true;
  try {
    await pushToCloud(true);
    patchIcloud({ lastSeenRemote: incoming.exportedAt });
    useSyncPrompt.setState({ incoming: null });
  } finally {
    busy = false;
  }
}

/** Pull, then push. Safe to call often; overlapping calls are skipped. Never throws. */
export async function syncNow({ quiet = true }: { quiet?: boolean } = {}) {
  if (busy || !syncOn() || useSyncPrompt.getState().incoming) return;
  busy = true;
  try {
    const result = await pullFromCloud();
    if (result !== 'ask') await pushToCloud();
  } catch (e) {
    if (!quiet) throw e;
  } finally {
    busy = false;
  }
}

/** Turns sync on: checks iCloud, then syncs. Throws a user-facing error if iCloud isn't usable. */
export async function enableSync() {
  if (!(await cloudAvailable())) {
    throw new Error(t("iCloud Drive isn't available. Sign in to iCloud and turn on iCloud Drive in Settings."));
  }
  patchIcloud({ enabled: true });
  try {
    await syncNow({ quiet: false });
  } catch (error) {
    patchIcloud({ enabled: false });
    throw error;
  }
}

export function disableSync() {
  patchIcloud({ enabled: false });
}

/** For a new install: the data saved in iCloud by another device, or null if there's none. */
export async function findCloudData(): Promise<Incoming | null> {
  if (!(await cloudAvailable())) {
    throw new Error(t("iCloud Drive isn't available. Sign in to iCloud and turn on iCloud Drive in Settings."));
  }
  const text = await readCloudFile(SYNC_FILE, 10);
  if (!text) return null;
  const meta = JSON.parse(text) as { exportedAt?: string };
  return { data: parseBackup(text), exportedAt: meta.exportedAt ?? new Date().toISOString() };
}

/** Restores from iCloud on a new install and keeps this device in sync from then on. */
export function startFromCloud(incoming: Incoming) {
  useBudgetStore.getState().restoreBackup(incoming.data);
  patchIcloud({ enabled: true, lastSeenRemote: incoming.exportedAt, lastSyncAt: Date.now() });
}
