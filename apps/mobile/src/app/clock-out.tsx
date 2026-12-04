import { formatHoursMinutes } from '@gradeline/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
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
import { clockOut } from '@/lib/clock';
import { notify } from '@/lib/dialogs';
import { colors, spacing } from '@/lib/theme';

/**
 * Clock out: say how long your unpaid break was, add an optional note, done.
 * The entry goes to the office for approval.
 *
 * Opened from the home screen with ?entryId=…&clockIn=<ISO time>.
 */

const BREAK_CHOICES = [0, 15, 30, 45, 60];

export default function ClockOutScreen() {
  const { entryId, clockIn } = useLocalSearchParams<{ entryId: string; clockIn: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [breakMinutes, setBreakMinutes] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Computed once when the screen opens; it's only shown as a guide.
  const [workedMinutes] = useState(() =>
    Math.max(0, Math.floor((Date.now() - new Date(clockIn).getTime()) / 60_000)),
  );

  async function submit() {
    if (breakMinutes === null || !userId) return;
    setBusy(true);
    const result = await clockOut({ userId, entryId, breakMinutes, notes });
    setBusy(false);
    if (result.error) {
      notify('Could not clock out', result.error);
      return;
    }
    if (result.waiting) {
      notify('Saved on this phone', 'No signal right now. Your clock-out time is saved and will be sent as soon as you have signal.');
    }
    router.back();
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={12}>
              <Text style={styles.link}>‹ Back</Text>
            </Pressable>
          </View>

          <Text style={styles.title}>Clock out</Text>
          <Text style={styles.muted}>On the clock {formatHoursMinutes(workedMinutes)} so far.</Text>

          <Text style={styles.sectionTitle}>Unpaid break today?</Text>
          <View style={styles.choices}>
            {BREAK_CHOICES.map((minutes) => {
              const selected = breakMinutes === minutes;
              const tooLong = minutes > workedMinutes;
              return (
                <Pressable
                  key={minutes}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: tooLong }}
                  disabled={tooLong}
                  onPress={() => setBreakMinutes(minutes)}
                  style={[styles.choice, selected && styles.choiceSelected, tooLong && styles.choiceOff]}>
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
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Finished MH 4 to MH 5"
            placeholderTextColor={colors.muted}
            multiline
          />
        </ScrollView>

        <View style={styles.footer}>
          <BigButton
            label={breakMinutes === null ? 'Pick a break first' : 'Clock out'}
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
  choiceOff: { opacity: 0.35 },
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
  footer: { paddingVertical: spacing.md },
});
