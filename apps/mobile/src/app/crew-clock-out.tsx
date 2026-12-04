import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { crewClockOut, fetchCrewSelection, summarize, type CrewSelection } from '@/lib/crew';
import { notify } from '@/lib/dialogs';
import { colors, spacing } from '@/lib/theme';

/**
 * Clock out the people picked on the crew screen, all with the same unpaid
 * break and note. Their time goes to the office for approval; the office can
 * fix one person's break if it was different.
 *
 * Opened from the crew screen with ?ids=<employment ids, comma separated>.
 */

const BREAK_CHOICES = [0, 15, 30, 45, 60];

export default function CrewClockOutScreen() {
  const { ids } = useLocalSearchParams<{ ids: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const employmentIds = (ids ?? '').split(',').filter(Boolean);

  const [selection, setSelection] = useState<CrewSelection | null>(null);
  const [breakMinutes, setBreakMinutes] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    void fetchCrewSelection(userId, (ids ?? '').split(',').filter(Boolean)).then(setSelection);
  }, [userId, ids]);

  async function submit() {
    if (breakMinutes === null || !selection) return;
    setBusy(true);
    const outcome = await crewClockOut({
      employmentIds,
      breakMinutes,
      note,
      takeLocation: selection.foremanOnClock,
    });
    setBusy(false);
    if ('error' in outcome) {
      notify('Could not clock out the crew', outcome.error);
      return;
    }
    const { title, message } = summarize(outcome.results, selection.names, 'clocked out');
    notify(title, message);
    router.back();
  }

  if (!selection) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  const names = employmentIds.map((id) => selection.names.get(id)).filter(Boolean).join(', ');

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={12}>
              <Text style={styles.link}>‹ Back</Text>
            </Pressable>
          </View>

          <Text style={styles.title}>
            Clock out {employmentIds.length} {employmentIds.length === 1 ? 'person' : 'people'}
          </Text>
          <Text style={styles.muted}>{names}</Text>

          <Text style={styles.sectionTitle}>Unpaid break for the crew?</Text>
          <View style={styles.choices}>
            {BREAK_CHOICES.map((minutes) => {
              const selected = breakMinutes === minutes;
              return (
                <Pressable
                  key={minutes}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setBreakMinutes(minutes)}
                  style={[styles.choice, selected && styles.choiceSelected]}>
                  <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
                    {minutes === 0 ? 'None' : `${minutes} min`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.sectionTitle}>Note for the office (optional)</Text>
          <TextInput
            style={styles.notes}
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Finished MH 4 to MH 5"
            placeholderTextColor={colors.muted}
            multiline
          />
        </ScrollView>

        <View style={styles.footer}>
          <BigButton
            label={breakMinutes === null ? 'Pick a break first' : `Clock out ${employmentIds.length}`}
            color={colors.danger}
            busy={busy}
            disabled={breakMinutes === null}
            onPress={submit}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  topBar: { padding: spacing.md },
  link: { fontSize: 18, color: colors.text, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '800', color: colors.text, paddingHorizontal: spacing.md },
  muted: { fontSize: 16, color: colors.muted, paddingHorizontal: spacing.md, marginTop: spacing.xs },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.md },
  choice: {
    minWidth: 92,
    paddingVertical: 16,
    paddingHorizontal: spacing.md,
    borderRadius: 10,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
  },
  choiceSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
  choiceText: { fontSize: 18, fontWeight: '700', color: colors.text },
  choiceTextSelected: { color: '#fff' },
  notes: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    marginHorizontal: spacing.md,
    padding: spacing.md,
    fontSize: 17,
    minHeight: 90,
    textAlignVertical: 'top',
    color: colors.text,
  },
  footer: { paddingVertical: spacing.md, backgroundColor: colors.background },
});
