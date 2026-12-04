import type { Company, Employment } from './clock';
import { getLocationStamp } from './location';
import { supabase } from './supabase';

/**
 * Foreman crew clock-in: everything the crew screens read and write.
 * The database does the work (crew_clock_in / crew_clock_out), one person at
 * a time, so one problem never stops the rest of the crew. Row-level security
 * limits it to foremen and office staff of the job's company.
 */

export const SUPERVISOR_ROLES: Employment['role'][] = ['admin', 'office', 'foreman'];

export function canRunCrew(employments: Employment[]) {
  return employments.some((e) => SUPERVISOR_ROLES.includes(e.role));
}

export interface CrewMember {
  employmentId: string;
  userId: string;
  name: string;
  laborClass: string | null;
  crewId: string | null;
  crewName: string | null;
  isMe: boolean;
  /** Set when this person is on the clock at this company. */
  open: {
    clockIn: string;
    job: string;
    task: string | null;
  } | null;
}

export interface CrewData {
  companies: Company[];
  company: Company;
  myCrewId: string | null;
  members: CrewMember[];
}

interface EmploymentRow {
  id: string;
  user_id: string;
  labor_class: string | null;
  crew_id: string | null;
  crews: { name: string } | null;
  profiles: { full_name: string } | null;
}

interface OpenRow {
  employment_id: string;
  clock_in: string;
  jobs: { number: string | null; name: string } | null;
  cost_codes: { code: string; name: string } | null;
}

/**
 * Everyone at one company the signed-in foreman can clock in, with who is on
 * the clock right now. Their own crew comes first.
 */
export async function fetchCrewData(userId: string, companyId?: string): Promise<CrewData | null> {
  const { data: mine } = await supabase
    .from('employments')
    .select('id, company_id, role, crew_id, companies(id, short_name, color)')
    .eq('user_id', userId)
    .eq('active', true);
  const supervised = ((mine ?? []) as unknown as Employment[]).filter((e) => SUPERVISOR_ROLES.includes(e.role));
  if (supervised.length === 0) return null;

  const current = supervised.find((e) => e.company_id === companyId) ?? supervised[0]!;
  const [people, open] = await Promise.all([
    supabase
      .from('employments')
      .select('id, user_id, labor_class, crew_id, crews(name), profiles(full_name)')
      .eq('company_id', current.company_id)
      .eq('active', true)
      .in('role', ['field', 'foreman']),
    supabase
      .from('time_entries')
      .select('employment_id, clock_in, jobs(number, name), cost_codes(code, name)')
      .eq('company_id', current.company_id)
      .eq('status', 'open'),
  ]);

  const rows = (people.data ?? []) as unknown as EmploymentRow[];
  const openBy = new Map(((open.data ?? []) as unknown as OpenRow[]).map((o) => [o.employment_id, o]));
  const members: CrewMember[] = rows.map((r) => {
    const o = openBy.get(r.id);
    return {
      employmentId: r.id,
      userId: r.user_id,
      name: r.profiles?.full_name ?? 'Unknown',
      laborClass: r.labor_class,
      crewId: r.crew_id,
      crewName: r.crews?.name ?? null,
      isMe: r.user_id === userId,
      open: o
        ? {
            clockIn: o.clock_in,
            job: `${o.jobs?.number ?? ''} ${o.jobs?.name ?? ''}`.trim(),
            task: o.cost_codes ? `${o.cost_codes.name} (${o.cost_codes.code})` : null,
          }
        : null,
    };
  });

  // Me first, then my crew, then everyone else; alphabetical within each.
  const rank = (m: CrewMember) => (m.isMe ? 0 : current.crew_id && m.crewId === current.crew_id ? 1 : 2);
  members.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

  return {
    companies: supervised.map((e) => e.companies).filter((c): c is Company => Boolean(c)),
    company: current.companies!,
    myCrewId: current.crew_id,
    members,
  };
}

export interface CrewResult {
  employmentId: string;
  ok: boolean;
  message: string | null;
}

/** Turns a database message about one crew member into plain words. */
export function crewProblem(message: string | null): string {
  const m = message ?? '';
  if (m.includes('already clocked in')) return 'already on the clock (maybe for the other company)';
  if (m.includes('Not an active employee')) return 'not an active employee of this company';
  if (m.includes('Not on the clock')) return 'not on the clock';
  if (m.includes('break_minutes')) return 'the break is longer than their time on the clock';
  if (m.includes('clock_out') && m.includes('check')) return 'they only just clocked in; try again in a minute';
  if (m.includes('Only foremen')) return 'only foremen and office staff can do this';
  return m || 'unknown problem';
}

function friendlyCall(message: string) {
  if (message.includes('Failed to fetch') || message.includes('Network request failed')) {
    return 'No connection. Check your signal and try again.';
  }
  return crewProblem(message);
}

/**
 * The phone's location is only taken when the foreman is on the clock himself
 * (or clocking himself in/out with the crew): GradeLine never records anyone's
 * location while they are off the clock.
 */
async function stampIf(allowed: boolean) {
  return allowed ? await getLocationStamp() : null;
}

/** Clocks people in to a job and task. People already on the clock are moved (switched) with no gap. */
export async function crewClockIn(options: {
  employmentIds: string[];
  jobId: string;
  costCodeId: string | null;
  takeLocation: boolean;
}): Promise<{ error: string } | { results: CrewResult[] }> {
  const stamp = await stampIf(options.takeLocation);
  const { data, error } = await supabase.rpc('crew_clock_in', {
    p_employment_ids: options.employmentIds,
    p_job_id: options.jobId,
    p_cost_code_id: options.costCodeId,
    p_latitude: stamp?.latitude ?? null,
    p_longitude: stamp?.longitude ?? null,
    p_accuracy_m: stamp?.accuracy ?? null,
    p_switch: true,
  });
  if (error) return { error: friendlyCall(error.message) };
  return { results: toResults(data) };
}

/** Clocks people out with the same unpaid break and note; the time goes to the office. */
export async function crewClockOut(options: {
  employmentIds: string[];
  breakMinutes: number;
  note: string;
  takeLocation: boolean;
}): Promise<{ error: string } | { results: CrewResult[] }> {
  const stamp = await stampIf(options.takeLocation);
  const { data, error } = await supabase.rpc('crew_clock_out', {
    p_employment_ids: options.employmentIds,
    p_break_minutes: options.breakMinutes,
    p_note: options.note.trim() || null,
    p_latitude: stamp?.latitude ?? null,
    p_longitude: stamp?.longitude ?? null,
    p_accuracy_m: stamp?.accuracy ?? null,
  });
  if (error) return { error: friendlyCall(error.message) };
  return { results: toResults(data) };
}

function toResults(data: unknown): CrewResult[] {
  return ((data ?? []) as { employment_id: string; ok: boolean; message: string | null }[]).map((r) => ({
    employmentId: r.employment_id,
    ok: r.ok,
    message: r.message,
  }));
}

/** "3 clocked in." plus one line per person who couldn't be, by name. */
export function summarize(results: CrewResult[], names: Map<string, string>, done: string) {
  const good = results.filter((r) => r.ok).length;
  const bad = results.filter((r) => !r.ok);
  const lines = [`${good} ${good === 1 ? 'person' : 'people'} ${done}.`];
  for (const r of bad) lines.push(`${names.get(r.employmentId) ?? 'Someone'}: ${crewProblem(r.message)}`);
  return { title: bad.length === 0 ? 'Done' : `${bad.length} not done`, message: lines.join('\n') };
}

export interface CrewSelection {
  names: Map<string, string>;
  /** Whether the foreman's own location may be taken (see stampIf). */
  foremanOnClock: boolean;
}

/** Names of the picked people, and whether the foreman is (or will be) on the clock. */
export async function fetchCrewSelection(userId: string, employmentIds: string[]): Promise<CrewSelection> {
  const [picked, mine] = await Promise.all([
    supabase.from('employments').select('id, user_id, profiles(full_name)').in('id', employmentIds),
    supabase.from('employments').select('id').eq('user_id', userId).eq('active', true),
  ]);
  const rows = (picked.data ?? []) as unknown as { id: string; user_id: string; profiles: { full_name: string } | null }[];
  const myIds = (mine.data ?? []).map((e) => e.id as string);
  const { count } = await supabase
    .from('time_entries')
    .select('id', { count: 'exact', head: true })
    .in('employment_id', myIds)
    .eq('status', 'open');
  return {
    names: new Map(rows.map((r) => [r.id, r.profiles?.full_name ?? 'Unknown'])),
    foremanOnClock: rows.some((r) => r.user_id === userId) || (count ?? 0) > 0,
  };
}
