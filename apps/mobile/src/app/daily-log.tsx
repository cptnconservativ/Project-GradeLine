import { weatherSummary } from '@gradeline/core';
import * as Crypto from 'expo-crypto';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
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
import { BigButton, CompanyBadge } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import {
  fetchDailyLog,
  lookUpWeather,
  missingItem,
  submitDailyLog,
  type DailyLogForm,
  type DailyLogSetup,
  type NewPhoto,
} from '@/lib/daily-log';
import { confirm, notify } from '@/lib/dialogs';
import { colors, spacing } from '@/lib/theme';

/**
 * Daily log, step 2: the log for one job and day.
 *   Weather   looked up at the job site (National Weather Service)
 *   Crew      foremen and up pick who was there; others are on their own log
 *   Notes     required
 *   Photos    at least one, from the camera or the phone's pictures
 *   Delays, visitors, deliveries, safety incidents: optional
 *
 * Opened from the job list with ?jobId=…&daysBack=0|1.
 */
export default function DailyLogScreen() {
  const { jobId, daysBack } = useLocalSearchParams<{ jobId: string; daysBack?: string }>();
  const { session } = useAuth();
  const userId = session?.user.id;

  const [setup, setSetup] = useState<DailyLogSetup | null>(null);
  const [form, setForm] = useState<DailyLogForm | null>(null);
  const [newPhotos, setNewPhotos] = useState<NewPhoto[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showEveryone, setShowEveryone] = useState(false);
  // Kept outside state so a retry after a failure knows what already went.
  const createdLogId = useRef<string | null>(null);

  useEffect(() => {
    if (!userId || !jobId) return;
    fetchDailyLog(userId, jobId, Number(daysBack ?? 0))
      .then(async (s) => {
        setSetup(s);
        setForm(s.form);
        createdLogId.current = s.form.logId;
        // Look up the weather for a new log straight away.
        if (!s.form.logId) {
          setWeatherBusy(true);
          const w = await lookUpWeather(s.job, s.date);
          setForm((f) => (f ? { ...f, weather: w.weather, weatherError: w.error } : f));
          setWeatherBusy(false);
        }
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [userId, jobId, daysBack]);

  if (loadError) {
    return (
      <SafeAreaView style={[styles.safe, styles.pad]}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Text style={styles.link}>‹ Back</Text>
        </Pressable>
        <Text style={styles.error}>{loadError}</Text>
      </SafeAreaView>
    );
  }
  if (!setup || !form) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  const update = (patch: Partial<DailyLogForm>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const submitted = !!form.submittedAt;
  const shownPhotos = form.photos.filter((p) => !removed.includes(p.id));
  const photoCount = shownPhotos.length + newPhotos.length;
  const dayLabel = new Date(`${setup.date}T12:00:00`).toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  async function refreshWeather() {
    if (!setup) return;
    setWeatherBusy(true);
    const w = await lookUpWeather(setup.job, setup.date);
    update({ weather: w.weather, weatherError: w.error });
    setWeatherBusy(false);
  }

  async function addPhotos(source: 'camera' | 'library') {
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      notify(
        source === 'camera' ? 'Camera is off for GradeLine' : 'Photos are off for GradeLine',
        "Turn it on in the phone's Settings, under GradeLine, to add pictures to a daily log.",
      );
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.5, exif: false };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true, selectionLimit: 10 });
    if (result.canceled) return;
    setNewPhotos((list) => [
      ...list,
      ...result.assets.map((a) => ({ key: Crypto.randomUUID(), uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg' })),
    ]);
  }

  async function removeSavedPhoto(id: string) {
    if (await confirm('Remove this photo?', 'It is deleted from the log when you save.', 'Remove')) {
      setRemoved((r) => [...r, id]);
    }
  }

  function togglePerson(employmentId: string) {
    if (!setup?.canPickCrew || !form) return;
    update({
      people: form.people.includes(employmentId)
        ? form.people.filter((id) => id !== employmentId)
        : [...form.people, employmentId],
    });
  }

  async function save() {
    if (!setup || !form) return;
    const missing = missingItem({ ...form, photos: shownPhotos }, newPhotos.length);
    if (missing) {
      notify('Not ready to send', missing);
      return;
    }
    setSaving(true);
    try {
      await submitDailyLog({
        setup,
        form: { ...form, logId: createdLogId.current },
        newPhotos,
        removedPhotoIds: removed,
        onLogCreated: (id) => {
          createdLogId.current = id;
          update({ logId: id });
        },
        onPhotoSent: (key, saved) => {
          setNewPhotos((list) => list.filter((p) => p.key !== key));
          setForm((f) => (f ? { ...f, photos: [...f.photos, saved] } : f));
        },
      });
      notify(submitted ? 'Daily log updated' : 'Daily log sent', 'The office can see it now.');
      router.back();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      notify(
        "Couldn't send the daily log",
        /fetch|network/i.test(message)
          ? 'No signal. Your log is still here; try again when you have signal.'
          : message,
      );
    } finally {
      setSaving(false);
    }
  }

  const selectedCount = form.people.length;
  const visiblePeople = setup.people.filter(
    (p) => showEveryone || p.isMe || p.workedThere || p.myCrew || form.people.includes(p.employmentId),
  );
  const hiddenCount = setup.people.length - visiblePeople.length;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={12}>
              <Text style={styles.link}>‹ Back</Text>
            </Pressable>
            {submitted && <Text style={styles.sent}>✓ Sent</Text>}
          </View>

          <View style={styles.card}>
            <CompanyBadge company={setup.company} />
            <Text style={styles.jobName}>{`${setup.job.number ?? ''} ${setup.job.name}`.trim()}</Text>
            <Text style={styles.muted}>Daily log for {dayLabel}</Text>
          </View>

          {/* Weather */}
          <Text style={styles.sectionTitle}>Weather at the job site</Text>
          <View style={styles.card}>
            {weatherBusy ? (
              <ActivityIndicator />
            ) : form.weather ? (
              <>
                <Text style={styles.weather}>{weatherSummary(form.weather)}</Text>
                <Text style={styles.muted}>
                  National Weather Service
                  {form.weather.station ? `, ${form.weather.station}` : ''}
                  {form.weather.observedAt
                    ? `, ${new Date(form.weather.observedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                    : ''}
                </Text>
              </>
            ) : (
              <Text style={styles.warning}>{form.weatherError ?? 'No weather yet.'}</Text>
            )}
            <Pressable style={styles.smallButton} onPress={refreshWeather} disabled={weatherBusy} accessibilityRole="button">
              <Text style={styles.smallButtonText}>{form.weather ? 'Update weather' : 'Try again'}</Text>
            </Pressable>
          </View>

          {/* Crew */}
          <Text style={styles.sectionTitle}>
            {setup.canPickCrew ? `Who was on the crew? (${selectedCount})` : 'Who this log is for'}
          </Text>
          {setup.canPickCrew && (
            <Text style={styles.help}>People on the clock at this job that day are already ticked.</Text>
          )}
          <View style={styles.list}>
            {visiblePeople.map((p) => {
              const on = form.people.includes(p.employmentId);
              return (
                <Pressable
                  key={p.employmentId}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => togglePerson(p.employmentId)}
                  style={[styles.person, on && styles.personOn]}>
                  <Text style={[styles.box, on && styles.boxOn]}>{on ? '✓' : ''}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.personName}>
                      {p.name}
                      {p.isMe ? ' (you)' : ''}
                    </Text>
                    <Text style={styles.muted}>
                      {[p.detail, p.workedThere ? 'clocked in here' : null, p.myCrew && !p.isMe ? 'your crew' : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
            {setup.canPickCrew && hiddenCount > 0 && (
              <Pressable style={styles.smallButton} onPress={() => setShowEveryone(true)} accessibilityRole="button">
                <Text style={styles.smallButtonText}>Show everyone ({hiddenCount} more)</Text>
              </Pressable>
            )}
          </View>

          {/* Notes */}
          <Text style={styles.sectionTitle}>Notes (required)</Text>
          <TextInput
            style={[styles.input, styles.notes]}
            value={form.notes}
            onChangeText={(notes) => update({ notes })}
            placeholder="What got done today, what's next, anything the office should know"
            placeholderTextColor={colors.muted}
            multiline
            textAlignVertical="top"
          />

          {/* Photos */}
          <Text style={styles.sectionTitle}>Photos (at least one) {photoCount > 0 ? `· ${photoCount}` : ''}</Text>
          <View style={styles.photoRow}>
            {shownPhotos.map((p) => (
              <Pressable key={p.id} onLongPress={() => removeSavedPhoto(p.id)} style={styles.photoWrap}>
                {p.url ? <Image source={{ uri: p.url }} style={styles.photo} contentFit="cover" /> : <View style={styles.photo} />}
                <Pressable style={styles.removePhoto} onPress={() => removeSavedPhoto(p.id)} hitSlop={8}>
                  <Text style={styles.removePhotoText}>×</Text>
                </Pressable>
              </Pressable>
            ))}
            {newPhotos.map((p) => (
              <View key={p.key} style={styles.photoWrap}>
                <Image source={{ uri: p.uri }} style={styles.photo} contentFit="cover" />
                <Pressable
                  style={styles.removePhoto}
                  onPress={() => setNewPhotos((list) => list.filter((x) => x.key !== p.key))}
                  hitSlop={8}>
                  <Text style={styles.removePhotoText}>×</Text>
                </Pressable>
              </View>
            ))}
          </View>
          <View style={styles.photoButtons}>
            <Pressable style={styles.photoButton} onPress={() => addPhotos('camera')} accessibilityRole="button">
              <Text style={styles.photoButtonText}>📷 Take photo</Text>
            </Pressable>
            <Pressable style={styles.photoButton} onPress={() => addPhotos('library')} accessibilityRole="button">
              <Text style={styles.photoButtonText}>🖼 From phone</Text>
            </Pressable>
          </View>

          {/* Optional */}
          <Text style={styles.sectionTitle}>Optional</Text>
          {(
            [
              ['delays', 'Delays', 'Weather, waiting on materials, inspections…'],
              ['visitors', 'Visitors', 'Inspectors, owner, engineer…'],
              ['deliveries', 'Deliveries', 'What came, from whom'],
              ['safetyIncidents', 'Safety incidents', 'Injuries, near misses, damage'],
            ] as const
          ).map(([key, label, hint]) => (
            <View key={key} style={styles.field}>
              <Text style={styles.label}>{label}</Text>
              <TextInput
                style={styles.input}
                value={form[key]}
                onChangeText={(text) => update({ [key]: text })}
                placeholder={hint}
                placeholderTextColor={colors.muted}
                multiline
              />
            </View>
          ))}
        </ScrollView>
        <SafeAreaView edges={['bottom']} style={styles.footer}>
          <BigButton
            label={submitted ? 'Save changes' : 'Send daily log'}
            color={colors.success}
            busy={saving}
            onPress={save}
          />
        </SafeAreaView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  pad: { padding: spacing.md, gap: spacing.md },
  scroll: { paddingBottom: spacing.xl },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.md },
  link: { fontSize: 18, color: colors.text, fontWeight: '600' },
  sent: { fontSize: 16, fontWeight: '800', color: colors.success },
  error: { fontSize: 17, color: colors.danger },
  muted: { fontSize: 15, color: colors.muted },
  help: { fontSize: 15, color: colors.muted, paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  warning: { fontSize: 16, color: '#92400E' },
  card: {
    backgroundColor: colors.card,
    marginHorizontal: spacing.md,
    padding: spacing.md,
    borderRadius: 12,
    gap: spacing.xs,
  },
  jobName: { fontSize: 22, fontWeight: '800', color: colors.text },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  weather: { fontSize: 18, color: colors.text, fontWeight: '600' },
  smallButton: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.card,
  },
  smallButtonText: { fontSize: 16, fontWeight: '700', color: colors.text },
  list: { marginHorizontal: spacing.md, gap: spacing.sm },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    minHeight: 64,
  },
  personOn: { borderColor: colors.success },
  box: {
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.border,
    textAlign: 'center',
    lineHeight: 28,
    fontSize: 20,
    fontWeight: '900',
    color: '#fff',
    overflow: 'hidden',
  },
  boxOn: { backgroundColor: colors.success, borderColor: colors.success },
  personName: { fontSize: 18, fontWeight: '700', color: colors.text },
  input: {
    marginHorizontal: spacing.md,
    backgroundColor: colors.card,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    fontSize: 17,
    color: colors.text,
    minHeight: 56,
  },
  notes: { minHeight: 140 },
  field: { marginBottom: spacing.md },
  label: { fontSize: 16, fontWeight: '700', color: colors.text, paddingHorizontal: spacing.md, marginBottom: spacing.xs },
  photoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.md },
  photoWrap: { position: 'relative' },
  photo: { width: 100, height: 100, borderRadius: 10, backgroundColor: colors.border },
  removePhoto: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removePhotoText: { color: '#fff', fontSize: 22, fontWeight: '900', lineHeight: 24 },
  photoButtons: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  photoButton: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 18,
    alignItems: 'center',
    backgroundColor: colors.primary,
  },
  photoButtonText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  footer: { backgroundColor: colors.background, paddingTop: spacing.sm, paddingBottom: spacing.sm },
});
