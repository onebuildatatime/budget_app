import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { t } from '../i18n';

type ICloudBackupModule = {
  isAvailable(): Promise<boolean>;
  writeFile(name: string, contents: string): Promise<void>;
  readFile(name: string, waitSeconds: number): Promise<string | null>;
};

// Only in iOS builds that include the local module (modules/icloud-backup); null on web and Android.
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<ICloudBackupModule>('ICloudBackup') : null;

/** Whether this build can use iCloud at all. Whether the user is signed in is `cloudAvailable()`. */
export const cloudSupported = native !== null;

const unavailable = () => new Error(t("iCloud Drive isn't available. Sign in to iCloud and turn on iCloud Drive in Settings."));

export async function cloudAvailable(): Promise<boolean> {
  if (!native) return false;
  try {
    return await native.isAvailable();
  } catch {
    return false;
  }
}

export async function writeCloudFile(name: string, contents: string) {
  if (!native) throw unavailable();
  try {
    await native.writeFile(name, contents);
  } catch {
    throw unavailable();
  }
}

/** The file's text, or null if there's no such file in iCloud yet. */
export async function readCloudFile(name: string, waitSeconds = 4): Promise<string | null> {
  if (!native) throw unavailable();
  try {
    return await native.readFile(name, waitSeconds);
  } catch {
    throw unavailable();
  }
}
