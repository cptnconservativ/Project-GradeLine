/**
 * Payroll export planning: decides who is ready to send to QuickBooks for a
 * week, what names are missing, and the regular / overtime split of each line.
 *
 * Rules:
 *  - A person is exported only when ALL of their finished shifts at this
 *    company for the week are approved (or already exported). Exporting part
 *    of someone's week could put overtime on the wrong shifts.
 *  - QuickBooks needs exact names: the employee always, and the Customer:Job
 *    for job time. Shop / Yard (overhead) time can go out with no job.
 *    A missing service item (cost code) is a warning, not a blocker.
 *  - Time already exported keeps the split it was sent with. If more time is
 *    approved later in the same week, the new lines carry whatever overtime is
 *    still owed, so the week's total overtime stays right.
 */

import { formatDecimalHours, formatHoursMinutes, localDate } from "./time";
import type { QbdTimeLine } from "./quickbooks-desktop-iif";
import type { TimeEntryStatus } from "./types";

export interface PayrollPlanEntry {
  id: string;
  userId: string;
  employeeName: string;
  /** Employment record, for fixing a missing QuickBooks name. */
  employmentId: string;
  qbEmployeeName: string | null;
  clockIn: string;
  clockOut: string | null;
  status: TimeEntryStatus;
  workedMinutes: number;
  /** Overtime from calculateWeeklyOvertime for this shift. */
  overtimeMinutes: number;
  /** Split already sent, for exported shifts. */
  exportedRegularMinutes?: number | null;
  exportedOvertimeMinutes?: number | null;
  job: { id: string; label: string; qbCustomerJob: string | null; isOverhead: boolean } | null;
  costCode: { id: string; label: string; qbServiceItem: string | null } | null;
  note?: string | null;
}

export type PersonExportStatus = "ready" | "not_ready" | "exported";

export interface PersonPlan {
  userId: string;
  name: string;
  status: PersonExportStatus;
  /** Why someone isn't ready, in plain words. */
  reason: string | null;
  /** Shifts that will be exported now (ready people only). */
  entries: { id: string; regularMinutes: number; overtimeMinutes: number }[];
  regularMinutes: number;
  overtimeMinutes: number;
}

export interface MissingName {
  kind: "employee" | "job" | "service_item";
  /** employment, job or cost code id */
  id: string;
  label: string;
  blocking: boolean;
}

export interface PayrollPlan {
  people: PersonPlan[];
  missing: MissingName[];
  lines: QbdTimeLine[];
  /** Per-shift split for record_payroll_export. */
  exportLines: { entry_id: string; regular_minutes: number; overtime_minutes: number }[];
  canExport: boolean;
  regularMinutes: number;
  overtimeMinutes: number;
}

const NOT_READY: Partial<Record<TimeEntryStatus, string>> = {
  open: "still clocked in",
  submitted: "waiting for approval",
  rejected: "sent back for a fix",
};

/**
 * Splits a person's new (not yet exported) shifts into regular and overtime.
 * `owedOvertime` goes on the latest shifts first, the same way the weekly
 * overtime rule puts it on the hours past 40.
 */
export function allocateOvertime(
  shifts: { id: string; clockIn: string; workedMinutes: number }[],
  owedOvertime: number,
): Map<string, { regularMinutes: number; overtimeMinutes: number }> {
  const result = new Map<string, { regularMinutes: number; overtimeMinutes: number }>();
  let remaining = Math.max(0, owedOvertime);
  const latestFirst = [...shifts].sort((a, b) => b.clockIn.localeCompare(a.clockIn));
  for (const s of latestFirst) {
    const ot = Math.min(s.workedMinutes, remaining);
    remaining -= ot;
    result.set(s.id, { regularMinutes: s.workedMinutes - ot, overtimeMinutes: ot });
  }
  return result;
}

export function planPayrollExport(
  entries: PayrollPlanEntry[],
  options: { timeZone: string; regularPayrollItem: string; overtimePayrollItem: string },
): PayrollPlan {
  const byUser = new Map<string, PayrollPlanEntry[]>();
  for (const e of entries) {
    const list = byUser.get(e.userId) ?? [];
    list.push(e);
    byUser.set(e.userId, list);
  }

  const people: PersonPlan[] = [];
  const missing = new Map<string, MissingName>();
  const lines: QbdTimeLine[] = [];
  const exportLines: PayrollPlan["exportLines"] = [];

  for (const [userId, list] of byUser) {
    const name = list[0]!.employeeName;
    const blockers = list.filter((e) => e.status !== "approved" && e.status !== "exported");
    const fresh = list.filter((e) => e.status === "approved");
    const exported = list.filter((e) => e.status === "exported");

    if (blockers.length > 0) {
      const reasons = [...new Set(blockers.map((e) => NOT_READY[e.status] ?? e.status))];
      people.push({ userId, name, status: "not_ready", reason: `${blockers.length} shift${blockers.length === 1 ? "" : "s"} ${reasons.join(", ")}`, entries: [], regularMinutes: 0, overtimeMinutes: 0 });
      continue;
    }
    if (fresh.length === 0) {
      people.push({ userId, name, status: "exported", reason: null, entries: [], regularMinutes: 0, overtimeMinutes: 0 });
      continue;
    }

    let split: Map<string, { regularMinutes: number; overtimeMinutes: number }>;
    if (exported.length === 0) {
      split = new Map(fresh.map((e) => [e.id, { regularMinutes: e.workedMinutes - e.overtimeMinutes, overtimeMinutes: e.overtimeMinutes }]));
    } else {
      const weekOvertime = list.reduce((sum, e) => sum + e.overtimeMinutes, 0);
      const alreadySent = exported.reduce((sum, e) => sum + (e.exportedOvertimeMinutes ?? 0), 0);
      split = allocateOvertime(fresh, weekOvertime - alreadySent);
    }

    const person: PersonPlan = { userId, name, status: "ready", reason: null, entries: [], regularMinutes: 0, overtimeMinutes: 0 };
    for (const e of [...fresh].sort((a, b) => a.clockIn.localeCompare(b.clockIn))) {
      const s = split.get(e.id)!;
      person.entries.push({ id: e.id, ...s });
      person.regularMinutes += s.regularMinutes;
      person.overtimeMinutes += s.overtimeMinutes;
      exportLines.push({ entry_id: e.id, regular_minutes: s.regularMinutes, overtime_minutes: s.overtimeMinutes });

      if (!e.qbEmployeeName) {
        missing.set(`employee:${e.employmentId}`, { kind: "employee", id: e.employmentId, label: name, blocking: true });
      }
      if (e.job && !e.job.qbCustomerJob && !e.job.isOverhead) {
        missing.set(`job:${e.job.id}`, { kind: "job", id: e.job.id, label: e.job.label, blocking: true });
      }
      if (e.costCode && !e.costCode.qbServiceItem) {
        missing.set(`service_item:${e.costCode.id}`, { kind: "service_item", id: e.costCode.id, label: e.costCode.label, blocking: false });
      }

      const base = {
        date: localDate(e.clockIn, options.timeZone),
        customerJob: e.job?.qbCustomerJob ?? "",
        employee: e.qbEmployeeName ?? "",
        serviceItem: e.costCode?.qbServiceItem ?? "",
        note: e.note ?? undefined,
      };
      if (s.regularMinutes > 0) lines.push({ ...base, payrollItem: options.regularPayrollItem, minutes: s.regularMinutes });
      if (s.overtimeMinutes > 0) lines.push({ ...base, payrollItem: options.overtimePayrollItem, minutes: s.overtimeMinutes });
    }
    people.push(person);
  }

  people.sort((a, b) => a.name.localeCompare(b.name));
  const missingList = [...missing.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.label.localeCompare(b.label));
  const ready = people.filter((p) => p.status === "ready");
  return {
    people,
    missing: missingList,
    lines,
    exportLines,
    canExport: ready.length > 0 && !missingList.some((m) => m.blocking),
    regularMinutes: ready.reduce((s, p) => s + p.regularMinutes, 0),
    overtimeMinutes: ready.reduce((s, p) => s + p.overtimeMinutes, 0),
  };
}

/** Quotes a CSV value when needed (commas, quotes, line breaks) and blocks spreadsheet formulas. */
export function csvValue(value: string | number): string {
  let text = String(value);
  // A value starting with = + - @ could run as a formula when opened in Excel.
  if (typeof value === "string" && /^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map(csvValue).join(",")).join("\r\n") + "\r\n";
}

/** The CSV backup of a payroll export: one row per QuickBooks time line. */
export function buildPayrollCsv(lines: QbdTimeLine[]): string {
  return toCsv([
    ["Date", "Employee", "Customer:Job", "Service item", "Payroll item", "Hours", "Hours (h:mm)", "Note"],
    ...lines.map((l) => [
      l.date,
      l.employee,
      l.customerJob,
      l.serviceItem,
      l.payrollItem,
      formatDecimalHours(l.minutes),
      formatHoursMinutes(l.minutes),
      l.note ?? "",
    ]),
  ]);
}
