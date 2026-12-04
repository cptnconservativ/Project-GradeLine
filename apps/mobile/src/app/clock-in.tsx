import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton, CompanyBadge, OptionRow } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { clockIn, loadClockInOptions, type ClockInOptions } from '@/lib/clock';
import { notify } from '@/lib/dialogs';
import { colors, spacing } from '@/lib/theme';

/**
 * Clock in to one job, in two quick steps:
 *   1. Pick the task (cost code).
 *   2. Pick a machine, or "No equipment". Skipped if the company has none.
 * The phone takes one GPS reading at the moment you clock in.
 *
 * Opened from the home screen with ?jobId=…, plus &switchFrom=<entry id>
 * when switching jobs/tasks mid-day (the old entry is closed at the same time).
 * Works with no signal: the punch is saved on the phone and sent later.
 */

type Options = ClockInOptions;

const NO_EQUIPMENT = 'none';

export default function ClockInScreen() {
  const { jobId, switchFrom } = useLocalSearchParams<{ jobId: string; switchFrom?: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;

  const [options, setOptions] = useState<Options | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState<'task' | 'equipment'>('task');
  const [search, setSearch] = useState('');
  const [costCodeId, setCostCodeId] = useState<string | null>(null);
  const [equipmentId, setEquipmentId] = useState<string>(NO_EQUIPMENT);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!jobId || !userId) return;
    loadClockInOptions(userId, jobId).then(setOptions, (error: Error) => setLoadError(error.message));
  }, [jobId, userId]);

  if (loadError) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <Text style={styles.muted}>Could not load this job: {loadError}</Text>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.link}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!options) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  const { job, costCodes, equipment } = options;
  const needsCode = costCodes.length > 0;
  const hasEquipment = equipment.length > 0;
  const query = search.trim().toLowerCase();

  async function submit() {
    if (!options?.employmentId || !userId) {
      notify('Not set up', `You are not an active employee of ${job.companies?.short_name ?? 'this company'}.`);
      return;
    }
    setBusy(true);
    const result = await clockIn({
      userId,
      companyId: job.company_id,
      employmentId: options.employmentId,
      job,
      costCode: costCodes.find((c) => c.id === costCodeId) ?? null,
      equipment: equipment.find((e) => e.id === equipmentId) ?? null,
      switchFrom: switchFrom ?? null,
      labels: { companyId: job.company_id },
    });
    setBusy(false);
    if (result.error) {
      notify('Could not clock in', result.error);
      if (switchFrom) router.back(); // the old entry may have closed; show the real state
      return;
    }
    if (result.waiting) {
      notify('Saved on this phone', "No signal right now. Your clock-in time is saved and will be sent as soon as you have signal. Keep the app installed and signed in.");
    }
    router.back();
  }

  function next() {
    if (step === 'task' && hasEquipment) {
      setSearch('');
      setStep('equipment');
    } else {
      void submit();
    }
  }

  const header = (
    <View>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => (step === 'equipment' ? (setSearch(''), setStep('task')) : router.back())}
          hitSlop={12}>
          <Text style={styles.link}>‹ Back</Text>
        </Pressable>
        <Text style={styles.stepText}>
          {hasEquipment ? `Step ${step === 'task' ? 1 : 2} of 2` : ''}
        </Text>
      </View>
      <View style={styles.jobCard}>
        {job.companies && <CompanyBadge company={job.companies} />}
        <Text style={styles.jobName}>
          {job.number} {job.name}
        </Text>
        {switchFrom && <Text style={styles.muted}>Switching: your current entry ends now.</Text>}
        {options.offline && <Text style={styles.offline}>No signal: using the job list saved on this phone.</Text>}
      </View>
      <Text style={styles.sectionTitle}>
        {step === 'task' ? 'What are you working on?' : 'What machine are you running?'}
      </Text>
      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder={step === 'task' ? 'Search tasks (e.g. sewer, 04-100)' : 'Search units (e.g. EX10, dozer)'}
        placeholderTextColor={colors.muted}
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
    </View>
  );

  const footer = (
    <View style={styles.footer}>
      <BigButton
        label={step === 'task' && hasEquipment ? 'Next' : switchFrom ? 'Switch' : 'Clock in'}
        color={colors.success}
        busy={busy}
        disabled={step === 'task' && needsCode && !costCodeId}
        onPress={next}
      />
    </View>
  );

  if (step === 'task') {
    const visible = costCodes.filter(
      (c) => !query || c.code.toLowerCase().includes(query) || c.name.toLowerCase().includes(query),
    );
    return (
      <SafeAreaView style={styles.safe}>
        <FlatList
          data={visible}
          keyExtractor={(c) => c.id}
          ListHeaderComponent={header}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Text style={[styles.muted, { padding: spacing.md }]}>
              {needsCode ? 'No tasks match your search.' : 'No tasks set up for this company. Tap Clock in.'}
            </Text>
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
        {footer}
      </SafeAreaView>
    );
  }

  const visibleEquipment = [
    { id: NO_EQUIPMENT, unit_number: '', name: 'No equipment' },
    ...equipment.filter(
      (e) =>
        !query || e.unit_number.toLowerCase().includes(query) || e.name.toLowerCase().includes(query),
    ),
  ];
  return (
    <SafeAreaView style={styles.safe}>
      <FlatList
        data={visibleEquipment}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <OptionRow
            selected={item.id === equipmentId}
            onPress={() => setEquipmentId(item.id)}
            title={item.unit_number ? `${item.unit_number}  ${item.name}` : item.name}
          />
        )}
      />
      {footer}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.md },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.md,
  },
  link: { fontSize: 18, color: colors.text, fontWeight: '600' },
  stepText: { fontSize: 15, color: colors.muted },
  jobCard: {
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    padding: spacing.md,
    borderRadius: 12,
    gap: spacing.xs,
  },
  jobName: { fontSize: 19, fontWeight: '700', color: colors.text },
  muted: { fontSize: 15, color: colors.muted },
  offline: { fontSize: 15, fontWeight: '700', color: '#92400E' },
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
