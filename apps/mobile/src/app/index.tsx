import { formatHoursMinutes } from '@gradeline/core';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton, CompanyBadge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchClockData, type ClockData, type Job } from '@/lib/clock';
import { canRunCrew } from '@/lib/crew';
import { dismissProblems } from '@/lib/offline';
import { syncReminders } from '@/lib/reminders';
import { supabase } from '@/lib/supabase';
import { colors, spacing } from '@/lib/theme';

/**
 * Home / clock screen.
 *
 * Clocked out: lists the jobs at the companies you work for. Tap one to clock in.
 * Clocked in: shows the job, task and machine and how long you've been on,
 * with "Switch job or task" and "Clock out".
 * No signal: works from what the phone saved, and punches wait on the phone
 * until they can be sent (see lib/offline.ts).
 */
export default function ClockScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;

  const [data, setData] = useState<ClockData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const [sending, setSending] = useState(false);

  // Reload every time this screen comes back into view (e.g. after clocking in).
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      fetchClockData(userId).then((next) => {
        setData(next);
        setSwitching(false);
        setNow(Date.now());
        if (!next.offline) {
          const job = next.jobs.find((j) => j.id === next.openEntry?.job_id) ?? null;
          void syncReminders(next.openEntry, job);
        }
      });
    }, [userId]),
  );

  // While punches are waiting for signal: try again every 30 seconds and
  // whenever the app comes back to the front.
  const waiting = (data?.pending ?? 0) > 0;
  useEffect(() => {
    if (!userId || !waiting) return;
    const retry = () => fetchClockData(userId).then(setData);
    const timer = setInterval(retry, 30_000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && retry());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [userId, waiting]);

  // Tick every 30 seconds so the "on the clock" time stays current.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setRefreshing(true);
    setData(await fetchClockData(userId));
    setRefreshing(false);
  }, [userId]);

  if (!data) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  const { name, employments, jobs, openEntry, rejected, offline, savedAt, pending, problems } = data;

  async function sendNow() {
    if (!userId) return;
    setSending(true);
    setData(await fetchClockData(userId));
    setSending(false);
  }
  const isForeman = canRunCrew(employments);
  const crewButton = isForeman ? (
    <Pressable style={styles.crewButton} accessibilityRole="button" onPress={() => router.push('/crew')}>
      <Text style={styles.crewButtonText}>Crew: clock people in or out</Text>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  ) : null;
  const companyFor = (companyId: string) =>
    employments.find((e) => e.company_id === companyId)?.companies ?? null;

  function openJob(job: Job) {
    router.push({
      pathname: '/clock-in',
      params: switching && openEntry ? { jobId: job.id, switchFrom: openEntry.id } : { jobId: job.id },
    });
  }

  const header = (
    <View>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Hi, {name.split(' ')[0] || 'there'}</Text>
          <Text style={styles.muted}>{openEntry ? 'You are on the clock' : 'You are clocked out'}</Text>
        </View>
        <View style={styles.headerLinks}>
          <Pressable onPress={() => router.push('/reminders')} hitSlop={12}>
            <Text style={styles.link}>Reminders</Text>
          </Pressable>
          <Pressable onPress={() => router.push('/change-password')} hitSlop={12}>
            <Text style={styles.link}>Password</Text>
          </Pressable>
          <Pressable onPress={() => supabase.auth.signOut()} hitSlop={12}>
            <Text style={styles.link}>Sign out</Text>
          </Pressable>
        </View>
      </View>
      {(offline || pending > 0) && (
        <View style={styles.offlineBox}>
          <Text style={styles.offlineTitle}>{offline ? 'No signal' : 'Waiting to send'}</Text>
          {pending > 0 && (
            <Text style={styles.offlineText}>
              {pending === 1 ? '1 punch is' : `${pending} punches are`} saved on this phone with the right times. They send
              automatically when you have signal.
            </Text>
          )}
          {offline && savedAt && (
            <Text style={styles.offlineText}>
              Showing jobs saved {new Date(savedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.
            </Text>
          )}
          <Pressable style={styles.sendButton} onPress={sendNow} disabled={sending} accessibilityRole="button">
            <Text style={styles.sendButtonText}>{sending ? 'Trying…' : pending > 0 ? 'Send now' : 'Try again'}</Text>
          </Pressable>
        </View>
      )}
      {problems.length > 0 && (
        <View style={styles.problemBox}>
          <Text style={styles.problemTitle}>Some punches were not saved</Text>
          {problems.map((p, i) => (
            <Text key={i} style={styles.problemText}>
              {p}
            </Text>
          ))}
          <Text style={styles.problemText}>Tell the office so they can fix your time.</Text>
          <Pressable
            style={styles.sendButton}
            onPress={async () => {
              if (!userId) return;
              await dismissProblems(userId);
              setData({ ...data, problems: [] });
            }}>
            <Text style={styles.sendButtonText}>OK, got it</Text>
          </Pressable>
        </View>
      )}
      <Pressable style={styles.scheduleLink} onPress={() => router.push('/schedule')} accessibilityRole="button">
        <Text style={styles.scheduleLinkText}>📅  Schedule: next 3 weeks</Text>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
      <Pressable
        style={styles.scheduleLink}
        onPress={() =>
          // On the clock: straight to today's log for that job. Otherwise pick the job.
          openEntry?.job_id && !offline
            ? router.push({ pathname: '/daily-log', params: { jobId: openEntry.job_id, daysBack: '0' } })
            : router.push('/daily-logs')
        }
        accessibilityRole="button">
        <Text style={styles.scheduleLinkText}>📝  Daily log</Text>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
      {rejected.length > 0 && (
        <View style={styles.warning}>
          <Text style={styles.warningTitle}>
            The office sent back {rejected.length === 1 ? '1 time entry' : `${rejected.length} time entries`}
          </Text>
          {rejected.slice(0, 3).map((entry) => (
            <Text key={entry.id} style={styles.warningText}>
              {new Date(entry.clock_in).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
              {' · '}
              {entry.jobs?.number} {entry.jobs?.name}
              {entry.review_note ? `: “${entry.review_note}”` : ''}
            </Text>
          ))}
          <Text style={styles.warningText}>Talk to the office to fix it.</Text>
        </View>
      )}
    </View>
  );

  if (openEntry && !switching) {
    const company = companyFor(openEntry.company_id);
    const minutes = Math.max(0, Math.floor((now - new Date(openEntry.clock_in).getTime()) / 60_000));
    return (
      <SafeAreaView style={styles.safe}>
        {header}
        <View style={styles.card}>
          {company && <CompanyBadge company={company} />}
          <Text style={styles.jobName}>
            {openEntry.jobs?.number} {openEntry.jobs?.name}
          </Text>
          {openEntry.cost_codes && (
            <Text style={styles.detail}>
              Task: {openEntry.cost_codes.name} ({openEntry.cost_codes.code})
            </Text>
          )}
          {openEntry.equipment && (
            <Text style={styles.detail}>
              Machine: {openEntry.equipment.unit_number} {openEntry.equipment.name}
            </Text>
          )}
          <Text style={styles.muted}>
            Since{' '}
            {new Date(openEntry.clock_in).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </Text>
          <Text style={styles.elapsed}>{formatHoursMinutes(minutes)}</Text>
        </View>
        <View style={{ gap: spacing.md }}>
          <BigButton label="Switch job or task" onPress={() => setSwitching(true)} />
          <BigButton
            label="Clock out"
            color={colors.danger}
            onPress={() =>
              router.push({
                pathname: '/clock-out',
                params: { entryId: openEntry.id, clockIn: openEntry.clock_in },
              })
            }
          />
          {crewButton}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <FlatList
        data={jobs}
        keyExtractor={(job) => job.id}
        ListHeaderComponent={
          <>
            {header}
            {!switching && crewButton}
            {switching ? (
              <View style={styles.switchBar}>
                <Text style={styles.sectionTitle}>Switch to which job?</Text>
                <Pressable onPress={() => setSwitching(false)} hitSlop={12}>
                  <Text style={styles.link}>Cancel</Text>
                </Pressable>
              </View>
            ) : (
              <Text style={styles.sectionTitle}>Tap a job to clock in</Text>
            )}
          </>
        }
        ListEmptyComponent={
          <Text style={[styles.muted, { padding: spacing.md }]}>
            {employments.length === 0
              ? 'You are not set up as an employee of any company yet. Ask the office.'
              : 'No active jobs.'}
          </Text>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        renderItem={({ item: job }) => {
          const company = companyFor(job.company_id);
          return (
            <Pressable style={styles.jobRow} onPress={() => openJob(job)}>
              {company && <CompanyBadge company={company} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.jobName}>
                  {job.number} {job.name}
                </Text>
                {job.address && <Text style={styles.muted}>{job.address}</Text>}
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: spacing.md,
  },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  muted: { fontSize: 15, color: colors.muted },
  detail: { fontSize: 16, color: colors.text },
  link: { fontSize: 16, color: colors.muted, textDecorationLine: 'underline' },
  headerLinks: { flexDirection: 'row', gap: spacing.md },
  offlineBox: {
    backgroundColor: '#FEF3C7',
    borderColor: '#B45309',
    borderWidth: 2,
    borderRadius: 10,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  offlineTitle: { fontSize: 18, fontWeight: '800', color: '#78350F' },
  offlineText: { fontSize: 15, color: '#78350F' },
  sendButton: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: 10,
    backgroundColor: '#78350F',
    justifyContent: 'center',
  },
  sendButtonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  problemBox: {
    backgroundColor: '#FEE2E2',
    borderColor: colors.danger,
    borderWidth: 2,
    borderRadius: 10,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  problemTitle: { fontSize: 18, fontWeight: '800', color: '#7F1D1D' },
  problemText: { fontSize: 15, color: '#7F1D1D' },
  scheduleLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: colors.card,
  },
  scheduleLinkText: { fontSize: 18, fontWeight: '700', color: colors.text },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  switchBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingRight: spacing.md,
  },
  warning: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
    borderWidth: 1,
    borderRadius: 10,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  warningTitle: { fontSize: 16, fontWeight: '800', color: '#78350F' },
  warningText: { fontSize: 15, color: '#78350F' },
  jobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: 10,
    minHeight: 64,
  },
  chevron: { fontSize: 28, color: colors.muted },
  crewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    minHeight: 64,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.card,
  },
  crewButtonText: { fontSize: 19, fontWeight: '800', color: colors.primary },
  jobName: { fontSize: 17, fontWeight: '600', color: colors.text },
  card: {
    backgroundColor: colors.card,
    margin: spacing.md,
    padding: spacing.lg,
    borderRadius: 12,
    gap: spacing.sm,
    alignItems: 'flex-start',
  },
  elapsed: { fontSize: 48, fontWeight: '800', color: colors.success, marginTop: spacing.sm },
});
