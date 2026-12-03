import { getLocationStamp } from './location';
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
}

export interface CostCode {
  id: string;
  code: string;
  name: string;
}

export interface Equipment {
  id: string;
  unit_number: string;
  name: string;
}

export interface OpenEntry {
  id: string;
  company_id: string;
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
}

const OPEN_ENTRY_FIELDS =
  'id, company_id, clock_in, jobs(number, name), cost_codes(code, name), equipment(unit_number, name)';

/** Loads the home screen: who you are, where you can clock in, and whether you're on the clock. */
export async function fetchClockData(userId: string): Promise<ClockData> {
  const [profile, employmentResult] = await Promise.all([
    supabase.from('profiles').select('full_name').eq('id', userId).maybeSingle(),
    supabase
      .from('employments')
      .select('id, company_id, role, crew_id, companies(id, short_name, color)')
      .eq('user_id', userId)
      .eq('active', true),
  ]);

  const employments = (employmentResult.data ?? []) as unknown as Employment[];
  const companyIds = employments.map((e) => e.company_id);
  const employmentIds = employments.map((e) => e.id);

  const [jobResult, openResult, rejectedResult] = await Promise.all([
    supabase
      .from('jobs')
      .select('id, company_id, number, name, address')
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
  ]);

  return {
    name: profile.data?.full_name ?? '',
    employments,
    jobs: (jobResult.data ?? []) as Job[],
    openEntry: (openResult.data ?? null) as unknown as OpenEntry | null,
    rejected: (rejectedResult.data ?? []) as unknown as RecentEntry[],
  };
}

/** One job plus the cost codes and equipment someone can pick when clocking in to it. */
export async function fetchClockInOptions(jobId: string) {
  const job = await supabase
    .from('jobs')
    .select('id, company_id, number, name, address, job_type, companies(id, short_name, color)')
    .eq('id', jobId)
    .single();
  if (job.error) throw job.error;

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

  // Shop / Yard jobs use the non-job 90-xxx codes; real jobs use the rest.
  const isOverhead = job.data.job_type === 'overhead';
  const codes = ((costCodes.data ?? []) as CostCode[]).filter(
    (c) => c.code.startsWith('90-') === isOverhead,
  );

  return {
    job: job.data as unknown as Job & { companies: Company | null },
    costCodes: codes.length > 0 ? codes : ((costCodes.data ?? []) as CostCode[]),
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

/**
 * Clocks in. If `switchFrom` is given, that entry is clocked out at the same
 * moment first, so switching jobs or tasks mid-day leaves no gap.
 */
export async function clockIn(options: {
  companyId: string;
  employmentId: string;
  jobId: string;
  costCodeId: string | null;
  equipmentId: string | null;
  switchFrom: string | null;
}): Promise<string | null> {
  const stamp = await getLocationStamp();
  const now = new Date().toISOString();

  if (options.switchFrom) {
    const { error } = await supabase
      .from('time_entries')
      .update({
        clock_out: now,
        status: 'submitted',
        clock_out_latitude: stamp?.latitude ?? null,
        clock_out_longitude: stamp?.longitude ?? null,
        clock_out_accuracy_m: stamp?.accuracy ?? null,
      })
      .eq('id', options.switchFrom);
    if (error) return friendlyError(error.message);
  }

  const { error } = await supabase.from('time_entries').insert({
    company_id: options.companyId,
    employment_id: options.employmentId,
    job_id: options.jobId,
    cost_code_id: options.costCodeId,
    equipment_id: options.equipmentId,
    clock_in: now,
    clock_in_latitude: stamp?.latitude ?? null,
    clock_in_longitude: stamp?.longitude ?? null,
    clock_in_accuracy_m: stamp?.accuracy ?? null,
  });
  if (error) {
    const reason = friendlyError(error.message);
    return options.switchFrom ? `You were clocked out, but clocking in failed: ${reason}` : reason;
  }
  return null;
}

/** Clocks out and sends the time to the office for approval. */
export async function clockOut(options: {
  entryId: string;
  breakMinutes: number;
  notes: string;
}): Promise<string | null> {
  const stamp = await getLocationStamp();
  const { error } = await supabase
    .from('time_entries')
    .update({
      clock_out: new Date().toISOString(),
      status: 'submitted',
      break_minutes: options.breakMinutes,
      notes: options.notes.trim() || null,
      clock_out_latitude: stamp?.latitude ?? null,
      clock_out_longitude: stamp?.longitude ?? null,
      clock_out_accuracy_m: stamp?.accuracy ?? null,
    })
    .eq('id', options.entryId);
  return error ? friendlyError(error.message) : null;
}
