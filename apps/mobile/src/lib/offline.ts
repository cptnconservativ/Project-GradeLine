import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import type { LocationStamp } from './location';
import { supabase } from './supabase';

/**
 * Offline mode for clocking in and out.
 *
 * Every punch is saved on the phone first (with the phone's time and GPS
 * stamp), then sent to the database. With no signal it simply waits here and
 * is sent automatically when the phone is back online: when the app opens,
 * every 30 seconds while something is waiting, or when someone taps "Send now".
 *
 * Sending is safe to repeat: a clock-in carries an id made on the phone, so a
 * second copy is refused as a duplicate, and a clock-out only applies to a
 * shift that is still open. Punches that arrive late are flagged for the
 * office ("time from the phone's clock").
 */

export interface PunchLabels {
  companyId: string;
  job: { number: string | null; name: string };
  costCode: { code: string; name: string } | null;
  equipment: { unit_number: string; name: string } | null;
}

export type PendingPunch =
  | {
      kind: 'clock_in';
      /** The time entry's id, made on the phone. */
      entryId: string;
      at: string;
      companyId: string;
      employmentId: string;
      jobId: string;
      costCodeId: string | null;
      equipmentId: string | null;
      stamp: LocationStamp | null;
      labels: PunchLabels;
    }
  | {
      kind: 'clock_out';
      entryId: string;
      at: string;
      /** Left out when switching jobs (the break goes on the last shift of the day). */
      breakMinutes?: number;
      notes?: string;
      stamp: LocationStamp | null;
    };

export interface SyncState {
  pending: PendingPunch[];
  /** Punches the database refused (not a signal problem). Shown until dismissed. */
  problems: string[];
}

/** A punch sent more than this long after it happened is flagged as offline. */
const LATE_MS = 2 * 60_000;

const queueKey = (userId: string) => `gradeline.queue.${userId}`;
const problemsKey = (userId: string) => `gradeline.problems.${userId}`;

export function newEntryId(): string {
  return Crypto.randomUUID();
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function getSyncState(userId: string): Promise<SyncState> {
  const [pending, problems] = await Promise.all([
    readJson<PendingPunch[]>(queueKey(userId), []),
    readJson<string[]>(problemsKey(userId), []),
  ]);
  return { pending, problems };
}

export async function enqueue(userId: string, punches: PendingPunch[]) {
  const queue = await readJson<PendingPunch[]>(queueKey(userId), []);
  await AsyncStorage.setItem(queueKey(userId), JSON.stringify([...queue, ...punches]));
}

export async function dismissProblems(userId: string) {
  await AsyncStorage.removeItem(problemsKey(userId));
}

async function addProblem(userId: string, message: string) {
  const problems = await readJson<string[]>(problemsKey(userId), []);
  await AsyncStorage.setItem(problemsKey(userId), JSON.stringify([...problems, message].slice(-10)));
}

/** True when the request failed for lack of signal (try again later), not because it was refused. */
export function isConnectionProblem(message: string | undefined | null): boolean {
  if (!message) return false;
  return /failed to fetch|network request failed|fetch failed|networkerror|load failed|timed? ?out|jwt expired|invalid jwt|offline/i.test(
    message,
  );
}

/**
 * Gives up on a request after `ms`. With weak signal (not none) a request can
 * hang for a minute or more; the person shouldn't have to wait that long to
 * clock in. A punch that timed out is simply sent again later (safe to repeat).
 */
export function withTimeout<T>(work: PromiseLike<T>, ms = 8000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Request timed out (weak or no signal)')), ms);
    Promise.resolve(work).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

const when = (iso: string) =>
  new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });

type Outcome = 'sent' | 'retry' | { refused: string };

async function send(punch: PendingPunch): Promise<Outcome> {
  const late = Date.now() - new Date(punch.at).getTime() > LATE_MS;

  if (punch.kind === 'clock_in') {
    const { error } = await supabase.from('time_entries').insert({
      id: punch.entryId,
      client_id: punch.entryId,
      company_id: punch.companyId,
      employment_id: punch.employmentId,
      job_id: punch.jobId,
      cost_code_id: punch.costCodeId,
      equipment_id: punch.equipmentId,
      clock_in: punch.at,
      clock_in_latitude: punch.stamp?.latitude ?? null,
      clock_in_longitude: punch.stamp?.longitude ?? null,
      clock_in_accuracy_m: punch.stamp?.accuracy ?? null,
      clock_in_offline: late,
    });
    if (!error) return 'sent';
    // Already there from an earlier try whose answer got lost.
    if (error.code === '23505' && /duplicate key/i.test(error.message)) return 'sent';
    if (isConnectionProblem(error.message)) return 'retry';
    return { refused: error.message };
  }

  const changes: Record<string, unknown> = {
    clock_out: punch.at,
    status: 'submitted',
    clock_out_latitude: punch.stamp?.latitude ?? null,
    clock_out_longitude: punch.stamp?.longitude ?? null,
    clock_out_accuracy_m: punch.stamp?.accuracy ?? null,
    clock_out_offline: late,
  };
  if (punch.breakMinutes !== undefined) changes.break_minutes = punch.breakMinutes;
  if (punch.notes !== undefined) changes.notes = punch.notes.trim() || null;

  const { data, error } = await supabase
    .from('time_entries')
    .update(changes)
    .eq('id', punch.entryId)
    .eq('status', 'open')
    .select('id');
  if (error) return isConnectionProblem(error.message) ? 'retry' : { refused: error.message };
  if ((data ?? []).length > 0) return 'sent';

  // Nothing open with that id: either it was already closed (an earlier try,
  // or the foreman / office clocked them out) or it never existed.
  const check = await supabase.from('time_entries').select('id').eq('id', punch.entryId).maybeSingle();
  if (check.error) return isConnectionProblem(check.error.message) ? 'retry' : { refused: check.error.message };
  return check.data ? 'sent' : { refused: 'That shift was not found.' };
}

let running: Promise<SyncState> | null = null;

/**
 * Sends waiting punches in order. Stops at the first signal problem (later
 * punches depend on earlier ones). A refused clock-in also drops its
 * clock-out, and both are reported as one problem.
 */
export function syncPunches(userId: string): Promise<SyncState> {
  running ??= (async () => {
    try {
      // Refreshes the sign-in if it expired while offline.
      await withTimeout(supabase.auth.getSession(), 8000).catch(() => undefined);
      let queue = await readJson<PendingPunch[]>(queueKey(userId), []);
      while (queue.length > 0) {
        const punch = queue[0]!;
        const outcome = await withTimeout(send(punch), 10_000).catch((e: Error) =>
          isConnectionProblem(e.message) ? ('retry' as const) : { refused: e.message },
        );
        if (outcome === 'retry') break;
        queue = queue.slice(1);
        if (outcome !== 'sent') {
          const what = punch.kind === 'clock_in' ? `Clock-in at ${punch.labels.job.number ?? punch.labels.job.name}` : 'Clock-out';
          await addProblem(userId, `${what} (${when(punch.at)}) was not saved: ${outcome.refused}`);
          if (punch.kind === 'clock_in') queue = queue.filter((p) => p.entryId !== punch.entryId);
        }
        await AsyncStorage.setItem(queueKey(userId), JSON.stringify(queue));
      }
    } catch {
      // No signal at all (or storage trouble): leave everything for next time.
    }
    return getSyncState(userId);
  })().finally(() => {
    running = null;
  });
  return running;
}

// ---------------------------------------------------------------------------
// Cache: the last data loaded from the server, so screens work with no signal.
// ---------------------------------------------------------------------------

const cacheKey = (userId: string, name: string) => `gradeline.cache.${userId}.${name}`;

export async function saveCache(userId: string, name: string, value: unknown) {
  try {
    await AsyncStorage.setItem(cacheKey(userId, name), JSON.stringify({ savedAt: new Date().toISOString(), value }));
  } catch {
    // A full phone shouldn't stop anyone clocking in.
  }
}

export async function loadCache<T>(userId: string, name: string): Promise<{ savedAt: string; value: T } | null> {
  return readJson<{ savedAt: string; value: T } | null>(cacheKey(userId, name), null);
}
