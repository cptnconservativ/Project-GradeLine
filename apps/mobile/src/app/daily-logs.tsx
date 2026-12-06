import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CompanyBadge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchLogJobChoices, type LogJobChoice } from '@/lib/daily-log';
import { colors, spacing } from '@/lib/theme';

/**
 * Daily log, step 1: pick the day (today or yesterday) and the job.
 * Jobs you were on the clock at that day come first.
 */
export default function DailyLogJobsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [daysBack, setDaysBack] = useState(0);
  const [choices, setChoices] = useState<LogJobChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      setError(null);
      fetchLogJobChoices(userId, daysBack)
        .then(setChoices)
        .catch((e: Error) => setError(e.message));
    }, [userId, daysBack]),
  );

  const header = (
    <View>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.link}>‹ Back</Text>
        </Pressable>
      </View>
      <Text style={styles.title}>Daily log</Text>
      <Text style={styles.help}>One log per job per day. Notes and at least one photo are required.</Text>
      <View style={styles.dayRow}>
        {[
          { value: 0, label: 'Today' },
          { value: 1, label: 'Yesterday' },
        ].map((d) => (
          <Pressable
            key={d.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: daysBack === d.value }}
            onPress={() => {
              setChoices(null);
              setDaysBack(d.value);
            }}
            style={[styles.dayButton, daysBack === d.value && styles.dayButtonOn]}>
            <Text style={[styles.dayText, daysBack === d.value && styles.dayTextOn]}>{d.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.sectionTitle}>Which job?</Text>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <FlatList
        data={choices ?? []}
        keyExtractor={(c) => c.job.id}
        ListHeaderComponent={header}
        ListEmptyComponent={
          choices === null && !error ? (
            <ActivityIndicator style={{ margin: spacing.lg }} />
          ) : (
            <Text style={[styles.help, { padding: spacing.md }]}>No active jobs.</Text>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            style={styles.row}
            onPress={() => router.push({ pathname: '/daily-log', params: { jobId: item.job.id, daysBack: String(daysBack) } })}>
            <View style={{ flex: 1, gap: 2 }}>
              <CompanyBadge company={item.company} />
              <Text style={styles.jobName}>{`${item.job.number ?? ''} ${item.job.name}`.trim()}</Text>
              {item.workedThere && <Text style={styles.help}>You were on the clock here</Text>}
            </View>
            {item.status === 'submitted' && <Text style={styles.done}>✓ Sent</Text>}
            {item.status === 'draft' && <Text style={styles.draft}>Not sent</Text>}
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  topBar: { flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  link: { fontSize: 18, color: colors.text, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '800', color: colors.text, paddingHorizontal: spacing.md },
  help: { fontSize: 15, color: colors.muted, paddingHorizontal: spacing.md },
  error: { fontSize: 16, color: colors.danger, padding: spacing.md },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.text, padding: spacing.md, paddingBottom: spacing.sm },
  dayRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  dayButton: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: colors.card,
  },
  dayButtonOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  dayText: { fontSize: 18, fontWeight: '700', color: colors.text },
  dayTextOn: { color: '#fff' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: 12,
    minHeight: 72,
  },
  jobName: { fontSize: 18, fontWeight: '700', color: colors.text },
  done: { fontSize: 15, fontWeight: '700', color: colors.success },
  draft: { fontSize: 15, fontWeight: '700', color: '#B45309' },
  chevron: { fontSize: 28, color: colors.muted },
});
