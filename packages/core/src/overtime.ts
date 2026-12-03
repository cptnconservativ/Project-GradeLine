/**
 * Weekly overtime calculation.
 *
 * Rule (federal FLSA; South Dakota adds no state overtime rule): hours worked
 * over 40 in a fixed 7-day workweek are overtime. There is no daily overtime.
 *
 * Hours are counted in time order, so the shifts that push someone past 40
 * hours are the ones that get the overtime minutes. A single shift can be split
 * into regular and overtime parts.
 *
 * Employees who work for both companies:
 *  - "per_employer" (default): each company counts its own hours separately.
 *  - "combined": all of the person's hours count toward one 40-hour threshold.
 *    Related companies under common control can be "joint employers" under the
 *    FLSA. CONFIRM WITH THE CPA which mode applies before go-live.
 *
 * Only finished shifts (with a clock-out) are counted.
 */

import { localDate, workedMinutes, workweekStart } from "./time";
import type { OvertimeMode, Weekday } from "./types";

export interface OvertimeInputEntry {
  id: string;
  /** The person (one login). */
  userId: string;
  /** The employing company that pays this shift. */
  companyId: string;
  clockIn: string;
  clockOut: string | null;
  breakMinutes?: number;
}

export interface OvertimeOptions {
  mode: OvertimeMode;
  /** Time zone that defines the workweek boundaries. */
  timeZone: string;
  weekStartsOn: Weekday;
  /** Minutes per workweek before overtime starts. Default 2400 (40 hours). */
  thresholdMinutes?: number;
}

export interface OvertimeResult {
  entryId: string;
  /** "YYYY-MM-DD" of the first day of the workweek this shift counts toward. */
  workweekStart: string;
  workedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
}

export const DEFAULT_OVERTIME_THRESHOLD_MINUTES = 40 * 60;

export function calculateWeeklyOvertime(
  entries: OvertimeInputEntry[],
  options: OvertimeOptions,
): OvertimeResult[] {
  const threshold = options.thresholdMinutes ?? DEFAULT_OVERTIME_THRESHOLD_MINUTES;

  const finished = entries
    .filter((e): e is OvertimeInputEntry & { clockOut: string } => e.clockOut !== null)
    .map((e) => {
      const weekStart = workweekStart(localDate(e.clockIn, options.timeZone), options.weekStartsOn);
      return {
        entry: e,
        weekStart,
        minutes: workedMinutes(e.clockIn, e.clockOut, e.breakMinutes ?? 0),
      };
    })
    // Time order, with id as a tie-breaker so results never depend on input order.
    .sort(
      (a, b) =>
        new Date(a.entry.clockIn).getTime() - new Date(b.entry.clockIn).getTime() ||
        a.entry.id.localeCompare(b.entry.id),
    );

  const minutesSoFar = new Map<string, number>();
  const results: OvertimeResult[] = [];

  for (const item of finished) {
    const key =
      options.mode === "combined"
        ? `${item.entry.userId}|${item.weekStart}`
        : `${item.entry.userId}|${item.entry.companyId}|${item.weekStart}`;
    const before = minutesSoFar.get(key) ?? 0;
    const regularRoom = Math.max(0, threshold - before);
    const regular = Math.min(item.minutes, regularRoom);
    minutesSoFar.set(key, before + item.minutes);

    results.push({
      entryId: item.entry.id,
      workweekStart: item.weekStart,
      workedMinutes: item.minutes,
      regularMinutes: regular,
      overtimeMinutes: item.minutes - regular,
    });
  }

  return results;
}

export interface WeeklySummary {
  userId: string;
  companyId: string;
  workweekStart: string;
  workedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
}

/** Totals per person, per paying company, per workweek (what the payroll screen shows). */
export function summarizeByWeek(
  entries: OvertimeInputEntry[],
  results: OvertimeResult[],
): WeeklySummary[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const totals = new Map<string, WeeklySummary>();

  for (const r of results) {
    const entry = byId.get(r.entryId);
    if (!entry) continue;
    const key = `${entry.userId}|${entry.companyId}|${r.workweekStart}`;
    const current = totals.get(key) ?? {
      userId: entry.userId,
      companyId: entry.companyId,
      workweekStart: r.workweekStart,
      workedMinutes: 0,
      regularMinutes: 0,
      overtimeMinutes: 0,
    };
    current.workedMinutes += r.workedMinutes;
    current.regularMinutes += r.regularMinutes;
    current.overtimeMinutes += r.overtimeMinutes;
    totals.set(key, current);
  }

  return [...totals.values()].sort(
    (a, b) =>
      a.workweekStart.localeCompare(b.workweekStart) ||
      a.userId.localeCompare(b.userId) ||
      a.companyId.localeCompare(b.companyId),
  );
}
