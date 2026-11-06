/** What to do with the copy of the data found in iCloud. Pure, so it can be unit-tested. */
export type SyncDecision = 'ignore' | 'apply' | 'ask';

export function decideSync({
  localDeviceId,
  remoteDeviceId,
  remoteExportedAt,
  lastSeenRemote,
  localUpdatedAt,
  lastSyncAt,
}: {
  localDeviceId: string;
  remoteDeviceId?: string;
  remoteExportedAt: string;
  lastSeenRemote?: string;
  localUpdatedAt: number;
  lastSyncAt?: number;
}): SyncDecision {
  // Our own upload, or something from another device we've already applied or declined.
  if (remoteDeviceId === localDeviceId) return 'ignore';
  if (lastSeenRemote && remoteExportedAt <= lastSeenRemote) return 'ignore';
  // Nothing changed here since the last sync: take the other device's newer data.
  if (lastSyncAt !== undefined && localUpdatedAt <= lastSyncAt) return 'apply';
  // Both sides changed (or this device has never synced): the user decides.
  return 'ask';
}
