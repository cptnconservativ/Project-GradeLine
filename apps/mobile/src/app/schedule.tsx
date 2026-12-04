import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CompanyBadge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { loadPhoneSchedule, type PhoneSchedule } from '@/lib/schedule';
import { colors, spacing } from '@/lib/theme';

/**
 * The next three weeks of work, day by day: your crew's work first, or every
 * job you can see. Red = critical path (if it slips, the job finishes late).
 * Read-only on the phone; the office and foremen plan it on the web.
 */
export default function ScheduleScreen() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [data, setData] = useState<PhoneSchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [onlyMine, setOnlyMine] = useState(true);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const next = await loadPhoneSchedule(userId);
      setData(next);
      setError(null);
      if (next.myCrews.length === 0) setOnlyMine(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const back = (
    <View style={styles.topBar}>
      <Pressable onPress={() => router.back()} hitSlop={12}>
        <Text style={styles.link}>‹ Back</Text>
      </Pressable>
    </View>
  );

  if (error) {
    return (
      <SafeAreaView style={styles.safe}>
        {back}
        <Text style={[styles.muted, { padding: spacing.md }]}>{error}</Text>
      </SafeAreaView>
    );
  }
  if (!data) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  const sections = data.days
    .map((d) => ({ day: d, data: d.items.filter((i) => !onlyMine || i.mine) }))
    .filter((s) => s.data.length > 0 || s.day.isToday);

  return (
    <SafeAreaView style={styles.safe}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.key}
        stickySectionHeadersEnabled
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          <View>
            {back}
            <Text style={styles.title}>Schedule</Text>
            <Text style={styles.muted}>Next 3 weeks · red = critical path</Text>
            {data.offline && (
              <Text style={styles.offline}>
                No signal: showing the schedule saved{' '}
                {data.savedAt
                  ? new Date(data.savedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
                  : 'earlier'}
                .
              </Text>
            )}
            {data.myCrews.length > 0 && (
              <View style={styles.toggle}>
                {[
                  [true, `My crew (${data.myCrews.join(', ')})`],
                  [false, 'All jobs'],
                ].map(([value, label]) => (
                  <Pressable
                    key={String(value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: onlyMine === value }}
                    onPress={() => setOnlyMine(value as boolean)}
                    style={[styles.toggleButton, onlyMine === value && styles.toggleOn]}>
                    <Text style={[styles.toggleText, onlyMine === value && styles.toggleTextOn]} numberOfLines={1}>
                      {label as string}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        }
        ListEmptyComponent={<Text style={[styles.muted, { padding: spacing.md }]}>Nothing scheduled in the next three weeks.</Text>}
        renderSectionHeader={({ section }) => (
          <View style={[styles.dayHeader, section.day.isToday && styles.todayHeader]}>
            <Text style={[styles.dayText, section.day.isToday && styles.todayText]}>
              {section.day.isToday ? 'Today · ' : ''}
              {new Date(`${section.day.date}T12:00:00`).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
            </Text>
          </View>
        )}
        renderSectionFooter={({ section }) =>
          section.data.length === 0 ? <Text style={[styles.muted, styles.empty]}>Nothing scheduled{onlyMine ? ' for your crew' : ''}.</Text> : null
        }
        renderItem={({ item }) => (
          <View style={[styles.item, item.critical && styles.critical]}>
            <View style={styles.itemTop}>
              <CompanyBadge company={item.company} />
              <Text style={styles.job} numberOfLines={1}>
                {item.jobLabel}
              </Text>
            </View>
            <Text style={[styles.itemTitle, item.critical && styles.criticalText]}>{item.title}</Text>
            <Text style={styles.muted}>
              {[item.crew ?? 'No crew assigned', item.dayOf, item.status === 'in_progress' ? 'underway' : null, item.critical ? 'critical' : null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  topBar: { padding: spacing.md },
  link: { fontSize: 18, color: colors.text, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '800', color: colors.text, paddingHorizontal: spacing.md },
  muted: { fontSize: 15, color: colors.muted, paddingHorizontal: spacing.md },
  offline: { fontSize: 15, fontWeight: '700', color: '#92400E', paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  toggle: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  toggleButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.card,
  },
  toggleOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  toggleText: { fontSize: 16, fontWeight: '700', color: colors.text },
  toggleTextOn: { color: '#FFFFFF' },
  dayHeader: { backgroundColor: '#E2E8F0', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, marginTop: spacing.sm },
  todayHeader: { backgroundColor: colors.primary },
  dayText: { fontSize: 17, fontWeight: '800', color: colors.text },
  todayText: { color: '#FFFFFF' },
  empty: { paddingVertical: spacing.sm },
  item: {
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: 10,
    borderLeftWidth: 6,
    borderLeftColor: '#3B82F6',
    gap: 2,
  },
  critical: { borderLeftColor: colors.danger },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  job: { flex: 1, fontSize: 14, color: colors.muted },
  itemTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  criticalText: { color: '#991B1B' },
});
