import { LOCATION_POLICY } from '@gradeline/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton } from '@/components/ui';
import { useLocationPolicy } from '@/lib/location-policy';
import { supabase } from '@/lib/supabase';
import { colors, spacing } from '@/lib/theme';

/**
 * What GradeLine records about your location. Before the first clock-in it
 * has an "I understand" button and nothing else opens until it's tapped;
 * afterwards it's a page to read again (from Reminders).
 */
export default function LocationPolicyScreen() {
  const { status, agree } = useLocationPolicy();
  const mustAgree = status !== 'agreed';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onAgree() {
    setBusy(true);
    setError(null);
    const problem = await agree();
    setBusy(false);
    // Once saved, the layout opens the clock screen by itself.
    if (problem) setError(problem);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.topBar}>
          {mustAgree ? (
            <Pressable onPress={() => supabase.auth.signOut()} hitSlop={12}>
              <Text style={styles.link}>Sign out</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => router.back()} hitSlop={12}>
              <Text style={styles.link}>‹ Back</Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.title}>{LOCATION_POLICY.title}</Text>
        <Text style={styles.summary}>{LOCATION_POLICY.summary}</Text>

        {LOCATION_POLICY.sections.map((section) => (
          <View key={section.heading} style={styles.section}>
            <Text style={styles.heading}>{section.heading}</Text>
            {section.points.map((point) => (
              <View key={point} style={styles.point}>
                <Text style={styles.bullet}>•</Text>
                <Text style={styles.pointText}>{point}</Text>
              </View>
            ))}
          </View>
        ))}

        {mustAgree ? (
          <View style={styles.agree}>
            <Text style={styles.agreeNote}>Tap below to show you&apos;ve read this. You can read it again any time under Reminders.</Text>
            {error && <Text style={styles.error}>{error}</Text>}
            <BigButton label="I understand" onPress={onAgree} busy={busy} />
          </View>
        ) : (
          <Text style={styles.muted}>You agreed to this policy. Version {LOCATION_POLICY.version}.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.lg, paddingBottom: spacing.xl },
  topBar: { minHeight: 32, marginBottom: spacing.md },
  link: { fontSize: 17, fontWeight: '600', color: colors.primary },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  summary: { fontSize: 18, fontWeight: '600', color: colors.text, marginTop: spacing.sm, marginBottom: spacing.md },
  section: { marginTop: spacing.md },
  heading: { fontSize: 19, fontWeight: '700', color: colors.text, marginBottom: spacing.xs },
  point: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  bullet: { fontSize: 17, color: colors.text, lineHeight: 24 },
  pointText: { flex: 1, fontSize: 17, color: colors.text, lineHeight: 24 },
  agree: { marginTop: spacing.lg, gap: spacing.sm },
  agreeNote: { fontSize: 15, color: colors.muted },
  error: { color: colors.danger, fontSize: 16 },
  muted: { fontSize: 15, color: colors.muted, marginTop: spacing.lg },
});
