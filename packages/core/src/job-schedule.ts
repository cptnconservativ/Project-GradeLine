/**
 * A job's schedule from its stored rows: work-day calendar (work week,
 * holidays, rain days) → critical path → dates for every activity, with
 * progress, float and baseline variance. Shared by the office web app and the
 * phone app so both always show the same dates.
 */

import { addDays, localDate } from "./time";
import {
  criticalPath,
  formatPredecessors,
  ScheduleError,
  WorkCalendar,
  workDaysFromMask,
  type ActivityInput,
  type CpmResult,
  type LinkType,
  type ScheduleLink,
} from "./schedule";

export interface ScheduleJob {
  id: string;
  companyId: string;
  number: string | null;
  name: string;
  workDaysMask: number | null;
  companyWorkDaysMask: number;
  scheduleStart: string | null;
  finishBy: string | null;
  baselineSavedAt: string | null;
  timeZone: string;
  company: { name: string; short_name: string; color: string };
}

export interface ItemRow {
  id: string;
  title: string;
  phase: string | null;
  assigned_to: string | null;
  start_date: string | null;
  end_date: string | null;
  duration_days: number | null;
  optimistic_days: number | null;
  pessimistic_days: number | null;
  percent_complete: number | null;
  actual_start: string | null;
  actual_finish: string | null;
  baseline_start: string | null;
  baseline_finish: string | null;
  sort_order: number;
  notes: string | null;
  source: string;
  created_at: string;
}

export interface LinkRow {
  id: string;
  predecessor_id: string;
  successor_id: string;
  link_type: LinkType;
  lag_days: number;
}

export interface Activity {
  id: string;
  row: number;
  title: string;
  phase: string | null;
  assignedTo: string | null;
  duration: number;
  notBefore: string | null;
  optimistic: number | null;
  pessimistic: number | null;
  percent: number;
  actualStart: string | null;
  actualFinish: string | null;
  baselineStart: string | null;
  baselineFinish: string | null;
  predecessors: readonly ScheduleLink[];
  predecessorText: string;
  notes: string | null;
  source: string;
  // Worked out:
  status: "not_started" | "in_progress" | "done";
  start: string;
  finish: string;
  es: number;
  ef: number;
  lateStart: string;
  lateFinish: string;
  totalFloat: number;
  freeFloat: number;
  critical: boolean;
  /** Work days later (+) or earlier (-) than the saved baseline finish. */
  varianceDays: number | null;
  crash: { crashDays: number; costPerDay: number } | null;
}

export interface JobSchedule {
  job: ScheduleJob;
  calendar: WorkCalendar;
  workDays: number[];
  holidays: { day: string; name: string }[];
  lostDays: { id: string; day: string; reason: string }[];
  activities: Activity[];
  links: LinkRow[];
  inputs: ActivityInput[];
  cpm: CpmResult;
  today: string;
  dataDate: number;
  projectStart: number;
  /** Required finish as a work-day `ef`, if the job has one. */
  finishByEf: number | null;
  start: string | null;
  finish: string | null;
  /** Work days late (+) or early (-) against the required finish. */
  lateBy: number | null;
  /** Set when the links form a loop; the schedule was worked out without links. */
  loopError: string | null;
  canSeeCosts: boolean;
}

export function buildSchedule(input: {
  job: ScheduleJob;
  items: ItemRow[];
  links: LinkRow[];
  holidays: { day: string; name: string }[];
  lostDays: { id: string; day: string; reason: string }[];
  crash: Map<string, { crashDays: number; costPerDay: number }>;
  canSeeCosts: boolean;
  /** Override durations (crash preview). */
  durations?: Map<string, number>;
}): JobSchedule {
  const { job, items, links, holidays, lostDays } = input;
  const today = localDate(new Date(), job.timeZone);
  const workDays = workDaysFromMask(job.workDaysMask ?? job.companyWorkDaysMask);

  // The calendar starts at the earliest date the schedule mentions.
  const dates = [today, job.scheduleStart, ...items.flatMap((i) => [i.start_date, i.actual_start, i.baseline_start])].filter(
    (d): d is string => Boolean(d),
  );
  const anchor = addDays(dates.reduce((a, b) => (a < b ? a : b)), -7);
  const calendar = new WorkCalendar(anchor, {
    workDays,
    holidays: holidays.map((h) => h.day),
    lostDays: lostDays.map((d) => d.day),
  });
  const dataDate = calendar.indexOnOrAfter(today);
  const projectStart = job.scheduleStart ? calendar.indexOnOrAfter(job.scheduleStart) : 0;
  const finishByEf = job.finishBy ? calendar.indexOnOrBefore(job.finishBy) + 1 : null;

  const rowOf = new Map(items.map((item, i) => [item.id, i + 1]));
  const predecessorsOf = new Map<string, ScheduleLink[]>();
  for (const l of links) {
    const list = predecessorsOf.get(l.successor_id) ?? [];
    list.push({ predecessorId: l.predecessor_id, type: l.link_type, lag: l.lag_days });
    predecessorsOf.set(l.successor_id, list);
  }

  const inputs: ActivityInput[] = items.map((item) => {
    const duration =
      input.durations?.get(item.id) ??
      item.duration_days ??
      (item.start_date && item.end_date ? Math.max(1, calendar.workDaysBetween(item.start_date, item.end_date)) : 1);
    const notBefore = item.start_date ? calendar.indexOnOrAfter(item.start_date) : null;
    const pct = item.percent_complete ?? 0;
    let actualStart = item.actual_start ? calendar.indexOnOrAfter(item.actual_start) : null;
    let actualFinish = item.actual_finish ? Math.max(actualStart ?? 0, calendar.indexOnOrBefore(item.actual_finish)) : null;
    // Marked 100% without dates (imported): treat as done as planned.
    if (pct >= 100 && actualFinish === null) {
      actualStart ??= notBefore ?? projectStart;
      actualFinish = actualStart + Math.max(1, duration) - 1;
    }
    if (pct > 0 && actualStart === null && notBefore !== null && notBefore <= dataDate) actualStart = notBefore;
    return {
      id: item.id,
      duration,
      predecessors: predecessorsOf.get(item.id) ?? [],
      notBefore,
      actualStart,
      actualFinish,
      percentComplete: pct,
    };
  });

  let cpm: CpmResult;
  let loopError: string | null = null;
  const options = { projectStart, dataDate, finishBy: finishByEf };
  try {
    cpm = criticalPath(inputs, options);
  } catch (error) {
    if (!(error instanceof ScheduleError)) throw error;
    const rows = error.ids.map((id) => rowOf.get(id)).filter(Boolean);
    loopError = `${error.message}${rows.length ? ` (rows ${rows.join(", ")})` : ""}`;
    cpm = criticalPath(
      inputs.map((i) => ({ ...i, predecessors: [] })),
      options,
    );
  }

  const activities: Activity[] = items.map((item, i) => {
    const s = cpm.activities.get(item.id)!;
    const inp = inputs[i]!;
    // A milestone that follows other work is shown on the day that work finishes.
    const constrained = Math.max(projectStart, inp.notBefore ?? projectStart, dataDate);
    const span =
      inp.duration === 0 && s.status === "not_started" && s.es > constrained && s.es > 0
        ? { start: calendar.date(s.es - 1), finish: calendar.date(s.es - 1) }
        : calendar.span(s.es, s.ef);
    const late = calendar.span(Math.max(0, s.ls), Math.max(0, s.lf));
    const preds = (predecessorsOf.get(item.id) ?? []).map((l) => ({ row: rowOf.get(l.predecessorId) ?? 0, type: l.type, lag: l.lag }));
    const baselineEf = item.baseline_finish ? calendar.indexOnOrBefore(item.baseline_finish) + 1 : null;
    return {
      id: item.id,
      row: i + 1,
      title: item.title,
      phase: item.phase,
      assignedTo: item.assigned_to,
      duration: inp.duration,
      notBefore: item.start_date,
      optimistic: item.optimistic_days,
      pessimistic: item.pessimistic_days,
      percent: item.percent_complete ?? 0,
      actualStart: item.actual_start,
      actualFinish: item.actual_finish,
      baselineStart: item.baseline_start,
      baselineFinish: item.baseline_finish,
      predecessors: inp.predecessors ?? [],
      predecessorText: formatPredecessors(preds.sort((a, b) => a.row - b.row)),
      notes: item.notes,
      source: item.source,
      status: s.status,
      start: span.start,
      finish: span.finish,
      es: s.es,
      ef: s.ef,
      lateStart: late.start,
      lateFinish: late.finish,
      totalFloat: s.totalFloat,
      freeFloat: s.freeFloat,
      critical: s.critical,
      varianceDays: baselineEf === null ? null : s.ef - baselineEf,
      crash: input.crash.get(item.id) ?? null,
    };
  });

  const start = activities.length ? activities.reduce((a, b) => (a.start < b.start ? a : b)).start : null;
  const finish = activities.length ? calendar.date(Math.max(cpm.start, Math.ceil(cpm.finish) - 1)) : null;

  return {
    job,
    calendar,
    workDays,
    holidays,
    lostDays,
    activities,
    links,
    inputs,
    cpm,
    today,
    dataDate,
    projectStart,
    finishByEf,
    start,
    finish,
    lateBy: finishByEf === null || !activities.length ? null : cpm.finish - finishByEf,
    loopError,
    canSeeCosts: input.canSeeCosts,
  };
}

/** "Tue, 3/9/27"-style dates for schedule screens. */
