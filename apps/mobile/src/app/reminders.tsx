import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { notify } from '@/lib/dialogs';
import {
  getReminderSettings,
  planClockInReminders,
  remindersSupported,
  saveReminderSettings,
  setSiteAlert,
  siteAlertSupported,
  type ReminderSettings,
} from '@/lib/reminders';
import { colors, spacing } from '@/lib/theme';

/**
 * Reminder settings, kept on this phone only.
 * The job site alert is opt-in and only works while you're clocked in.
 */

const TIMES = ['05:30', '06:00', '06:30', '07:00', '07:30', '08:00'];
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const label = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h! + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h! < 12 ? 'AM' : 'PM'}`;
};

export default function RemindersScreen() {
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getReminderSettings().then(setSettings);
  }, []);

  if (!settings) return <SafeAreaView style={styles.safe} />;

  async function update(next: ReminderSettings) {
    setSettings(next);
    await saveReminderSettings(next);
    // Being on this screen means they want reminders: ask for permission now.
    await planClockInReminders(false, next.clockIn);
  }

  async function toggleSite(on: boolean) {
    setBusy(true);
    const result = await setSiteAlert(on);
    setBusy(false);
    if (!result.ok && result.message) notify('Job site alert', result.message);
    setSettings(await getReminderSettings());
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.lg }}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={12}>
            <Text style={styles.link}>‹ Back</Text>
          </Pressable>
        </View>
        <Text style={styles.title}>Reminders</Text>
        {!remindersSupported && (
          <Text style={styles.note}>Reminders work in the phone app, not in a web browser.</Text>
        )}

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowTitle}>Remind me to clock in</Text>
            <Switch value={settings.clockIn} onValueChange={(v) => update({ ...settings, clockIn: v })} />
          </View>
          <Text style={styles.muted}>A notification on work days if you haven&apos;t clocked in yet. No GPS.</Text>
          {settings.clockIn && (
            <>
              <Text style={styles.label}>At</Text>
              <View style={styles.chips}>
                {TIMES.map((t) => (
                  <Pressable
                    key={t}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: settings.clockInTime === t }}
                    onPress={() => update({ ...settings, clockInTime: t })}
                    style={[styles.chip, settings.clockInTime === t && styles.chipOn]}>
                    <Text style={[styles.chipText, settings.clockInTime === t && styles.chipTextOn]}>{label(t)}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.label}>On</Text>
              <View style={styles.chips}>
                {DAYS.map((d, i) => {
                  const on = settings.days.includes(i);
                  return (
                    <Pressable
                      key={i}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      onPress={() =>
                        update({ ...settings, days: on ? settings.days.filter((x) => x !== i) : [...settings.days, i].sort() })
                      }
                      style={[styles.dayChip, on && styles.chipOn]}>
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>{d}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowTitle}>Still on the clock after 12 hours</Text>
            <Switch value={settings.longShift} onValueChange={(v) => update({ ...settings, longShift: v })} />
          </View>
          <Text style={styles.muted}>In case you forgot to clock out. No GPS.</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowTitle}>Job site alert</Text>
            <Switch value={settings.siteAlert} disabled={busy} onValueChange={toggleSite} />
          </View>
          <Text style={styles.muted}>
            Tells you if you leave the job site while you&apos;re still clocked in. It turns on when you clock in and OFF when you
            clock out, so GradeLine never watches your location off the clock, and nothing from it is sent to the office.
          </Text>
          <Text style={styles.muted}>Needs location set to &quot;Allow all the time&quot; for GradeLine.</Text>
          {!siteAlertSupported && remindersSupported && (
            <Text style={styles.note}>Needs the installed GradeLine app; it can&apos;t run in Expo Go.</Text>
          )}
        </View>

        <Pressable style={styles.card} onPress={() => router.push('/location-policy')} accessibilityRole="button">
          <Text style={styles.rowTitle}>What GradeLine records about your location ›</Text>
          <Text style={styles.muted}>The location policy you agreed to.</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topBar: { padding: spacing.md },
  link: { fontSize: 18, color: colors.text, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '800', color: colors.text, paddingHorizontal: spacing.md },
  note: { fontSize: 15, color: '#92400E', fontWeight: '700', paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  card: { backgroundColor: colors.card, margin: spacing.md, marginBottom: 0, padding: spacing.md, borderRadius: 12, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, gap: spacing.md },
  rowTitle: { fontSize: 19, fontWeight: '800', color: colors.text, flex: 1 },
  muted: { fontSize: 15, color: colors.muted },
  label: { fontSize: 15, fontWeight: '700', color: colors.text, marginTop: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { minHeight: 48, paddingHorizontal: spacing.md, borderRadius: 10, borderWidth: 2, borderColor: colors.border, justifyContent: 'center' },
  dayChip: { width: 48, height: 48, borderRadius: 10, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 17, fontWeight: '700', color: colors.text },
  chipTextOn: { color: '#FFFFFF' },
});
