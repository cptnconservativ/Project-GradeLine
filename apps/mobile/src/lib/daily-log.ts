import {
  addDays,
  fetchJobWeather,
  localDate,
  weatherSummary,
  WeatherError,
  zonedTimeToUtc,
  type WeatherSnapshot,
} from '@gradeline/core';
import * as Crypto from 'expo-crypto';
import type { Employment, Job } from './clock';
import { SUPERVISOR_ROLES } from './crew';
import { supabase } from './supabase';

/**
 * Daily logs on the phone: one per person per job per day.
 *
 * Anyone can write their own. A foreman, office person or admin also picks
 * who was on the crew. Notes, at least one photo and at least one person are
 * required to submit; the database checks this too (daily_logs_check_complete),
 * so the rules hold even if the app is out of date.
 *
 * Weather comes from the National Weather Service at the JOB's map location,
 * never the phone's.
 */

const BUCKET = 'daily-log-photos';

interface CompanyRow {
  id: string;
  short_name: string;
  color: string;
  time_zone: string;
}

type MyEmployment = Omit<Employment, 'companies'> & { companies: CompanyRow | null };

export interface LogJobChoice {
  job: Job;
  company: CompanyRow;
  /** You were on the clock at this job on the day. */
  workedThere: boolean;
  /** Your log for the day, if you've started one. */
  status: 'none' | 'draft' | 'submitted';
}

async function myEmployments(userId: string): Promise<MyEmployment[]> {
  const { data, error } = await supabase
    .from('employments')
    .select('id, company_id, role, crew_id, companies(id, short_name, color, time_zone)')
    .eq('user_id', userId)
    .eq('active', true);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as MyEmployment[];
}

/** Today's date at each company ("YYYY-MM-DD"), or yesterday's with daysBack = 1. */
export function logDate(timeZone: string, daysBack = 0): string {
  return addDays(localDate(new Date(), timeZone), -daysBack);
}

/** The start and end of a local day, as UTC times for querying punches. */
function dayRange(date: string, timeZone: string) {
  return { from: zonedTimeToUtc(`${date}T00:00`, timeZone), to: zonedTimeToUtc(`${addDays(date, 1)}T00:00`, timeZone) };
}

/**
 * Jobs you can write a log for, for today (daysBack 0) or yesterday (1).
 * Jobs you clocked in on that day come first.
 */
export async function fetchLogJobChoices(userId: string, daysBack: number): Promise<LogJobChoice[]> {
  const employments = await myEmployments(userId);
  if (employments.length === 0) return [];
  const companyIds = employments.map((e) => e.company_id);
  const [jobs, logs] = await Promise.all([
    supabase
      .from('jobs')
      .select('id, company_id, number, name, address, job_type, latitude, longitude')
      .in('company_id', companyIds)
      .in('status', ['active', 'scheduled'])
      .order('number'),
    supabase
      .from('daily_logs')
      .select('job_id, log_date, submitted_at')
      .in(
        'author_employment_id',
        employments.map((e) => e.id),
      )
      .gte('log_date', addDays(localDate(new Date(), 'UTC'), -3)),
  ]);
  if (jobs.error) throw new Error(jobs.error.message);

  // Punches on the day, per company (each company has its own time zone).
  const worked = new Set<string>();
  for (const e of employments) {
    const tz = e.companies?.time_zone ?? 'America/Chicago';
    const { from, to } = dayRange(logDate(tz, daysBack), tz);
    const { data } = await supabase
      .from('time_entries')
      .select('job_id')
      .eq('employment_id', e.id)
      .gte('clock_in', from)
      .lt('clock_in', to);
    for (const row of (data ?? []) as { job_id: string }[]) worked.add(row.job_id);
  }

  const logRows = (logs.data ?? []) as { job_id: string; log_date: string; submitted_at: string | null }[];
  const choices: LogJobChoice[] = [];
  for (const job of (jobs.data ?? []) as Job[]) {
    const company = employments.find((e) => e.company_id === job.company_id)?.companies;
    if (!company) continue;
    const date = logDate(company.time_zone, daysBack);
    const log = logRows.find((l) => l.job_id === job.id && l.log_date === date);
    choices.push({
      job,
      company,
      workedThere: worked.has(job.id),
      status: !log ? 'none' : log.submitted_at ? 'submitted' : 'draft',
    });
  }
  return choices.sort((a, b) => Number(b.workedThere) - Number(a.workedThere));
}

export interface LogPerson {
  employmentId: string;
  name: string;
  detail: string | null;
  isMe: boolean;
  /** Clocked in on this job that day. */
  workedThere: boolean;
  /** On the writer's crew. */
  myCrew: boolean;
}

export interface SavedPhoto {
  id: string;
  storagePath: string;
  /** Short-lived link to show it. */
  url: string | null;
}

export interface DailyLogForm {
  logId: string | null;
  submittedAt: string | null;
  notes: string;
  delays: string;
  visitors: string;
  deliveries: string;
  safetyIncidents: string;
  weather: WeatherSnapshot | null;
  weatherError: string | null;
  people: string[];
  photos: SavedPhoto[];
}

export interface DailyLogSetup {
  job: Job;
  company: CompanyRow;
  employmentId: string;
  date: string;
  /** Foremen and up pick the crew; everyone else is on their own log. */
  canPickCrew: boolean;
  people: LogPerson[];
  form: DailyLogForm;
}

interface LogRow {
  id: string;
  notes: string;
  delays: string | null;
  visitors: string | null;
  deliveries: string | null;
  safety_incidents: string | null;
  weather: WeatherSnapshot | null;
  weather_error: string | null;
  submitted_at: string | null;
  daily_log_people: { employment_id: string }[];
  daily_log_photos: { id: string; storage_path: string; created_at: string }[];
}

interface PersonRow {
  id: string;
  user_id: string;
  role: string;
  labor_class: string | null;
  crew_id: string | null;
  profiles: { full_name: string } | null;
}

/** Everything the log screen needs for one job and day. */
export async function fetchDailyLog(userId: string, jobId: string, daysBack: number): Promise<DailyLogSetup> {
  const employments = await myEmployments(userId);
  const { data: jobRow, error: jobError } = await supabase
    .from('jobs')
    .select('id, company_id, number, name, address, job_type, latitude, longitude')
    .eq('id', jobId)
    .maybeSingle();
  if (jobError) throw new Error(jobError.message);
  const job = jobRow as Job | null;
  const me = employments.find((e) => e.company_id === job?.company_id);
  if (!job || !me?.companies) throw new Error("This job isn't at a company you work for.");
  const company = me.companies;
  const date = logDate(company.time_zone, daysBack);
  const canPickCrew = SUPERVISOR_ROLES.includes(me.role);
  const { from, to } = dayRange(date, company.time_zone);

  const [logResult, peopleResult, punchResult] = await Promise.all([
    supabase
      .from('daily_logs')
      .select(
        'id, notes, delays, visitors, deliveries, safety_incidents, weather, weather_error, submitted_at, daily_log_people(employment_id), daily_log_photos(id, storage_path, created_at)',
      )
      .eq('job_id', jobId)
      .eq('log_date', date)
      .eq('author_employment_id', me.id)
      .maybeSingle(),
    canPickCrew
      ? supabase
          .from('employments')
          .select('id, user_id, role, labor_class, crew_id, profiles(full_name)')
          .eq('company_id', company.id)
          .eq('active', true)
      : supabase
          .from('employments')
          .select('id, user_id, role, labor_class, crew_id, profiles(full_name)')
          .eq('id', me.id),
    supabase.from('time_entries').select('employment_id').eq('job_id', jobId).gte('clock_in', from).lt('clock_in', to),
  ]);
  if (logResult.error) throw new Error(logResult.error.message);
  if (peopleResult.error) throw new Error(peopleResult.error.message);

  const onJob = new Set(((punchResult.data ?? []) as { employment_id: string }[]).map((p) => p.employment_id));
  const people: LogPerson[] = ((peopleResult.data ?? []) as unknown as PersonRow[]).map((p) => ({
    employmentId: p.id,
    name: p.profiles?.full_name ?? 'Unknown',
    detail: p.labor_class,
    isMe: p.id === me.id,
    workedThere: onJob.has(p.id),
    myCrew: !!me.crew_id && p.crew_id === me.crew_id,
  }));
  // Me, then who worked the job that day, then my crew, then everyone else.
  const rank = (p: LogPerson) => (p.isMe ? 0 : p.workedThere ? 1 : p.myCrew ? 2 : 3);
  people.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));

  const log = logResult.data as unknown as LogRow | null;
  const form: DailyLogForm = log
    ? {
        logId: log.id,
        submittedAt: log.submitted_at,
        notes: log.notes,
        delays: log.delays ?? '',
        visitors: log.visitors ?? '',
        deliveries: log.deliveries ?? '',
        safetyIncidents: log.safety_incidents ?? '',
        weather: log.weather,
        weatherError: log.weather_error,
        people: log.daily_log_people.map((p) => p.employment_id),
        photos: await withPhotoLinks(
          [...log.daily_log_photos].sort((a, b) => a.created_at.localeCompare(b.created_at)),
        ),
      }
    : {
        logId: null,
        submittedAt: null,
        notes: '',
        delays: '',
        visitors: '',
        deliveries: '',
        safetyIncidents: '',
        weather: null,
        weatherError: null,
        // A new log starts with me plus whoever was on the clock at this job that day.
        people: canPickCrew ? people.filter((p) => p.isMe || p.workedThere).map((p) => p.employmentId) : [me.id],
        photos: [],
      };

  return { job, company, employmentId: me.id, date, canPickCrew, people, form };
}

async function withPhotoLinks(rows: { id: string; storage_path: string }[]): Promise<SavedPhoto[]> {
  if (rows.length === 0) return [];
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(
    rows.map((r) => r.storage_path),
    60 * 60,
  );
  return rows.map((r) => ({
    id: r.id,
    storagePath: r.storage_path,
    url: data?.find((d) => d.path === r.storage_path)?.signedUrl ?? null,
  }));
}

/** Weather at the job site, or a plain reason it isn't available. */
export async function lookUpWeather(
  job: Job,
  date: string,
): Promise<{ weather: WeatherSnapshot | null; error: string | null }> {
  if (job.latitude == null || job.longitude == null) {
    return { weather: null, error: "This job has no map location yet, so weather can't be looked up. The office can add it." };
  }
  try {
    return { weather: await fetchJobWeather(job.latitude, job.longitude, date), error: null };
  } catch (e) {
    return { weather: null, error: e instanceof WeatherError ? e.message : "Couldn't get the weather. Try again." };
  }
}

/** A photo taken or picked on this phone, not sent yet. */
export interface NewPhoto {
  key: string;
  uri: string;
  mimeType: string;
}

export interface SaveInput {
  setup: DailyLogSetup;
  form: DailyLogForm;
  newPhotos: NewPhoto[];
  /** Saved photos the person removed. */
  removedPhotoIds: string[];
  /** Called as each new photo finishes sending, so a retry doesn't send it twice. */
  onPhotoSent: (key: string, saved: SavedPhoto) => void;
  /** Called once the log exists, so a retry updates it instead of starting another. */
  onLogCreated: (logId: string) => void;
}

/** What's missing before it can be submitted, in the database's words. */
export function missingItem(form: DailyLogForm, newPhotoCount: number): string | null {
  if (!form.notes.trim()) return 'Write some notes before submitting the daily log.';
  if (form.photos.length + newPhotoCount === 0) return 'Add at least one photo before submitting the daily log.';
  if (form.people.length === 0) return 'Pick who was on the crew before submitting the daily log.';
  return null;
}

const blankToNull = (s: string) => (s.trim() ? s.trim() : null);

function check(result: { error: { message: string } | null }) {
  if (result.error) throw new Error(result.error.message);
}

/**
 * Saves and submits the log: the log itself, who was there, the photos, then
 * marks it submitted. Each step can be retried safely.
 */
export async function submitDailyLog(input: SaveInput): Promise<void> {
  const { setup, form, newPhotos, removedPhotoIds } = input;
  const fields = {
    notes: form.notes.trim(),
    delays: blankToNull(form.delays),
    visitors: blankToNull(form.visitors),
    deliveries: blankToNull(form.deliveries),
    safety_incidents: blankToNull(form.safetyIncidents),
    weather: form.weather,
    weather_summary: form.weather ? weatherSummary(form.weather) : null,
    weather_error: form.weather ? null : form.weatherError,
  };

  // 1. The log (starts as a draft; photos need it to exist).
  let logId = form.logId;
  if (!logId) {
    const { data, error } = await supabase
      .from('daily_logs')
      .insert({
        company_id: setup.company.id,
        job_id: setup.job.id,
        log_date: setup.date,
        author_employment_id: setup.employmentId,
        ...fields,
      })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    logId = (data as { id: string }).id;
    input.onLogCreated(logId);
  } else {
    check(await supabase.from('daily_logs').update(fields).eq('id', logId));
  }

  // 2. Who was there: add the new ones first so a submitted log never has nobody.
  const { data: current } = await supabase.from('daily_log_people').select('employment_id').eq('log_id', logId);
  const had = new Set(((current ?? []) as { employment_id: string }[]).map((p) => p.employment_id));
  const add = form.people.filter((id) => !had.has(id));
  if (add.length > 0) {
    check(
      await supabase
        .from('daily_log_people')
        .insert(add.map((employment_id) => ({ log_id: logId, company_id: setup.company.id, employment_id }))),
    );
  }
  const remove = [...had].filter((id) => !form.people.includes(id));
  if (remove.length > 0) {
    check(await supabase.from('daily_log_people').delete().eq('log_id', logId).in('employment_id', remove));
  }

  // 3. New photos, then removed ones (same reason).
  for (const photo of newPhotos) {
    const ext = photo.mimeType === 'image/png' ? 'png' : 'jpg';
    const path = `${setup.company.id}/${logId}/${Crypto.randomUUID()}.${ext}`;
    const body = await (await fetch(photo.uri)).arrayBuffer();
    const upload = await supabase.storage.from(BUCKET).upload(path, body, { contentType: photo.mimeType });
    if (upload.error) throw new Error(`A photo didn't send: ${upload.error.message}`);
    const { data, error } = await supabase
      .from('daily_log_photos')
      .insert({ log_id: logId, company_id: setup.company.id, storage_path: path })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    input.onPhotoSent(photo.key, { id: (data as { id: string }).id, storagePath: path, url: photo.uri });
  }
  for (const id of removedPhotoIds) {
    const photo = form.photos.find((p) => p.id === id);
    check(await supabase.from('daily_log_photos').delete().eq('id', id));
    if (photo) await supabase.storage.from(BUCKET).remove([photo.storagePath]);
  }

  // 4. Submit. The database checks notes, a photo and a person again.
  if (!form.submittedAt) {
    check(await supabase.from('daily_logs').update({ submitted_at: new Date().toISOString() }).eq('id', logId));
  }
}
