import { addDays, buildSchedule, localDate, normalizeName, type ItemRow, type LinkRow } from '@gradeline/core';
import { isConnectionProblem, loadCache, saveCache, withTimeout } from './offline';
import { supabase } from './supabase';

/**
 * The phone's schedule: the next three weeks of work on every job you can
 * see, worked out with the same critical-path math as the office web app
 * (@gradeline/core). Saved on the phone so it still opens with no signal.
 */

export interface DayItem {
  key: string;
  jobId: string;
  jobLabel: string;
  company: { short_name: string; color: string };
  title: string;
  crew: string | null;
  critical: boolean;
  status: 'not_started' | 'in_progress' | 'done';
  /** "Day 2 of 5" */
  dayOf: string | null;
  mine: boolean;
}

export interface ScheduleDay {
  date: string;
  isToday: boolean;
  items: DayItem[];
}

export interface PhoneSchedule {
  days: ScheduleDay[];
  myCrews: string[];
  offline: boolean;
  savedAt: string | null;
}

type StoredItem = Omit<DayItem, 'mine'>;

interface Stored {
  days: { date: string; items: StoredItem[] }[];
  myCrews: string[];
}

const STATUSES = ['active', 'scheduled', 'bidding', 'on_hold'];

async function fetchFromServer(userId: string, today: string): Promise<Stored> {
  const days: Stored['days'] = Array.from({ length: 21 }, (_, i) => ({ date: addDays(today, i), items: [] }));
  const [jobsResult, employmentsResult] = await Promise.all([
    supabase
      .from('jobs')
      .select(
        'id, company_id, number, name, work_days, schedule_start, finish_by, baseline_saved_at, companies(name, short_name, color, time_zone, work_days), schedule_items!inner(id)',
      )
      .in('status', STATUSES),
    supabase.from('employments').select('crews(name)').eq('user_id', userId).eq('active', true),
  ]);
  if (jobsResult.error) throw new Error(jobsResult.error.message);
  const jobs = (jobsResult.data ?? []) as unknown as {
    id: string;
    company_id: string;
    number: string | null;
    name: string;
    work_days: number | null;
    schedule_start: string | null;
    finish_by: string | null;
    baseline_saved_at: string | null;
    companies: { name: string; short_name: string; color: string; time_zone: string; work_days: number };
  }[];
  const myCrews = ((employmentsResult.data ?? []) as unknown as { crews: { name: string } | null }[])
    .map((e) => e.crews?.name)
    .filter((n): n is string => !!n);
  if (jobs.length === 0) return { days, myCrews };

  const jobIds = jobs.map((j) => j.id);
  const companyIds = [...new Set(jobs.map((j) => j.company_id))];
  const [items, links, holidays, lostDays] = await Promise.all([
    supabase
      .from('schedule_items')
      .select(
        'id, job_id, title, phase, assigned_to, start_date, end_date, duration_days, optimistic_days, pessimistic_days, percent_complete, actual_start, actual_finish, baseline_start, baseline_finish, sort_order, notes, source, created_at',
      )
      .in('job_id', jobIds)
      .order('sort_order')
      .order('created_at'),
    supabase.from('schedule_links').select('id, job_id, predecessor_id, successor_id, link_type, lag_days').in('job_id', jobIds),
    supabase.from('company_holidays').select('company_id, day, name').in('company_id', companyIds),
    supabase.from('job_lost_days').select('id, job_id, day, reason').in('job_id', jobIds),
  ]);
  const failed = [items, links, holidays, lostDays].find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);

  const itemRows = (items.data ?? []) as (ItemRow & { job_id: string })[];
  const linkRows = (links.data ?? []) as (LinkRow & { job_id: string })[];
  const holidayRows = (holidays.data ?? []) as { company_id: string; day: string; name: string }[];
  const lostRows = (lostDays.data ?? []) as { id: string; job_id: string; day: string; reason: string }[];

  for (const j of jobs) {
    const schedule = buildSchedule({
      job: {
        id: j.id,
        companyId: j.company_id,
        number: j.number,
        name: j.name,
        workDaysMask: j.work_days,
        companyWorkDaysMask: j.companies.work_days,
        scheduleStart: j.schedule_start,
        finishBy: j.finish_by,
        baselineSavedAt: j.baseline_saved_at,
        timeZone: j.companies.time_zone,
        company: { name: j.companies.name, short_name: j.companies.short_name, color: j.companies.color },
      },
      items: itemRows.filter((i) => i.job_id === j.id),
      links: linkRows.filter((l) => l.job_id === j.id),
      holidays: holidayRows.filter((h) => h.company_id === j.company_id),
      lostDays: lostRows.filter((l) => l.job_id === j.id),
      crash: new Map(),
      canSeeCosts: false,
    });
    const { calendar } = schedule;
    const jobLabel = `${j.number ?? ''} ${j.name}`.trim();
    for (const a of schedule.activities) {
      if (a.status === 'done') continue;
      for (const d of days) {
        const on = d.date >= a.start && d.date <= a.finish && (a.duration > 0 ? calendar.isWorkDay(d.date) : d.date === a.start);
        if (!on) continue;
        d.items.push({
          key: `${a.id}:${d.date}`,
          jobId: j.id,
          jobLabel,
          company: schedule.job.company,
          title: a.title,
          crew: a.assignedTo,
          critical: a.critical,
          status: a.status,
          dayOf: a.duration === 0 ? 'Milestone' : a.duration > 1 ? `Day ${calendar.workDaysBetween(a.start, d.date)} of ${a.duration}` : null,
        });
      }
    }
  }
  return { days, myCrews };
}

function withMine(stored: Stored, today: string): ScheduleDay[] {
  const mine = new Set(stored.myCrews.map(normalizeName));
  return stored.days
    .filter((d) => d.date >= today)
    .map((d) => ({
      date: d.date,
      isToday: d.date === today,
      items: d.items
        .map((i) => ({ ...i, mine: !!i.crew && mine.has(normalizeName(i.crew)) }))
        .sort((x, y) => Number(y.mine) - Number(x.mine) || Number(y.critical) - Number(x.critical) || x.jobLabel.localeCompare(y.jobLabel)),
    }));
}

export async function loadPhoneSchedule(userId: string): Promise<PhoneSchedule> {
  // The phone's own time zone (the crews and the companies are all in it).
  const today = localDate(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  try {
    const stored = await withTimeout(fetchFromServer(userId, today), 12_000);
    await saveCache(userId, 'schedule', stored);
    return { days: withMine(stored, today), myCrews: stored.myCrews, offline: false, savedAt: null };
  } catch (error) {
    if (!isConnectionProblem(error instanceof Error ? error.message : String(error))) throw error;
    const cached = await loadCache<Stored>(userId, 'schedule');
    if (!cached) throw new Error('No signal, and the schedule has not been saved on this phone yet.');
    return { days: withMine(cached.value, today), myCrews: cached.value.myCrews, offline: true, savedAt: cached.savedAt };
  }
}
