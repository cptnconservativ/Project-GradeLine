/**
 * Buildertrend export readers.
 *
 * Buildertrend has no open API for our use, so data comes in as the Excel/CSV
 * files its screens export (Time Clock → Export to Excel; Schedule → List →
 * Export to Excel). Column names vary with the grid view someone saved, so
 * columns are matched by common names and can be corrected on screen.
 *
 * NOTE: these header lists are a best guess until we see real PEI/Boom
 * exports. Add any header names they use to the synonyms below.
 */

import {
  cellText,
  parseDurationMinutes,
  parseWallClock,
  type Cell,
  type ColumnMapping,
  type FieldSpec,
  type RowProblem,
} from "./spreadsheet";
import { addDays, zonedTimeToUtc } from "./time";

// ---------------------------------------------------------------------------
// Time clock
// ---------------------------------------------------------------------------

export type BtTimeField =
  | "employee"
  | "job"
  | "date"
  | "clockIn"
  | "clockOut"
  | "breakMinutes"
  | "totalHours"
  | "regularHours"
  | "overtimeHours"
  | "costCode"
  | "notes"
  | "approval";

export const BT_TIME_FIELDS: FieldSpec<BtTimeField>[] = [
  {
    key: "employee",
    label: "Employee",
    required: true,
    synonyms: ["user", "employee", "name", "user name", "employee name", "full name", "worker", "team member", "assigned user"],
  },
  { key: "job", label: "Job", required: true, synonyms: ["job", "job name", "jobsite", "job site", "project", "project name"] },
  { key: "date", label: "Date", synonyms: ["date", "shift date", "work date", "day", "date worked"] },
  {
    key: "clockIn",
    label: "Clock in",
    synonyms: ["clock in", "clocked in", "time in", "start", "start time", "in", "shift start", "clock in time"],
  },
  {
    key: "clockOut",
    label: "Clock out",
    synonyms: ["clock out", "clocked out", "time out", "end", "end time", "out", "shift end", "clock out time"],
  },
  {
    key: "breakMinutes",
    label: "Break",
    synonyms: ["break", "breaks", "break time", "break duration", "unpaid break", "total break time", "break minutes"],
  },
  {
    key: "totalHours",
    label: "Total hours",
    synonyms: ["total", "total time", "total hours", "hours", "duration", "total shift time", "shift duration", "time worked", "hours worked"],
  },
  { key: "regularHours", label: "Regular hours", synonyms: ["regular", "regular time", "regular hours", "reg", "reg hours", "reg time"] },
  { key: "overtimeHours", label: "Overtime hours", synonyms: ["overtime", "overtime time", "overtime hours", "ot", "ot hours"] },
  { key: "costCode", label: "Cost code", synonyms: ["cost code", "costcode", "cost codes", "labor code", "code", "cost code title"] },
  { key: "notes", label: "Notes", synonyms: ["notes", "note", "comments", "comment", "shift notes", "description"] },
  { key: "approval", label: "Approved", synonyms: ["approved", "approval", "approval status", "status", "shift status"] },
];

export interface BtTimeRow {
  /** 1-based row number in the file. */
  row: number;
  employee: string;
  job: string;
  costCode: string | null;
  /** Local work date, YYYY-MM-DD. */
  workDate: string;
  /** UTC ISO times when the export had them. */
  clockIn: string | null;
  clockOut: string | null;
  breakMinutes: number;
  /** Paid minutes: from the export's total, or clock out - clock in - break. */
  totalMinutes: number;
  regularMinutes: number | null;
  overtimeMinutes: number | null;
  notes: string | null;
  approved: boolean | null;
}

export interface ReadResult<T> {
  rows: T[];
  problems: RowProblem[];
  /** Rows skipped silently (blank, totals lines). */
  skipped: number;
}

const get = <K extends string>(row: Cell[], mapping: ColumnMapping<K>, key: K): Cell =>
  mapping[key] === null ? null : row[mapping[key]!];

function isTotalsLine(row: Cell[]): boolean {
  return row.some((c) => /^(grand )?totals?:?$/i.test(cellText(c)));
}

function parseApproval(value: Cell): boolean | null {
  const text = cellText(value).toLowerCase();
  if (!text) return null;
  if (["yes", "y", "true", "approved", "x", "✓"].includes(text)) return true;
  if (["no", "n", "false", "unapproved", "not approved", "pending", "rejected", "declined"].includes(text)) return false;
  return null;
}

/**
 * Reads Buildertrend time clock rows (the rows after the header row).
 * `timeZone` is the company's, used to turn wall-clock times into real times.
 */
export function readBuildertrendTime(
  dataRows: Cell[][],
  mapping: ColumnMapping<BtTimeField>,
  options: { timeZone: string; firstRowNumber: number },
): ReadResult<BtTimeRow> {
  const rows: BtTimeRow[] = [];
  const problems: RowProblem[] = [];
  let skipped = 0;

  dataRows.forEach((cells, index) => {
    const rowNumber = options.firstRowNumber + index;
    if (cells.every((c) => cellText(c) === "") || isTotalsLine(cells)) {
      skipped++;
      return;
    }
    const problem = (message: string) => problems.push({ row: rowNumber, message });

    const employee = cellText(get(cells, mapping, "employee"));
    const job = cellText(get(cells, mapping, "job"));
    if (!employee) return problem("No employee name");
    if (!job) return problem("No job");

    const inParts = parseWallClock(get(cells, mapping, "clockIn"));
    const outParts = parseWallClock(get(cells, mapping, "clockOut"));
    const dateParts = parseWallClock(get(cells, mapping, "date"));
    const workDate = dateParts.date ?? inParts.date;
    if (!workDate) return problem("No date (or the date couldn't be read)");

    let clockIn: string | null = null;
    let clockOut: string | null = null;
    try {
      if (inParts.time) clockIn = zonedTimeToUtc(`${inParts.date ?? workDate}T${inParts.time}`, options.timeZone);
      if (outParts.time) {
        let outDate = outParts.date ?? workDate;
        // A shift that ends after midnight with only times in the export.
        if (!outParts.date && inParts.time && outParts.time < inParts.time) outDate = addDays(outDate, 1);
        clockOut = zonedTimeToUtc(`${outDate}T${outParts.time}`, options.timeZone);
      }
    } catch {
      return problem("Clock times couldn't be read");
    }
    if (clockIn && clockOut && clockOut <= clockIn) return problem("Clock out is before clock in");

    const breakMinutes = parseDurationMinutes(get(cells, mapping, "breakMinutes"), "minutes") ?? 0;
    const exportedTotal = parseDurationMinutes(get(cells, mapping, "totalHours"), "hours");
    const regular = parseDurationMinutes(get(cells, mapping, "regularHours"), "hours");
    const overtime = parseDurationMinutes(get(cells, mapping, "overtimeHours"), "hours");

    let totalMinutes = exportedTotal;
    if (totalMinutes === null && clockIn && clockOut) {
      totalMinutes = Math.round((Date.parse(clockOut) - Date.parse(clockIn)) / 60_000) - breakMinutes;
    }
    if (totalMinutes === null && regular !== null) totalMinutes = regular + (overtime ?? 0);
    if (totalMinutes === null) {
      if (clockIn && !clockOut) return problem("Still clocked in (no clock out): skipped");
      return problem("No hours: needs clock in and out, or a total");
    }
    if (totalMinutes < 0) return problem("Break is longer than the shift");
    if (totalMinutes > 24 * 60) return problem("More than 24 hours in one row");

    rows.push({
      row: rowNumber,
      employee,
      job,
      costCode: cellText(get(cells, mapping, "costCode")) || null,
      workDate,
      clockIn,
      clockOut,
      breakMinutes,
      totalMinutes,
      regularMinutes: regular,
      overtimeMinutes: overtime,
      notes: cellText(get(cells, mapping, "notes")) || null,
      approved: parseApproval(get(cells, mapping, "approval")),
    });
  });

  return { rows, problems, skipped };
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

export type BtScheduleField = "title" | "job" | "start" | "end" | "durationDays" | "assignedTo" | "progress" | "phase" | "notes";

export const BT_SCHEDULE_FIELDS: FieldSpec<BtScheduleField>[] = [
  { key: "title", label: "Title", required: true, synonyms: ["title", "item", "schedule item", "item title", "task", "task name", "name"] },
  { key: "job", label: "Job", synonyms: ["job", "job name", "jobsite", "project", "project name"] },
  { key: "start", label: "Start", required: true, synonyms: ["start", "start date", "begin", "begin date", "start day"] },
  { key: "end", label: "End", synonyms: ["end", "end date", "finish", "finish date", "end day", "due", "due date"] },
  { key: "durationDays", label: "Duration (days)", synonyms: ["duration", "work days", "workdays", "days", "duration days"] },
  {
    key: "assignedTo",
    label: "Assigned to",
    synonyms: ["assigned to", "assigned", "assignees", "assigned users", "assigned user", "subs vendors", "assigned subs", "crew"],
  },
  { key: "progress", label: "Progress / status", synonyms: ["progress", "status", "complete", "completed", "percent complete", "% complete"] },
  { key: "phase", label: "Phase", synonyms: ["phase", "phases", "group"] },
  { key: "notes", label: "Notes", synonyms: ["notes", "note", "description", "comments", "all notes"] },
];

export interface BtScheduleRow {
  row: number;
  title: string;
  job: string | null;
  startDate: string;
  endDate: string;
  assignedTo: string | null;
  /** 0–100 when the export says; complete = 100. */
  percentComplete: number | null;
  phase: string | null;
  notes: string | null;
}

function parseProgress(value: Cell): number | null {
  if (typeof value === "number") return Math.round(value <= 1 ? value * 100 : value);
  const text = cellText(value).toLowerCase();
  if (!text) return null;
  const pct = /(\d+(?:\.\d+)?)\s*%?/.exec(text);
  if (pct) return Math.min(100, Math.round(Number(pct[1])));
  if (["complete", "completed", "done", "yes", "true"].includes(text)) return 100;
  if (["not started", "no", "false", "open"].includes(text)) return 0;
  return null;
}

export function readBuildertrendSchedule(
  dataRows: Cell[][],
  mapping: ColumnMapping<BtScheduleField>,
  options: { firstRowNumber: number },
): ReadResult<BtScheduleRow> {
  const rows: BtScheduleRow[] = [];
  const problems: RowProblem[] = [];
  let skipped = 0;

  dataRows.forEach((cells, index) => {
    const rowNumber = options.firstRowNumber + index;
    if (cells.every((c) => cellText(c) === "")) {
      skipped++;
      return;
    }
    const problem = (message: string) => problems.push({ row: rowNumber, message });

    const title = cellText(get(cells, mapping, "title"));
    if (!title) return problem("No title");
    const startDate = parseWallClock(get(cells, mapping, "start")).date;
    if (!startDate) return problem("No start date (or it couldn't be read)");

    let endDate = parseWallClock(get(cells, mapping, "end")).date;
    if (!endDate) {
      const days = Number(cellText(get(cells, mapping, "durationDays")).replace(/[^\d.]/g, ""));
      endDate = Number.isFinite(days) && days >= 1 ? addDays(startDate, Math.ceil(days) - 1) : startDate;
    }
    if (endDate < startDate) return problem("End date is before the start date");

    rows.push({
      row: rowNumber,
      title,
      job: cellText(get(cells, mapping, "job")) || null,
      startDate,
      endDate,
      assignedTo: cellText(get(cells, mapping, "assignedTo")) || null,
      percentComplete: parseProgress(get(cells, mapping, "progress")),
      phase: cellText(get(cells, mapping, "phase")) || null,
      notes: cellText(get(cells, mapping, "notes")) || null,
    });
  });

  return { rows, problems, skipped };
}
