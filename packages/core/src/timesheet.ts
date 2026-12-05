/**
 * Review flags for the timesheet approval screen: things the office should
 * look at before approving a time entry. Flags never block approval; they
 * just draw attention.
 */

import { checkSite, formatDistance } from "./geo";

export type TimesheetFlag =
  | "still_open" // clocked in for a long time with no clock-out (forgot to clock out?)
  | "long_shift" // more than 12 worked hours in one entry
  | "no_cost_code"
  | "off_site_in" // clock-in GPS stamp outside the job's geofence
  | "off_site_out"
  | "no_location" // no GPS stamp at clock-in
  | "offline" // punched with no signal: the time came from the phone's clock
  | "office_entry"; // the office added the whole shift by hand (no phone punch)

export interface FlagInputEntry {
  clockIn: string;
  clockOut: string | null;
  breakMinutes: number;
  costCodeId: string | null;
  clockInLocation: { latitude: number; longitude: number; accuracyMeters?: number | null } | null;
  clockOutLocation: { latitude: number; longitude: number; accuracyMeters?: number | null } | null;
  /** The job's map pin and geofence radius, if set. */
  site: { latitude: number; longitude: number; radiusMeters: number } | null;
  /** Shop / Yard and similar jobs have no site to check against. */
  isOverheadJob?: boolean;
  /** The office added this shift by hand: there is no phone punch or GPS to check. */
  enteredByOffice?: boolean;
  /** Punches recorded on the phone with no signal and sent later. */
  clockInOffline?: boolean;
  clockOutOffline?: boolean;
}

export interface FlagResult {
  flag: TimesheetFlag;
  message: string;
}

const STILL_OPEN_HOURS = 14;
const LONG_SHIFT_HOURS = 12;

export function timesheetFlags(entry: FlagInputEntry, now: Date = new Date()): FlagResult[] {
  const flags: FlagResult[] = [];
  const start = new Date(entry.clockIn).getTime();

  if (entry.clockOut === null) {
    const hoursOpen = (now.getTime() - start) / 3_600_000;
    if (hoursOpen > STILL_OPEN_HOURS) {
      flags.push({ flag: "still_open", message: `Still clocked in after ${Math.floor(hoursOpen)} hours` });
    }
  } else {
    const worked = (new Date(entry.clockOut).getTime() - start) / 60_000 - entry.breakMinutes;
    if (worked > LONG_SHIFT_HOURS * 60) {
      flags.push({ flag: "long_shift", message: `Over ${LONG_SHIFT_HOURS} hours in one shift` });
    }
  }

  if (!entry.costCodeId) {
    flags.push({ flag: "no_cost_code", message: "No task (cost code)" });
  }

  if (entry.enteredByOffice) {
    flags.push({ flag: "office_entry", message: "Added by the office (no phone punch)" });
  } else if (!entry.isOverheadJob) {
    const inCheck = checkSite(entry.clockInLocation, entry.site);
    if (inCheck.kind === "no_location") {
      flags.push({ flag: "no_location", message: "No GPS at clock-in" });
    } else if (inCheck.kind === "off_site") {
      flags.push({ flag: "off_site_in", message: `Clocked in ${formatDistance(inCheck.meters)} from the job` });
    }
    if (entry.clockOut !== null) {
      const outCheck = checkSite(entry.clockOutLocation, entry.site);
      if (outCheck.kind === "off_site") {
        flags.push({ flag: "off_site_out", message: `Clocked out ${formatDistance(outCheck.meters)} from the job` });
      }
    }
  }

  if (entry.clockInOffline || entry.clockOutOffline) {
    const which = entry.clockInOffline && entry.clockOutOffline ? "Clock-in and clock-out" : entry.clockInOffline ? "Clock-in" : "Clock-out";
    flags.push({ flag: "offline", message: `${which} made with no signal (time from the phone's clock)` });
  }

  return flags;
}
