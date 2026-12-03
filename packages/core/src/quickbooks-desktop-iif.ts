/**
 * QuickBooks Desktop time import file (IIF), DRAFT.
 *
 * ⚠️ NOT YET VERIFIED AGAINST A REAL COMPANY FILE. This is the starting point
 * for the "QB Desktop time import" test in docs/first-steps.md, Step 6. Import
 * only into a COPY of a company file until that test passes. Known questions
 * to confirm during the test:
 *   - QuickBooks may require COMPANYCREATETIME to match the company file's
 *     creation time for timer imports.
 *   - Exact names must match QuickBooks lists (Customer:Job, employee, service
 *     item, payroll item), or the import creates new list entries or fails.
 *
 * QuickBooks Desktop does not calculate overtime from timesheets, so regular
 * and overtime hours are sent as separate lines with different payroll items.
 * Use `payrollLinesFromEntries` to split shifts with the overtime results.
 */

import { formatHoursMinutes, localDate } from "./time";
import type { OvertimeResult } from "./overtime";

export interface QbdTimeLine {
  /** "YYYY-MM-DD" (local work date). */
  date: string;
  /** Full QuickBooks name, e.g. "Smith Homes:Lot 14 Prairie View". */
  customerJob: string;
  /** Employee name exactly as in QuickBooks. */
  employee: string;
  /** Service item (cost code) exactly as in QuickBooks. */
  serviceItem: string;
  /** Payroll item exactly as in QuickBooks, e.g. "Hourly Rate" or "Overtime Rate". */
  payrollItem: string;
  minutes: number;
  note?: string;
  billable?: boolean;
}

export interface QbdIifOptions {
  companyName: string;
  /** Company file creation time (seconds since 1970). Confirm in the Step 6 test. */
  companyCreateTime?: number;
}

/** IIF is tab-separated; tabs and line breaks inside a value would break the file. */
function clean(value: string): string {
  return value.replace(/[\t\r\n]+/g, " ").trim();
}

function toUsDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  if (!y || !m || !d) throw new Error(`Invalid date: ${isoDate}`);
  return `${m}/${d}/${y}`;
}

export function buildQbdTimeIif(lines: QbdTimeLine[], options: QbdIifOptions): string {
  const rows: string[][] = [
    ["!TIMERHDR", "VER", "REL", "COMPANYNAME", "IMPORTEDBEFORE", "FROMTIMER", "COMPANYCREATETIME"],
    ["TIMERHDR", "8", "0", clean(options.companyName), "N", "Y", String(options.companyCreateTime ?? 0)],
    [
      "!TIMEACT",
      "DATE",
      "JOB",
      "EMP",
      "ITEM",
      "PITEM",
      "DURATION",
      "PROJ",
      "NOTE",
      "XFERTOPAYROLL",
      "BILLINGSTATUS",
    ],
  ];

  for (const line of lines) {
    if (line.minutes <= 0) continue;
    rows.push([
      "TIMEACT",
      toUsDate(line.date),
      clean(line.customerJob),
      clean(line.employee),
      clean(line.serviceItem),
      clean(line.payrollItem),
      formatHoursMinutes(line.minutes),
      "",
      clean(line.note ?? ""),
      "Y",
      line.billable ? "1" : "0",
    ]);
  }

  // QuickBooks expects Windows line endings.
  return rows.map((r) => r.join("\t")).join("\r\n") + "\r\n";
}

export interface PayrollExportEntry {
  id: string;
  clockIn: string;
  customerJob: string;
  employee: string;
  serviceItem: string;
  note?: string;
  billable?: boolean;
}

export interface PayrollItemNames {
  regular: string;
  overtime: string;
}

/** Turns approved shifts plus their overtime results into QuickBooks time lines (regular and overtime split). */
export function payrollLinesFromEntries(
  entries: PayrollExportEntry[],
  overtime: OvertimeResult[],
  payrollItems: PayrollItemNames,
  timeZone: string,
): QbdTimeLine[] {
  const otById = new Map(overtime.map((r) => [r.entryId, r]));
  const lines: QbdTimeLine[] = [];

  for (const e of entries) {
    const ot = otById.get(e.id);
    if (!ot) {
      throw new Error(`No overtime result for entry ${e.id}; is it clocked out?`);
    }
    const base = {
      date: localDate(e.clockIn, timeZone),
      customerJob: e.customerJob,
      employee: e.employee,
      serviceItem: e.serviceItem,
      note: e.note,
      billable: e.billable,
    };
    if (ot.regularMinutes > 0) {
      lines.push({ ...base, payrollItem: payrollItems.regular, minutes: ot.regularMinutes });
    }
    if (ot.overtimeMinutes > 0) {
      lines.push({ ...base, payrollItem: payrollItems.overtime, minutes: ot.overtimeMinutes });
    }
  }

  return lines;
}
