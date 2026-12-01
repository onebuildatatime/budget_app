import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as LocalAuthentication from 'expo-local-authentication';
import { t } from '../i18n';

const REMINDER_ID = 'daily-reminder';
export const isNative = Platform.OS === 'ios' || Platform.OS === 'android';

if (isNative) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

const WEEKLY_ID = 'weekly-summary';

/** Schedules (or refreshes) the Sunday 18:00 summary with `body`. Returns false if notifications aren't allowed. */
export async function scheduleWeeklySummary(body: string, ask = false): Promise<boolean> {
  if (!isNative) return false;
  const current = await Notifications.getPermissionsAsync();
  const permission = current.granted || !ask ? current : await Notifications.requestPermissionsAsync();
  if (!permission.granted) return false;
  await Notifications.cancelScheduledNotificationAsync(WEEKLY_ID).catch(() => undefined);
  await Notifications.scheduleNotificationAsync({
    identifier: WEEKLY_ID,
    content: { title: t('Your week in Budget Buddy'), body },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: 1, hour: 18, minute: 0 },
  });
  return true;
}

export async function cancelWeeklySummary() {
  if (!isNative) return;
  await Notifications.cancelScheduledNotificationAsync(WEEKLY_ID).catch(() => undefined);
}

/** Removes the daily reminder an earlier version may have scheduled. */
export async function cancelDailyReminder() {
  if (!isNative) return;
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => undefined);
}

/** Whether this device can lock the app with Face ID, Touch ID or a passcode. */
export async function canUseLock(): Promise<boolean> {
  if (!isNative) return false;
  const [hardware, enrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hardware && enrolled;
}

export async function biometricLabel(): Promise<string> {
  if (!isNative) return 'Face ID';
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
    return Platform.OS === 'ios' ? 'Face ID' : t('Face unlock');
  }
  if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
    return Platform.OS === 'ios' ? 'Touch ID' : t('Fingerprint');
  }
  return t('Passcode');
}

export async function unlock(): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: t('Unlock Budget Buddy'),
    fallbackLabel: t('Use passcode'),
  });
  return result.success;
}
