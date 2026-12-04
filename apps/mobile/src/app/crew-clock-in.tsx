import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton, OptionRow } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchClockInOptions, type CostCode, type Job } from '@/lib/clock';
import { crewClockIn, fetchCrewSelection, summarize, type CrewSelection } from '@/lib/crew';
import { notify } from '@/lib/dialogs';
import { supabase } from '@/lib/supabase';
import { colors, spacing } from '@/lib/theme';

/**
 * Clock in (or move) the people picked on the crew screen:
 *   1. Pick the job.
 *   2. Pick the task (cost code).
 * Anyone already on the clock is switched at the same moment, with no gap.
 *
 * Opened from the crew screen with ?companyId=…&ids=<employment ids, comma separated>.
 */
export default function CrewClockInScreen() {
  const { companyId, ids } = useLocalSearchParams<{ companyId: string; ids: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const employmentIds = (ids ?? '').split(',').filter(Boolean);

  const [selection, setSelection] = useState<CrewSelection | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [costCodes, setCostCodes] = useState<CostCode[] | null>(null);
  const [costCodeId, setCostCodeId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId || !companyId) return;
    void fetchCrewSelection(userId, (ids ?? '').split(',').filter(Boolean)).then(setSelection);
    void supabase
      .from('jobs')
      .select('id, company_id, number, name, address')
      .eq('company_id', companyId)
      .in('status', ['active', 'scheduled'])
      .order('number')
      .then(({ data }) => setJobs((data ?? []) as Job[]));
  }, [userId, companyId, ids]);

  async function pickJob(next: Job) {
    setJob(next);
    setSearch('');
    setCostCodes(null);
    setCostCodeId(null);
    const options = await fetchClockInOptions(next.id);
    setCostCodes(options.costCodes);
  }

  async function submit() {
    if (!job || !selection) return;
    setBusy(true);
    const outcome = await crewClockIn({
      employmentIds,
      jobId: job.id,
      costCodeId,
      takeLocation: selection.foremanOnClock,
    });
    setBusy(false);
    if ('error' in outcome) {
      notify('Could not clock in the crew', outcome.error);
      return;
    }
    const { title, message } = summarize(outcome.results, selection.names, 'clocked in');
    notify(title, message);
    router.back();
  }

  if (!selection || !jobs) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  const query = search.trim().toLowerCase();
  const names = employmentIds.map((id) => selection.names.get(id)).filter(Boolean).join(', ');

  const header = (
    <View>
      <View style={styles.topBar}>
        <Pressable onPress={() => (job ? (setJob(null), setSearch('')) : router.back())} hitSlop={12}>
          <Text style={styles.link}>‹ Back</Text>
        </Pressable>
        <Text style={styles.muted}>Step {job ? 2 : 1} of 2</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          {employmentIds.length} {employmentIds.length === 1 ? 'person' : 'people'}
        </Text>
        <Text style={styles.muted}>{names}</Text>
        {job && (
          <Text style={styles.jobName}>
            {job.number} {job.name}
          </Text>
        )}
        <Text style={styles.muted}>Anyone already on the clock is switched over now.</Text>
      </View>
      <Text style={styles.sectionTitle}>{job ? 'What is the crew working on?' : 'Which job?'}</Text>
      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder={job ? 'Search tasks (e.g. sewer, 04-100)' : 'Search jobs'}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
    </View>
  );

  if (!job) {
    const visible = jobs.filter(
      (j) => !query || `${j.number ?? ''} ${j.name} ${j.address ?? ''}`.toLowerCase().includes(query),
    );
    return (
      <SafeAreaView style={styles.safe}>
        <FlatList
          data={visible}
          keyExtractor={(j) => j.id}
          ListHeaderComponent={header}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text style={[styles.muted, styles.pad]}>No jobs match.</Text>}
          renderItem={({ item }) => (
            <OptionRow
              selected={false}
              onPress={() => void pickJob(item)}
              title={`${item.number ?? ''} ${item.name}`.trim()}
              subtitle={item.address ?? undefined}
            />
          )}
        />
      </SafeAreaView>
    );
  }

  const codes = costCodes ?? [];
  const visibleCodes = codes.filter(
    (c) => !query || c.code.toLowerCase().includes(query) || c.name.toLowerCase().includes(query),
  );
  return (
    <SafeAreaView style={styles.safe}>
      <FlatList
        data={visibleCodes}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          costCodes === null ? (
            <ActivityIndicator style={{ margin: spacing.lg }} />
          ) : (
            <Text style={[styles.muted, styles.pad]}>
              {codes.length > 0 ? 'No tasks match your search.' : 'No tasks set up for this company.'}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <OptionRow
            selected={item.id === costCodeId}
            onPress={() => setCostCodeId(item.id)}
            title={item.name}
            subtitle={item.code}
          />
        )}
      />
      <View style={styles.footer}>
        <BigButton
          label={`Clock in ${employmentIds.length}`}
          color={colors.success}
          busy={busy}
          disabled={costCodes === null || (codes.length > 0 && !costCodeId)}
          onPress={submit}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md },
  link: { fontSize: 18, color: colors.text, fontWeight: '600' },
  muted: { fontSize: 15, color: colors.muted },
  pad: { padding: spacing.md },
  card: {
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    padding: spacing.md,
    borderRadius: 12,
    gap: spacing.xs,
  },
  cardTitle: { fontSize: 19, fontWeight: '800', color: colors.text },
  jobName: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: spacing.xs },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  search: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 17,
    color: colors.text,
  },
  footer: { paddingVertical: spacing.md, backgroundColor: colors.background },
});
