import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BigButton } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { notify } from '@/lib/dialogs';
import { supabase } from '@/lib/supabase';
import { colors, spacing } from '@/lib/theme';

/**
 * Pick your own password. Shown right after signing in with a temporary
 * password from the office (nothing else opens until it's done), and from the
 * home screen any time.
 */
export default function ChangePasswordScreen() {
  const { session } = useAuth();
  const temporary = Boolean(session?.user.user_metadata?.must_change_password);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setError(null);
    if (password.length < 10) {
      setError('Use at least 10 characters. A few words in a row is easy to remember.');
      return;
    }
    if (password !== confirm) {
      setError("The two passwords don't match.");
      return;
    }
    setBusy(true);
    const { error: updateError } = await supabase.auth.updateUser({
      password,
      data: { must_change_password: false },
    });
    setBusy(false);
    if (updateError) {
      if (updateError.code === 'same_password') setError('Pick a password different from the temporary one.');
      else if (updateError.code === 'weak_password') setError('That password is too easy to guess. Try a longer one.');
      else setError("Couldn't save. Check your signal and try again.");
      return;
    }
    // After a temporary password the layout opens the clock screen by itself.
    if (!temporary) {
      notify('Password changed', 'Use your new password next time you sign in.');
      router.back();
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            {temporary ? (
              <Pressable onPress={() => supabase.auth.signOut()} hitSlop={12}>
                <Text style={styles.link}>Sign out</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => router.back()} hitSlop={12}>
                <Text style={styles.link}>‹ Back</Text>
              </Pressable>
            )}
          </View>
          <Text style={styles.title}>{temporary ? 'Pick your password' : 'Change password'}</Text>
          {temporary && (
            <Text style={styles.note}>
              You signed in with a temporary password from the office. Pick your own to keep going.
            </Text>
          )}

          <Text style={styles.label}>New password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
          />
          <Text style={styles.label}>Type it again</Text>
          <TextInput
            style={styles.input}
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            onSubmitEditing={save}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <BigButton label="Save password" onPress={save} busy={busy} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  container: { padding: spacing.lg, gap: spacing.xs },
  topBar: { minHeight: 32, marginBottom: spacing.md },
  link: { fontSize: 17, fontWeight: '600', color: colors.primary },
  title: { fontSize: 28, fontWeight: '800', color: colors.text, marginBottom: spacing.sm },
  note: { fontSize: 16, color: colors.text, marginBottom: spacing.md },
  label: { fontSize: 15, fontWeight: '600', color: colors.text, marginTop: spacing.sm },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    fontSize: 18,
    marginBottom: spacing.sm,
  },
  error: { color: colors.danger, fontSize: 15, marginBottom: spacing.sm },
});
