/** Names of the backups kept on the phone, and the dates read back from them. Pure, so it can be tested. */

export type BackupKind = 'daily' | 'import' | 'restore' | 'delete' | 'sync';
export type SafetyReason = Exclude<BackupKind, 'daily'>;
export type BackupEntry = { name: string; kind: BackupKind; at: Date };

export const DAILY = /^budget-buddy-(\d{4})-(\d{2})-(\d{2})\.json$/;
// Older safety backups were named to the minute; newer ones to the second, with a counter if one already has that name.
export const SAFETY = /^budget-buddy-before-(import|restore|delete|sync)-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})?(?:-(\d+))?\.json$/;

/** A safety backup's file name: to the second, with a counter when that name is taken, so none replaces another. */
export function safetyBackupName(reason: SafetyReason, now: Date, taken: (name: string) => boolean) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  let name = `budget-buddy-before-${reason}-${stamp}.json`;
  for (let n = 2; taken(name); n += 1) name = `budget-buddy-before-${reason}-${stamp}-${n}.json`;
  return name;
}

export function backupDate(name: string) {
  const d = DAILY.exec(name);
  if (d) return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]));
  const s = SAFETY.exec(name);
  if (s) return new Date(Number(s[2]), Number(s[3]) - 1, Number(s[4]), Number(s[5]), Number(s[6]), Number(s[7] ?? 0), Number(s[8] ?? 0));
  return new Date(0);
}

