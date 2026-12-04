import { formatHoursMinutes } from '@gradeline/core';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton, CompanyBadge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fetchCrewData, type CrewData, type CrewMember } from '@/lib/crew';
import { colors, spacing } from '@/lib/theme';

/**
 * Foreman crew screen: everyone the foreman can clock in, with who is on the
 * clock and where. Tick people, then "Clock in / switch" or "Clock out".
 *
 * Opened from the home screen; ?companyId=… picks the company when the
 * foreman supervises at both.
 */
export default function CrewScreen() {
  const params = useLocalSearchParams<{ companyId?: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;

  const [companyId, setCompanyId] = useState(params.companyId);
  const [data, setData] = useState<CrewData | null | undefined>(undefined);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    if (!userId) return;
    setData(await fetchCrewData(userId, companyId));
    setNow(Date.now());
  }, [userId, companyId]);

  // Reload whenever the screen comes back into view (after clocking people in or out).
  useFocusEffect(
    useCallback(() => {
      setSelected(new Set());
      void load();
    }, [load]),
  );

  if (data === undefined) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }
  if (data === null) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <Text style={styles.muted}>Only foremen and office staff can clock in a crew.</Text>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.link}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const { company, companies, members, myCrewId } = data;
  const myCrew = members.filter((m) => m.isMe || (myCrewId && m.crewId === myCrewId));
  const others = members.filter((m) => !myCrew.includes(m));
  const crewName = myCrew.find((m) => !m.isMe)?.crewName ?? myCrew[0]?.crewName ?? 'My crew';
  const sections = [
    { title: crewName, data: myCrew },
    { title: `Everyone else at ${company.short_name}`, data: others },
  ].filter((s) => s.data.length > 0);

  const chosen = members.filter((m) => selected.has(m.employmentId));
  const chosenOnClock = chosen.filter((m) => m.open);
  const allMyCrewSelected = myCrew.length > 0 && myCrew.every((m) => selected.has(m.employmentId));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectMyCrew() {
    setSelected(allMyCrewSelected ? new Set() : new Set(myCrew.map((m) => m.employmentId)));
  }

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <SectionList
        sections={sections}
        keyExtractor={(m) => m.employmentId}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
        ListHeaderComponent={
          <View>
            <View style={styles.topBar}>
              <Pressable onPress={() => router.back()} hitSlop={12}>
                <Text style={styles.link}>‹ Back</Text>
              </Pressable>
              <CompanyBadge company={company} />
            </View>
            <Text style={styles.title}>Crew</Text>
            <Text style={[styles.muted, styles.pad]}>Tap people to pick them, then choose what to do.</Text>
            {companies.length > 1 && (
              <View style={styles.companyRow}>
                {companies.map((c) => (
                  <Pressable
                    key={c.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: c.id === company.id }}
                    onPress={() => {
                      setCompanyId(c.id);
                      setData(undefined);
                    }}
                    style={[styles.companyChip, c.id === company.id && { borderColor: c.color, backgroundColor: c.color }]}>
                    <Text style={[styles.chipText, c.id === company.id && { color: '#fff' }]}>{c.short_name}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {myCrew.length > 1 && (
              <Pressable onPress={selectMyCrew} style={styles.selectAll} accessibilityRole="button">
                <Text style={styles.selectAllText}>{allMyCrewSelected ? 'Clear selection' : `Pick all of ${crewName}`}</Text>
              </Pressable>
            )}
          </View>
        }
        renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
        renderItem={({ item }) => (
          <MemberRow member={item} selected={selected.has(item.employmentId)} now={now} onPress={() => toggle(item.employmentId)} />
        )}
        ListEmptyComponent={<Text style={[styles.muted, styles.pad]}>No field employees at {company.short_name} yet.</Text>}
      />
      <View style={styles.footer}>
        <BigButton
          label={chosen.length === 0 ? 'Pick people first' : `Clock in / switch (${chosen.length})`}
          color={colors.success}
          disabled={chosen.length === 0}
          onPress={() =>
            router.push({
              pathname: '/crew-clock-in',
              params: { companyId: company.id, ids: chosen.map((m) => m.employmentId).join(',') },
            })
          }
        />
        {chosenOnClock.length > 0 && (
          <BigButton
            label={`Clock out (${chosenOnClock.length})`}
            color={colors.danger}
            onPress={() =>
              router.push({
                pathname: '/crew-clock-out',
                params: { companyId: company.id, ids: chosenOnClock.map((m) => m.employmentId).join(',') },
              })
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function MemberRow({
  member,
  selected,
  now,
  onPress,
}: {
  member: CrewMember;
  selected: boolean;
  now: number;
  onPress: () => void;
}) {
  const minutes = member.open ? Math.max(0, Math.floor((now - new Date(member.open.clockIn).getTime()) / 60_000)) : 0;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.row, selected && styles.rowSelected]}>
      <View style={[styles.box, selected && styles.boxSelected]}>{selected && <Text style={styles.tick}>✓</Text>}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>
          {member.name}
          {member.isMe ? ' (you)' : ''}
          {member.laborClass ? <Text style={styles.muted}>  {member.laborClass}</Text> : null}
        </Text>
        {member.open ? (
          <Text style={styles.onClock}>
            On the clock {formatHoursMinutes(minutes)} · {member.open.job}
            {member.open.task ? ` · ${member.open.task}` : ''}
          </Text>
        ) : (
          <Text style={styles.muted}>Clocked out</Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.md },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md },
  link: { fontSize: 18, color: colors.text, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '800', color: colors.text, paddingHorizontal: spacing.md },
  muted: { fontSize: 15, color: colors.muted, fontWeight: '400' },
  pad: { paddingHorizontal: spacing.md, marginTop: spacing.xs },
  companyRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, marginTop: spacing.md },
  companyChip: {
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipText: { fontSize: 17, fontWeight: '800', color: colors.text },
  selectAll: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    paddingVertical: 14,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
  },
  selectAllText: { fontSize: 17, fontWeight: '800', color: colors.primary },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'transparent',
    minHeight: 68,
  },
  rowSelected: { borderColor: colors.primary },
  box: {
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  tick: { color: '#fff', fontSize: 20, fontWeight: '800' },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  onClock: { fontSize: 15, color: colors.success, fontWeight: '600', marginTop: 2 },
  footer: { gap: spacing.sm, paddingVertical: spacing.md, backgroundColor: colors.background },
});
