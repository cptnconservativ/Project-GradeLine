import { formatHoursMinutes } from '@gradeline/core';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { confirm, notify } from '@/lib/dialogs';
import { supabase } from '@/lib/supabase';
import { colors, spacing } from '@/lib/theme';

/**
 * Clock screen (first version).
 *
 * Shows whether you're on the clock. When you're not, it lists the jobs at the
 * companies you work for; tap one to clock in. When you are, it shows the job
 * and how long you've been on, with a Clock Out button.
 *
 * Coming next (docs/first-steps.md, Step 8): cost codes, equipment, GPS
 * stamps, foreman crew clock-in, breaks, offline mode.
 */

interface Company {
  id: string;
  short_name: string;
  color: string;
}

interface Employment {
  id: string;
  company_id: string;
  companies: Company | null;
}

interface Job {
  id: string;
  company_id: string;
  number: string | null;
  name: string;
  address: string | null;
}

interface OpenEntry {
  id: string;
  company_id: string;
  clock_in: string;
  jobs: { number: string | null; name: string } | null;
}

interface ClockData {
  name: string;
  employments: Employment[];
  jobs: Job[];
  openEntry: OpenEntry | null;
}

/** Loads everything the clock screen shows. Row-level security limits it to the signed-in person. */
async function fetchClockData(userId: string): Promise<ClockData> {
  const [profile, employmentResult] = await Promise.all([
    supabase.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
    supabase
      .from('employments')
      .select('id, company_id, companies(id, short_name, color)')
      .eq('user_id', userId)
      .eq('active', true),
  ]);

  const employments = (employmentResult.data ?? []) as unknown as Employment[];
  const companyIds = employments.map((e) => e.company_id);
  const employmentIds = employments.map((e) => e.id);

  const [jobResult, openResult] = await Promise.all([
    supabase
      .from('jobs')
      .select('id, company_id, number, name, address')
      .in('company_id', companyIds)
      .in('status', ['active', 'scheduled'])
      .order('number'),
    supabase
      .from('time_entries')
      .select('id, company_id, clock_in, jobs(number, name)')
      .in('employment_id', employmentIds)
      .eq('status', 'open')
      .order('clock_in')
      .limit(1)
      .maybeSingle(),
  ]);

  return {
    name: profile.data?.full_name ?? '',
    employments,
    jobs: (jobResult.data ?? []) as Job[],
    openEntry: (openResult.data ?? null) as unknown as OpenEntry | null,
  };
}

export default function ClockScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;

  const [data, setData] = useState<ClockData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    if (userId) setData(await fetchClockData(userId));
  }, [userId]);

  useEffect(() => {
    if (userId) fetchClockData(userId).then(setData);
  }, [userId]);

  // Tick every 30 seconds so the "on the clock" time stays current.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const name = data?.name ?? '';
  const employments = data?.employments ?? [];
  const jobs = data?.jobs ?? [];
  const openEntry = data?.openEntry ?? null;

  const companyFor = (companyId: string) =>
    employments.find((e) => e.company_id === companyId)?.companies ?? null;

  async function clockIn(job: Job) {
    const employment = employments.find((e) => e.company_id === job.company_id);
    if (!employment) return;
    setBusy(true);
    const { error } = await supabase.from('time_entries').insert({
      company_id: job.company_id,
      employment_id: employment.id,
      job_id: job.id,
      clock_in: new Date().toISOString(),
    });
    setBusy(false);
    if (error) {
      notify('Could not clock in', error.message);
      return;
    }
    await load();
  }

  async function clockOut() {
    if (!openEntry) return;
    setBusy(true);
    const { error } = await supabase
      .from('time_entries')
      .update({ clock_out: new Date().toISOString(), status: 'submitted' })
      .eq('id', openEntry.id);
    setBusy(false);
    if (error) {
      notify('Could not clock out', error.message);
      return;
    }
    await load();
  }

  async function confirmClockIn(job: Job) {
    const ok = await confirm('Clock in?', `${job.number ?? ''} ${job.name}`.trim(), 'Clock in');
    if (ok) await clockIn(job);
  }

  if (!data) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  const header = (
    <View style={styles.header}>
      <View>
        <Text style={styles.title}>Hi, {name.split(' ')[0] || 'there'}</Text>
        <Text style={styles.muted}>{openEntry ? 'You are on the clock' : 'You are clocked out'}</Text>
      </View>
      <Pressable onPress={() => supabase.auth.signOut()} hitSlop={12}>
        <Text style={styles.link}>Sign out</Text>
      </Pressable>
    </View>
  );

  if (openEntry) {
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
          <Text style={styles.muted}>
            Since{' '}
            {new Date(openEntry.clock_in).toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            })}
          </Text>
          <Text style={styles.elapsed}>{formatHoursMinutes(minutes)}</Text>
        </View>
        <Pressable
          style={[styles.bigButton, { backgroundColor: colors.danger }]}
          onPress={clockOut}
          disabled={busy}>
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.bigButtonText}>Clock out</Text>
          )}
        </Pressable>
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
            <Text style={styles.sectionTitle}>Tap a job to clock in</Text>
          </>
        }
        ListEmptyComponent={
          <Text style={[styles.muted, { padding: spacing.md }]}>
            {employments.length === 0
              ? 'You are not set up as an employee of any company yet. Ask the office.'
              : 'No active jobs.'}
          </Text>
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load().finally(() => setRefreshing(false));
            }}
          />
        }
        renderItem={({ item: job }) => {
          const company = companyFor(job.company_id);
          return (
            <Pressable style={styles.jobRow} onPress={() => confirmClockIn(job)} disabled={busy}>
              {company && <CompanyBadge company={company} />}
              <View style={{ flex: 1 }}>
                <Text style={styles.jobName}>
                  {job.number} {job.name}
                </Text>
                {job.address && <Text style={styles.muted}>{job.address}</Text>}
              </View>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

function CompanyBadge({ company }: { company: Company }) {
  return (
    <View style={[styles.badge, { backgroundColor: company.color }]}>
      <Text style={styles.badgeText}>{company.short_name}</Text>
    </View>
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
  link: { fontSize: 16, color: colors.muted, textDecorationLine: 'underline' },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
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
  bigButton: {
    marginHorizontal: spacing.md,
    borderRadius: 12,
    paddingVertical: 22,
    alignItems: 'center',
  },
  bigButtonText: { color: '#fff', fontSize: 22, fontWeight: '800' },
  badge: { borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
