import "server-only";

import {
  buildSchedule,
  type ItemRow,
  type JobSchedule,
  type LinkRow,
  type ScheduleJob,
} from "@gradeline/core";
import type { createClient } from "@/lib/supabase/server";

/**
 * Loads one job's schedule and works out the dates: database rows → work-day
 * calendar → critical path. Used by the schedule pages, the look-ahead and the
 * schedule actions. Row-level security decides what the person can see
 * (crash costs only come back for office staff).
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;

// The schedule math lives in @gradeline/core (job-schedule.ts), shared with the phone app.
export { buildSchedule };
export type { Activity, ItemRow, JobSchedule, LinkRow, ScheduleJob } from "@gradeline/core";

const ITEM_FIELDS =
  "id, title, phase, assigned_to, start_date, end_date, duration_days, optimistic_days, pessimistic_days, percent_complete, actual_start, actual_finish, baseline_start, baseline_finish, sort_order, notes, source, created_at";

export async function loadJobSchedule(
  supabase: Supabase,
  jobId: string,
  options: { canSeeCosts: boolean; durations?: Map<string, number> },
): Promise<JobSchedule | null> {
  const { data: jobData } = await supabase
    .from("jobs")
    .select(
      "id, company_id, number, name, work_days, schedule_start, finish_by, baseline_saved_at, companies(name, short_name, color, time_zone, work_days)",
    )
    .eq("id", jobId)
    .maybeSingle();
  if (!jobData) return null;
  const j = jobData as unknown as {
    id: string;
    company_id: string;
    number: string | null;
    name: string;
    work_days: number | null;
    schedule_start: string | null;
    finish_by: string | null;
    baseline_saved_at: string | null;
    companies: { name: string; short_name: string; color: string; time_zone: string; work_days: number };
  };
  const job: ScheduleJob = {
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
  };

  const [items, links, holidays, lostDays, crash] = await Promise.all([
    supabase.from("schedule_items").select(ITEM_FIELDS).eq("job_id", jobId).order("sort_order").order("created_at"),
    supabase.from("schedule_links").select("id, predecessor_id, successor_id, link_type, lag_days").eq("job_id", jobId),
    supabase.from("company_holidays").select("day, name").eq("company_id", job.companyId).order("day"),
    supabase.from("job_lost_days").select("id, day, reason").eq("job_id", jobId).order("day"),
    options.canSeeCosts
      ? supabase.from("schedule_item_crash").select("item_id, crash_days, crash_cost_per_day").eq("company_id", job.companyId)
      : Promise.resolve({ data: [] }),
  ]);

  return buildSchedule({
    job,
    items: (items.data ?? []) as ItemRow[],
    links: (links.data ?? []) as LinkRow[],
    holidays: (holidays.data ?? []) as { day: string; name: string }[],
    lostDays: (lostDays.data ?? []) as { id: string; day: string; reason: string }[],
    crash: new Map(
      ((crash.data ?? []) as { item_id: string; crash_days: number; crash_cost_per_day: number }[]).map((c) => [
        c.item_id,
        { crashDays: c.crash_days, costPerDay: Number(c.crash_cost_per_day) },
      ]),
    ),
    canSeeCosts: options.canSeeCosts,
    durations: options.durations,
  });
}

export function formatDay(iso: string | null, withYear = false) {
  if (!iso) return "–";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "numeric",
    day: "numeric",
    ...(withYear ? { year: "2-digit" } : {}),
  }).format(new Date(`${iso}T12:00:00Z`));
}

export function formatMoney(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

export const WORK_WEEK_CHOICES = [
  { value: 62, label: "Monday–Friday" },
  { value: 126, label: "Monday–Saturday" },
  { value: 127, label: "7 days a week" },
] as const;

export function workWeekLabel(mask: number) {
  return WORK_WEEK_CHOICES.find((c) => c.value === mask)?.label ?? "Custom";
}
