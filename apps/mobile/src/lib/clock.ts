import { getLocationStamp } from './location';
import {
  enqueue,
  getSyncState,
  isConnectionProblem,
  loadCache,
  withTimeout,
  newEntryId,
  saveCache,
  syncPunches,
  type PendingPunch,
  type PunchLabels,
} from './offline';
import { remindersAfterClockIn, remindersAfterClockOut } from './reminders';
import { supabase } from './supabase';

/**
 * Everything the phone app reads and writes for clocking in and out.
 * Row-level security in the database limits every query to what the
 * signed-in person is allowed to see.
 */

export interface Company {
  id: string;
  short_name: string;
  color: string;
}

export interface Employment {
  id: string;
  company_id: string;
  role: 'admin' | 'office' | 'foreman' | 'field';
  crew_id: string | null;
  companies: Company | null;
}

export interface Job {
  id: string;
  company_id: string;
  number: string | null;
  name: string;
  address: string | null;
  job_type?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  geofence_radius_m?: number | null;
}

export interface CostCode {
  id: string;
  code: string;
  name: string;
  company_id?: string;
}

export interface Equipment {
  id: string;
  unit_number: string;
  name: string;
  company_id?: string;
}

export interface OpenEntry {
  id: string;
  company_id: string;
  job_id?: string;
  clock_in: string;
  jobs: { number: string | null; name: string } | null;
  cost_codes: { code: string; name: string } | null;
  equipment: { unit_number: string; name: string } | null;
}

export interface RecentEntry {
  id: string;
  clock_in: string;
  clock_out: string | null;
  status: 'open' | 'submitted' | 'approved' | 'rejected' | 'exported';
  review_note: string | null;
  jobs: { number: string | null; name: string } | null;
}

export interface ClockData {
  name: string;
  employments: Employment[];
  jobs: Job[];
  openEntry: OpenEntry | null;
  rejected: RecentEntry[];
  /** No signal: this is what the phone saved last time (savedAt), plus punches made since. */
  offline: boolean;
  savedAt: string | null;
  /** Punches saved on the phone and not sent yet. */
  pending: number;
  /** Punches the database refused. */
  problems: string[];
}

type ServerData = Omit<ClockData, 'offline' | 'savedAt' | 'pending' | 'problems'> & {
  costCodes: CostCode[];
  equipment: Equipment[];
};

const OPEN_ENTRY_FIELDS =
  'id, company_id, job_id, clock_in, jobs(number, name), cost_codes(code, name), equipment(unit_number, name)';

/**
 * Loads the home screen: who you are, where you can clock in, and whether
 * you're on the clock. Sends any waiting punches first. With no signal it
 * uses what the phone saved last time, updated with punches made since.
 */
export async function fetchClockData(userId: string): Promise<ClockData> {
  const sync = await syncPunches(userId);
  let server: ServerData | null = null;
  let savedAt: string | null = null;
  let offline = false;
  try {
    server = await withTimeout(fetchServerData(userId));
    await saveCache(userId, 'clock', server);
  } catch (error) {
    if (!isConnectionProblem(error instanceof Error ? error.message : String(error))) throw error;
    const cached = await loadCache<ServerData>(userId, 'clock');
    offline = true;
    server = cached?.value ?? null;
    savedAt = cached?.savedAt ?? null;
  }
  const base: ServerData = server ?? {
    name: '',
    employments: [],
    jobs: [],
    openEntry: null,
    rejected: [],
    costCodes: [],
    equipment: [],
  };
  return {
    name: base.name,
    employments: base.employments,
    jobs: base.jobs,
    rejected: base.rejected,
    openEntry: withPendingPunches(base.openEntry, sync.pending),
    offline,
    savedAt,
    pending: sync.pending.length,
    problems: sync.problems,
  };
}

/** What the screen should show once punches still on the phone are counted. */
function withPendingPunches(open: OpenEntry | null, pending: PendingPunch[]): OpenEntry | null {
  let current = open;
  for (const p of pending) {
    if (p.kind === 'clock_out' && current?.id === p.entryId) current = null;
    if (p.kind === 'clock_in') {
      current = {
        id: p.entryId,
        company_id: p.companyId,
        job_id: p.jobId,
        clock_in: p.at,
        jobs: p.labels.job,
        cost_codes: p.labels.costCode,
        equipment: p.labels.equipment,
      };
    }
  }
  return current;
}

function throwIfFailed(...results: { error: { message: string } | null }[]) {
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
}

async function fetchServerData(userId: string): Promise<ServerData> {
  const [profile, employmentResult] = await Promise.all([
    supabase.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
    supabase
      .from('employments')
      .select('id, company_id, role, crew_id, companies(id, short_name, color)')
      .eq('user_id', userId)
      .eq('active', true),
  ]);

  throwIfFailed(profile, employmentResult);
  const employments = (employmentResult.data ?? []) as unknown as Employment[];
  const companyIds = employments.map((e) => e.company_id);
  const employmentIds = employments.map((e) => e.id);

  const [jobResult, openResult, rejectedResult, codeResult, equipmentResult] = await Promise.all([
    supabase
      .from('jobs')
      .select('id, company_id, number, name, address, job_type, latitude, longitude, geofence_radius_m')
      .in('company_id', companyIds)
      .in('status', ['active', 'scheduled'])
      .order('number'),
    supabase
      .from('time_entries')
      .select(OPEN_ENTRY_FIELDS)
      .in('employment_id', employmentIds)
      .eq('status', 'open')
      .order('clock_in')
      .limit(1)
      .maybeSingle(),
    supabase
      .from('time_entries')
      .select('id, clock_in, clock_out, status, review_note, jobs(number, name)')
      .in('employment_id', employmentIds)
      .eq('status', 'rejected')
      .order('clock_in', { ascending: false })
      .limit(10),
    // Saved on the phone so clocking in works with no signal.
    supabase.from('cost_codes').select('id, code, name, company_id').in('company_id', companyIds).eq('active', true).order('code'),
    supabase
      .from('equipment')
      .select('id, unit_number, name, company_id')
      .in('company_id', companyIds)
      .eq('active', true)
      .order('unit_number'),
  ]);
  throwIfFailed(jobResult, openResult, rejectedResult, codeResult, equipmentResult);

  return {
    name: profile.data?.full_name ?? '',
    employments,
    jobs: (jobResult.data ?? []) as Job[],
    openEntry: (openResult.data ?? null) as unknown as OpenEntry | null,
    rejected: (rejectedResult.data ?? []) as unknown as RecentEntry[],
    costCodes: (codeResult.data ?? []) as CostCode[],
    equipment: (equipmentResult.data ?? []) as Equipment[],
  };
}

/** Shop / Yard jobs use the non-job 90-xxx codes; real jobs use the rest. */
function codesForJob(all: CostCode[], isOverhead: boolean): CostCode[] {
  const codes = all.filter((c) => c.code.startsWith('90-') === isOverhead);
  return codes.length > 0 ? codes : all;
}

export interface ClockInOptions {
  job: Job & { companies: Company | null };
  costCodes: CostCode[];
  equipment: Equipment[];
  employmentId: string | null;
  offline: boolean;
}

/** Options for clocking yourself in to one job, from the server or (no signal) the phone's saved copy. */
export async function loadClockInOptions(userId: string, jobId: string): Promise<ClockInOptions> {
  try {
    const result = await withTimeout(fetchClockInOptions(jobId));
    const { data: employment, error } = await withTimeout(
      supabase
        .from('employments')
        .select('id')
        .eq('user_id', userId)
        .eq('company_id', result.job.company_id)
        .eq('active', true)
        .maybeSingle(),
    );
    if (error) throw new Error(error.message);
    return { ...result, employmentId: employment?.id ?? null, offline: false };
  } catch (error) {
    if (!isConnectionProblem(error instanceof Error ? error.message : String(error))) throw error;
    const cached = (await loadCache<ServerData>(userId, 'clock'))?.value;
    const job = cached?.jobs.find((j) => j.id === jobId);
    if (!cached || !job) throw new Error('No signal, and this job is not saved on the phone yet.');
    const employment = cached.employments.find((e) => e.company_id === job.company_id);
    return {
      job: { ...job, companies: employment?.companies ?? null },
      costCodes: codesForJob(
        cached.costCodes.filter((c) => c.company_id === job.company_id),
        job.job_type === 'overhead',
      ),
      equipment: cached.equipment.filter((e) => e.company_id === job.company_id),
      employmentId: employment?.id ?? null,
      offline: true,
    };
  }
}

/** One job plus the cost codes and equipment someone can pick when clocking in to it. */
export async function fetchClockInOptions(jobId: string) {
  const job = await supabase
    .from('jobs')
    .select('id, company_id, number, name, address, job_type, latitude, longitude, geofence_radius_m, companies(id, short_name, color)')
    .eq('id', jobId)
    .single();
  if (job.error) throw new Error(job.error.message);

  const [costCodes, equipment] = await Promise.all([
    supabase
      .from('cost_codes')
      .select('id, code, name')
      .eq('company_id', job.data.company_id)
      .eq('active', true)
      .order('code'),
    supabase
      .from('equipment')
      .select('id, unit_number, name')
      .eq('company_id', job.data.company_id)
      .eq('active', true)
      .order('unit_number'),
  ]);

  throwIfFailed(costCodes, equipment);
  return {
    job: job.data as unknown as Job & { companies: Company | null },
    costCodes: codesForJob((costCodes.data ?? []) as CostCode[], job.data.job_type === 'overhead'),
    equipment: (equipment.data ?? []) as Equipment[],
  };
}

/** The person's open entry, if they're on the clock. */
export async function fetchOpenEntry(employmentIds: string[]) {
  const { data } = await supabase
    .from('time_entries')
    .select(OPEN_ENTRY_FIELDS)
    .in('employment_id', employmentIds)
    .eq('status', 'open')
    .limit(1)
    .maybeSingle();
  return (data ?? null) as unknown as OpenEntry | null;
}

/** Turns a database error into something a field employee can act on. */
export function friendlyError(message: string): string {
  if (message.includes('already clocked in')) return 'You are already on the clock. Clock out first.';
  if (message.includes('break_minutes')) return 'The break is longer than the time worked. Pick a shorter break.';
  if (message.includes('Failed to fetch') || message.includes('Network request failed')) {
    return 'No connection. Check your signal and try again.';
  }
  return message;
}

export interface PunchResult {
  /** Refused by the database (not a signal problem). */
  error: string | null;
  /** Saved on the phone, waiting for signal. */
  waiting: boolean;
}

async function saveAndSend(userId: string, punches: PendingPunch[]): Promise<PunchResult> {
  await enqueue(userId, punches);
  const before = (await getSyncState(userId)).problems.length;
  const state = await syncPunches(userId);
  const ids = new Set(punches.map((p) => p.entryId));
  const newProblems = state.problems.slice(before);
  return {
    error: newProblems.length ? newProblems.map(friendlyError).join('\n') : null,
    waiting: state.pending.some((p) => ids.has(p.entryId)),
  };
}

/**
 * Clocks in, using the phone's time. If `switchFrom` is given, that entry is
 * clocked out at the same moment first, so switching jobs or tasks mid-day
 * leaves no gap. Works with no signal (saved on the phone, sent later).
 */
export async function clockIn(options: {
  userId: string;
  companyId: string;
  employmentId: string;
  job: Job;
  costCode: CostCode | null;
  equipment: Equipment | null;
  switchFrom: string | null;
  labels: Omit<PunchLabels, 'job' | 'costCode' | 'equipment'>;
}): Promise<PunchResult> {
  const stamp = await getLocationStamp();
  const at = new Date().toISOString();
  const entryId = newEntryId();
  const punches: PendingPunch[] = [];
  if (options.switchFrom) punches.push({ kind: 'clock_out', entryId: options.switchFrom, at, stamp });
  punches.push({
    kind: 'clock_in',
    entryId,
    at,
    companyId: options.companyId,
    employmentId: options.employmentId,
    jobId: options.job.id,
    costCodeId: options.costCode?.id ?? null,
    equipmentId: options.equipment?.id ?? null,
    stamp,
    labels: {
      ...options.labels,
      job: { number: options.job.number, name: options.job.name },
      costCode: options.costCode ? { code: options.costCode.code, name: options.costCode.name } : null,
      equipment: options.equipment ? { unit_number: options.equipment.unit_number, name: options.equipment.name } : null,
    },
  });
  const result = await saveAndSend(options.userId, punches);
  if (!result.error) await remindersAfterClockIn(at, options.job);
  return result;
}

/** Clocks out and sends the time to the office for approval. Works with no signal. */
export async function clockOut(options: {
  userId: string;
  entryId: string;
  breakMinutes: number;
  notes: string;
}): Promise<PunchResult> {
  const stamp = await getLocationStamp();
  const result = await saveAndSend(options.userId, [
    {
      kind: 'clock_out',
      entryId: options.entryId,
      at: new Date().toISOString(),
      breakMinutes: options.breakMinutes,
      notes: options.notes,
      stamp,
    },
  ]);
  if (!result.error) await remindersAfterClockOut();
  return result;
}
