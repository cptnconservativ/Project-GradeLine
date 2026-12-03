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

/** Offset of a time zone from UTC at an instant, in minutes (e.g. -360 for CST). */
function zoneOffsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - instant.getTime()) / MS_PER_MINUTE);
}

/**
 * Converts a wall-clock time in a time zone ("YYYY-MM-DDTHH:mm", what an
 * <input type="datetime-local"> gives) to a UTC ISO timestamp.
 * Example: "2026-12-01T07:00" in America/Chicago → "2026-12-01T13:00:00.000Z".
 */
export function zonedTimeToUtc(localDateTime: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(localDateTime);
  if (!match) throw new Error(`Invalid date and time: ${localDateTime}`);
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  // Two passes handle the hour around daylight-saving changes.
  let utc = guess - zoneOffsetMinutes(new Date(guess), timeZone) * MS_PER_MINUTE;
  utc = guess - zoneOffsetMinutes(new Date(utc), timeZone) * MS_PER_MINUTE;
  return new Date(utc).toISOString();
}

/** The reverse: a UTC instant as "YYYY-MM-DDTHH:mm" wall-clock time in a time zone. */
export function utcToZonedTime(instant: string | Date, timeZone: string): string {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  const local = new Date(date.getTime() + zoneOffsetMinutes(date, timeZone) * MS_PER_MINUTE);
  return local.toISOString().slice(0, 16);
}
