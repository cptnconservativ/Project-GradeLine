import { describe, expect, it } from "vitest";
import { calculateWeeklyOvertime } from "./overtime";
import { allocateOvertime, buildPayrollCsv, csvValue, planPayrollExport, type PayrollPlanEntry } from "./payroll-export";
import { buildQbdTimeIif } from "./quickbooks-desktop-iif";
import { workedMinutes } from "./time";

const TZ = "America/Chicago";
const OPTIONS = { timeZone: TZ, regularPayrollItem: "Hourly Rate", overtimePayrollItem: "Overtime Rate" };
const JOB = { id: "j1", label: "P-1 Test Job", qbCustomerJob: "Smith Homes:Lot 14", isOverhead: false };
const CODE = { id: "c1", label: "02-300 Excavation", qbServiceItem: "Excavation" };

/** Five 10-hour days (Mon 11/30 – Fri 12/4, 2026, 7 AM Central) for one person. */
function week(statuses: PayrollPlanEntry["status"][], overrides: Partial<PayrollPlanEntry> = {}): PayrollPlanEntry[] {
  const raw = statuses.map((status, i) => ({
    id: `e${i}`,
    userId: "u1",
    companyId: "pei",
    clockIn: new Date(Date.UTC(2026, 10, 30 + i, 13)).toISOString(),
    clockOut: new Date(Date.UTC(2026, 10, 30 + i, 23)).toISOString(),
    status,
  }));
  const ot = new Map(
    calculateWeeklyOvertime(raw, { mode: "per_employer", timeZone: TZ, weekStartsOn: 0 }).map((r) => [r.entryId, r]),
  );
  return raw.map((r) => ({
    id: r.id,
    userId: r.userId,
    employeeName: "Sam Operator",
    employmentId: "emp1",
    qbEmployeeName: "Sam Operator",
    clockIn: r.clockIn,
    clockOut: r.clockOut,
    status: r.status,
    workedMinutes: workedMinutes(r.clockIn, r.clockOut),
    overtimeMinutes: ot.get(r.id)!.overtimeMinutes,
    job: JOB,
    costCode: CODE,
    ...overrides,
  }));
}

describe("planPayrollExport", () => {
  it("exports a fully approved week with overtime on the last shift", () => {
    const plan = planPayrollExport(week(["approved", "approved", "approved", "approved", "approved"]), OPTIONS);
    expect(plan.canExport).toBe(true);
    expect(plan.people[0]).toMatchObject({ status: "ready", regularMinutes: 2400, overtimeMinutes: 600 });
    expect(plan.lines).toHaveLength(5); // Friday is all overtime: one line, not two
    expect(plan.lines[4]).toMatchObject({ date: "2026-12-04", payrollItem: "Overtime Rate", minutes: 600 });
    expect(plan.lines[0]).toMatchObject({ date: "2026-11-30", payrollItem: "Hourly Rate", employee: "Sam Operator", customerJob: "Smith Homes:Lot 14", serviceItem: "Excavation" });
    expect(plan.exportLines).toHaveLength(5);
  });

  it("holds back a person whose week isn't fully approved", () => {
    const plan = planPayrollExport(week(["approved", "submitted", "open"]), OPTIONS);
    expect(plan.canExport).toBe(false);
    expect(plan.people[0]).toMatchObject({ status: "not_ready", reason: "2 shifts waiting for approval, still clocked in" });
    expect(plan.lines).toHaveLength(0);
  });

  it("blocks the export when an employee or job has no QuickBooks name", () => {
    const plan = planPayrollExport(
      week(["approved"], { qbEmployeeName: null, job: { ...JOB, qbCustomerJob: null }, costCode: { ...CODE, qbServiceItem: null } }),
      OPTIONS,
    );
    expect(plan.canExport).toBe(false);
    expect(plan.missing.map((m) => [m.kind, m.blocking])).toEqual([
      ["employee", true],
      ["job", true],
      ["service_item", false],
    ]);
  });

  it("lets Shop / Yard time go out without a Customer:Job", () => {
    const plan = planPayrollExport(week(["approved"], { job: { ...JOB, qbCustomerJob: null, isOverhead: true } }), OPTIONS);
    expect(plan.canExport).toBe(true);
    expect(plan.lines[0]!.customerJob).toBe("");
  });

  it("gives a late-approved shift the overtime still owed for the week", () => {
    // Mon–Thu (40 h) went out last time with no overtime; Friday was approved later.
    const entries = week(["exported", "exported", "exported", "exported", "approved"]).map((e) =>
      e.status === "exported" ? { ...e, exportedRegularMinutes: 600, exportedOvertimeMinutes: 0 } : e,
    );
    const plan = planPayrollExport(entries, OPTIONS);
    expect(plan.people[0]).toMatchObject({ status: "ready", regularMinutes: 0, overtimeMinutes: 600 });
    expect(plan.exportLines).toEqual([{ entry_id: "e4", regular_minutes: 0, overtime_minutes: 600 }]);
  });

  it("moves overtime onto a late shift that falls earlier in the week", () => {
    // Tue–Fri (40 h) already sent as regular time. Monday was approved late:
    // the week now has 50 hours, so Monday's 10 hours are all overtime.
    const entries = week(["approved", "exported", "exported", "exported", "exported"]).map((e) =>
      e.status === "exported" ? { ...e, exportedRegularMinutes: 600, exportedOvertimeMinutes: 0 } : e,
    );
    const plan = planPayrollExport(entries, OPTIONS);
    expect(plan.exportLines).toEqual([{ entry_id: "e0", regular_minutes: 0, overtime_minutes: 600 }]);
  });

  it("shows people with everything already exported as done", () => {
    const entries = week(["exported"]).map((e) => ({ ...e, exportedRegularMinutes: 600, exportedOvertimeMinutes: 0 }));
    const plan = planPayrollExport(entries, OPTIONS);
    expect(plan.people[0]!.status).toBe("exported");
    expect(plan.canExport).toBe(false);
  });

  it("feeds the IIF builder", () => {
    const plan = planPayrollExport(week(["approved", "approved", "approved", "approved", "approved"]), OPTIONS);
    const iif = buildQbdTimeIif(plan.lines, { companyName: "Professional Excavating, Inc." });
    expect(iif.split("\r\n").filter((l) => l.startsWith("TIMEACT"))).toHaveLength(5);
    expect(iif).toContain("Overtime Rate\t10:00");
  });
});

describe("allocateOvertime", () => {
  it("puts overtime on the latest shifts first", () => {
    const r = allocateOvertime(
      [
        { id: "a", clockIn: "2026-12-01T13:00:00Z", workedMinutes: 480 },
        { id: "b", clockIn: "2026-12-02T13:00:00Z", workedMinutes: 300 },
      ],
      420,
    );
    expect(r.get("b")).toEqual({ regularMinutes: 0, overtimeMinutes: 300 });
    expect(r.get("a")).toEqual({ regularMinutes: 360, overtimeMinutes: 120 });
  });

  it("never goes negative", () => {
    expect(allocateOvertime([{ id: "a", clockIn: "x", workedMinutes: 60 }], -30).get("a")).toEqual({ regularMinutes: 60, overtimeMinutes: 0 });
  });
});

describe("payroll CSV", () => {
  it("quotes commas and blocks spreadsheet formulas", () => {
    expect(csvValue("Jones, Alex")).toBe('"Jones, Alex"');
    expect(csvValue('say "hi"')).toBe('"say ""hi"""');
    expect(csvValue("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvValue(-3)).toBe("-3");
  });

  it("writes one row per line with decimal and h:mm hours", () => {
    const csv = buildPayrollCsv([
      { date: "2026-12-01", customerJob: "Jones, Alex and Morgan:Jones Residence", employee: "Casey Carpenter", serviceItem: "Framing", payrollItem: "Hourly Rate", minutes: 495 },
    ]);
    const rows = csv.trim().split("\r\n");
    expect(rows[0]).toBe("Date,Employee,Customer:Job,Service item,Payroll item,Hours,Hours (h:mm),Note");
    expect(rows[1]).toBe('2026-12-01,Casey Carpenter,"Jones, Alex and Morgan:Jones Residence",Framing,Hourly Rate,8.25,8:15,');
  });
});
