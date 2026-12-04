import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Location from 'expo-location';
import { LocationGeofencingEventType } from 'expo-location';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

/**
 * Reminders on the phone. Nothing here is sent to the office or saved
 * anywhere: they only pop up notifications on this phone.
 *
 *  - "Did you clock in?": on work days at a time you choose. No GPS. It is
 *    skipped for any day you have already clocked in.
 *  - "Still on the clock?": 12 hours after clocking in. No GPS.
 *  - Job site alert (opt-in): "You left the job site" if the phone leaves the
 *    job's area WHILE YOU ARE CLOCKED IN. It is switched on at clock-in and
 *    off at clock-out, so location is never watched off the clock. The phone's
 *    own geofencing does the watching; GradeLine stores nothing from it.
 *    Needs "Allow all the time" location permission and the installed app
 *    (it can't run in Expo Go).
 */

export interface ReminderSettings {
  clockIn: boolean;
  /** "HH:MM", 24-hour. */
  clockInTime: string;
  /** 0 = Sunday … 6 = Saturday */
  days: number[];
  longShift: boolean;
  siteAlert: boolean;
}

export const DEFAULT_SETTINGS: ReminderSettings = {
  clockIn: true,
  clockInTime: '07:00',
  days: [1, 2, 3, 4, 5],
  longShift: true,
  siteAlert: false,
};

const SETTINGS_KEY = 'gradeline.reminders';
const GEOFENCE_TASK = 'gradeline-job-site-geofence';
const CHANNEL = 'reminders';
const LONG_SHIFT_ID = 'long-shift';
const CLOCK_IN_PREFIX = 'clock-in-';
const LONG_SHIFT_HOURS = 12;

const isWeb = Platform.OS === 'web';

/** Expo Go can't run background tasks, so the job site alert needs the installed app. */
export const siteAlertSupported = !isWeb && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;
export const remindersSupported = !isWeb;

// Background task: runs when the phone crosses the job site's edge. It must be
// defined when the app loads (not inside a screen).
if (siteAlertSupported) {
  TaskManager.defineTask<{ eventType: LocationGeofencingEventType }>(GEOFENCE_TASK, async ({ data, error }) => {
    if (error || data?.eventType !== LocationGeofencingEventType.Exit) return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'You left the job site',
        body: "You're still clocked in. If you're done for the day, open GradeLine and clock out.",
      },
      trigger: null,
    });
  });
}

export async function getReminderSettings(): Promise<ReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<ReminderSettings>) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveReminderSettings(settings: ReminderSettings) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

let prepared = false;

/** Asks for permission to show notifications (once) and sets them up. Returns false if not allowed. */
export async function prepareNotifications(ask: boolean): Promise<boolean> {
  if (isWeb) return false;
  try {
    if (!prepared) {
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CHANNEL, {
          name: 'Clock reminders',
          importance: AndroidImportance.HIGH,
        });
      }
      prepared = true;
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!ask || !current.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Plans the "Did you clock in?" reminders for the next 7 days. Called when the
 * app opens and after every punch, so a day you've clocked in is skipped.
 * (If the app isn't opened for a week, the reminders run out.)
 */
export async function planClockInReminders(clockedInToday: boolean, ask = false) {
  if (isWeb) return;
  const settings = await getReminderSettings();
  if (!(await prepareNotifications(ask && settings.clockIn))) return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n) => n.identifier.startsWith(CLOCK_IN_PREFIX))
        .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
    );
    if (!settings.clockIn) return;
    const [hour, minute] = settings.clockInTime.split(':').map(Number);
    const now = new Date();
    for (let i = 0; i < 7; i++) {
      const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour, minute);
      if (!settings.days.includes(when.getDay()) || when <= now) continue;
      if (i === 0 && clockedInToday) continue;
      await Notifications.scheduleNotificationAsync({
        identifier: `${CLOCK_IN_PREFIX}${localDay(when)}`,
        content: { title: 'Did you clock in?', body: 'Tap to open GradeLine and clock in for today.' },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
      });
    }
  } catch {
    // Reminders are a convenience; never let them break clocking in.
  }
}

interface SiteJob {
  id: string;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius_m?: number | null;
}

async function startSiteAlert(job: SiteJob) {
  if (!siteAlertSupported || job.latitude == null || job.longitude == null) return;
  const background = await Location.getBackgroundPermissionsAsync();
  if (!background.granted) return;
  await Location.startGeofencingAsync(GEOFENCE_TASK, [
    {
      identifier: job.id,
      latitude: Number(job.latitude),
      longitude: Number(job.longitude),
      // A little extra room so a fuzzy GPS fix at the edge doesn't nag.
      radius: Math.max(150, Number(job.geofence_radius_m ?? 150) + 100),
      notifyOnEnter: false,
      notifyOnExit: true,
    },
  ]);
}

export async function stopSiteAlert() {
  if (!siteAlertSupported) return;
  try {
    if (await Location.hasStartedGeofencingAsync(GEOFENCE_TASK)) await Location.stopGeofencingAsync(GEOFENCE_TASK);
  } catch {
    // Not running.
  }
}

/** After clocking in: skip today's reminder, set "still on the clock?", turn on the site alert. */
export async function remindersAfterClockIn(clockIn: string, job: SiteJob | null) {
  if (isWeb) return;
  const settings = await getReminderSettings();
  try {
    await planClockInReminders(true);
    if (settings.longShift && (await prepareNotifications(false))) {
      const when = new Date(new Date(clockIn).getTime() + LONG_SHIFT_HOURS * 3_600_000);
      if (when > new Date()) {
        await Notifications.scheduleNotificationAsync({
          identifier: LONG_SHIFT_ID,
          content: {
            title: 'Still on the clock?',
            body: `You've been clocked in for ${LONG_SHIFT_HOURS} hours. If you're done, clock out in GradeLine.`,
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL },
        });
      }
    }
    await stopSiteAlert();
    if (settings.siteAlert && job) await startSiteAlert(job);
  } catch {
    // Never block a punch.
  }
}

/** After clocking out: cancel "still on the clock?" and turn the site alert OFF. */
export async function remindersAfterClockOut() {
  if (isWeb) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(LONG_SHIFT_ID);
  } catch {
    // Nothing scheduled.
  }
  await stopSiteAlert();
}

/**
 * Brings reminders in line with the real state when the app opens: the
 * foreman or office may have clocked you in or out from another device. The
 * site alert is only ever left running while you're on the clock.
 */
export async function syncReminders(openEntry: { clock_in: string } | null, job: SiteJob | null) {
  if (isWeb) return;
  if (openEntry) {
    await remindersAfterClockIn(openEntry.clock_in, job);
  } else {
    await remindersAfterClockOut();
    await planClockInReminders(false, true);
  }
}

/**
 * Turns the job site alert on or off. Turning it on asks for "Allow all the
 * time" location, which the phone may send you to Settings to grant.
 */
export async function setSiteAlert(on: boolean): Promise<{ ok: boolean; message?: string }> {
  const settings = await getReminderSettings();
  if (!on) {
    await saveReminderSettings({ ...settings, siteAlert: false });
    await stopSiteAlert();
    return { ok: true };
  }
  if (!siteAlertSupported) {
    return { ok: false, message: 'The job site alert needs the installed GradeLine app. It does not work in Expo Go or a web browser.' };
  }
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) return { ok: false, message: 'Location is off for GradeLine. Turn it on in your phone settings.' };
  const background = await Location.requestBackgroundPermissionsAsync();
  if (!background.granted) {
    return {
      ok: false,
      message: 'The alert needs location set to "Allow all the time". GradeLine still only watches the job site while you are clocked in.',
    };
  }
  if (!(await prepareNotifications(true))) return { ok: false, message: 'Notifications are off for GradeLine. Turn them on in your phone settings.' };
  await saveReminderSettings({ ...settings, siteAlert: true });
  return { ok: true };
}
