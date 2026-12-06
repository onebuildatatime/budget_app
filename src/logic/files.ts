import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { t } from '../i18n';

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
const KEEP_SAFETY_BACKUPS = 5;

export type BackupKind = 'daily' | 'import' | 'restore' | 'delete';
export type BackupEntry = { name: string; kind: BackupKind; at: Date };

const DAILY = /^budget-buddy-(\d{4})-(\d{2})-(\d{2})\.json$/;
const SAFETY = /^budget-buddy-before-(import|restore|delete)-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.json$/;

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
export function writeSafetyBackup(text: string, reason: 'import' | 'restore' | 'delete', now = new Date()) {
  if (Platform.OS === 'web') return;
  const dir = backupsDir();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  writeFile(dir, `budget-buddy-before-${reason}-${stamp}.json`, text);
  const safety = dir
    .list()
    .filter((entry): entry is File => entry instanceof File && SAFETY.test(entry.name))
    .sort((a, b) => backupDate(b.name).getTime() - backupDate(a.name).getTime());
  for (const old of safety.slice(KEEP_SAFETY_BACKUPS)) old.delete();
}

function backupDate(name: string) {
  const d = DAILY.exec(name);
  if (d) return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]));
  const s = SAFETY.exec(name);
  if (s) return new Date(Number(s[2]), Number(s[3]) - 1, Number(s[4]), Number(s[5]), Number(s[6]));
  return new Date(0);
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
