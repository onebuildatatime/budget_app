import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { t } from '../i18n';
import { DAILY, SAFETY, backupDate, safetyBackupName, type BackupEntry, type BackupKind, type SafetyReason } from './backupNames';

export type { BackupEntry, BackupKind, SafetyReason };

/** Saves text to a file and opens the share sheet (native) or downloads it (web). */
export async function shareTextFile(name: string, text: string, mimeType: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error(t("Sharing isn't available on this device."));
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}

/** Lets the user pick a file and returns its text, or null if they cancelled. */
export async function pickTextFile(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (Platform.OS === 'web') return asset.file ? asset.file.text() : (await fetch(asset.uri)).text();
  return new File(asset.uri).text();
}

const KEEP_AUTO_BACKUPS = 7;
const KEEP_SAFETY_BACKUPS = 10;

function backupsDir() {
  const dir = new Directory(Paths.document, 'Backups');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

function writeFile(dir: Directory, name: string, text: string) {
  const file = new File(dir, name);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
}

/**
 * Saves what the app holds right before an import or a restore changes it, next to the daily backups, and keeps
 * the newest few. Unlike the daily backup it never replaces an earlier one from the same day. Native only.
 */
export function writeSafetyBackup(text: string, reason: SafetyReason, now = new Date()) {
  if (Platform.OS === 'web') return;
  const dir = backupsDir();
  const name = safetyBackupName(reason, now, (candidate) => new File(dir, candidate).exists);
  writeFile(dir, name, text);
  // Read back, so a backup that didn't land is reported rather than trusted.
  const saved = new File(dir, name);
  if (!saved.exists || !saved.size) throw new Error('Backup not saved');
  const safety = dir
    .list()
    .filter((entry): entry is File => entry instanceof File && SAFETY.test(entry.name))
    .sort((a, b) => backupDate(b.name).getTime() - backupDate(a.name).getTime());
  for (const old of safety.slice(KEEP_SAFETY_BACKUPS)) old.delete();
}

/**
 * A year's copy, kept for good in Documents/Backups (never pruned like the daily ones): the whole budget as it
 * stood when the year closed. Returns its name. Native only.
 */
export function writeYearBackup(text: string, year: number): string | null {
  if (Platform.OS === 'web') return null;
  const name = `budget-buddy-year-${year}.json`;
  writeFile(backupsDir(), name, text);
  const saved = new File(backupsDir(), name);
  if (!saved.exists || !saved.size) throw new Error('Backup not saved');
  return name;
}

/** The backups kept on this phone, newest first. */
export function listBackups(): BackupEntry[] {
  if (Platform.OS === 'web') return [];
  const dir = new Directory(Paths.document, 'Backups');
  if (!dir.exists) return [];
  return dir
    .list()
    .filter((entry): entry is File => entry instanceof File && (DAILY.test(entry.name) || SAFETY.test(entry.name)))
    .map((file) => ({ name: file.name, kind: (SAFETY.exec(file.name)?.[1] as BackupKind | undefined) ?? 'daily', at: backupDate(file.name) }))
    .sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Reads one of the phone's backups by name. */
export function readBackupFile(name: string) {
  return new File(new Directory(Paths.document, 'Backups'), name).text();
}

/**
 * Writes today's automatic backup into Documents/Backups (visible in the Files app and included in the
 * phone's iCloud backup) and keeps only the newest few. Native only.
 */
export function writeAutoBackup(text: string, dateKey: string) {
  if (Platform.OS === 'web') return;
  const dir = backupsDir();
  writeFile(dir, `budget-buddy-${dateKey}.json`, text);
  const backups = dir
    .list()
    .filter((entry): entry is File => entry instanceof File && /^budget-buddy-\d{4}-\d{2}-\d{2}\.json$/.test(entry.name))
    .sort((a, b) => b.name.localeCompare(a.name));
  for (const old of backups.slice(KEEP_AUTO_BACKUPS)) old.delete();
}
