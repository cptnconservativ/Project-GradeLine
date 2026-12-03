/**
 * Date and duration helpers.
 *
 * Times are stored in the database as UTC timestamps. Payroll rules (which day
 * a shift belongs to, which workweek) depend on the company's LOCAL time zone,
 * so every "what day is this" question goes through these helpers.
 *
 * South Dakota has two time zones: America/Chicago (east) and America/Denver (west).
 */

import type { Weekday } from "./types";

const MS_PER_MINUTE = 60_000;

/** Calendar date ("YYYY-MM-DD") of an instant, as seen in the given time zone. */
export function localDate(instant: string | Date, timeZone: string): string {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date: ${String(instant)}`);
  }
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Adds whole days to a "YYYY-MM-DD" date. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Day of week (0 = Sunday) of a "YYYY-MM-DD" date. */
export function weekdayOf(isoDate: string): Weekday {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay() as Weekday;
}

/** First day ("YYYY-MM-DD") of the workweek that contains the given date. */
export function workweekStart(isoDate: string, weekStartsOn: Weekday): string {
  const offset = (weekdayOf(isoDate) - weekStartsOn + 7) % 7;
  return addDays(isoDate, -offset);
}

/** Paid minutes of a finished shift: (clock out - clock in) - unpaid break. */
export function workedMinutes(clockIn: string, clockOut: string, breakMinutes = 0): number {
  const start = new Date(clockIn).getTime();
  const end = new Date(clockOut).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) {
    throw new Error(`Invalid clock times: ${clockIn} → ${clockOut}`);
  }
  if (end <= start) {
    throw new Error(`Clock out (${clockOut}) must be after clock in (${clockIn})`);
  }
  if (breakMinutes < 0) {
    throw new Error("Break minutes cannot be negative");
  }
  const minutes = Math.round((end - start) / MS_PER_MINUTE) - breakMinutes;
  if (minutes < 0) {
    throw new Error("Break is longer than the shift");
  }
  return minutes;
}

/** Formats minutes as hours:minutes, e.g. 495 → "8:15". */
export function formatHoursMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}`;
}

/** Formats minutes as decimal hours with 2 places, e.g. 495 → "8.25". */
export function formatDecimalHours(totalMinutes: number): string {
  return (totalMinutes / 60).toFixed(2);
}
