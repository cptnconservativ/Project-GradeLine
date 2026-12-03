import { describe, expect, it } from "vitest";
import { calculateWeeklyOvertime } from "./overtime";
import { buildQbdTimeIif, payrollLinesFromEntries } from "./quickbooks-desktop-iif";

describe("buildQbdTimeIif", () => {
  it("writes tab-separated header and time rows with Windows line endings", () => {
    const iif = buildQbdTimeIif(
      [
        {
          date: "2026-12-07",
          customerJob: "Smith Homes:Lot 14 Prairie View",
          employee: "Sam Field",
          serviceItem: "Excavation",
          payrollItem: "Hourly Rate",
          minutes: 495,
          note: "Basement dig\tand backfill",
          billable: true,
        },
      ],
      { companyName: "Professional Excavating, Inc." },
    );

    const rows = iif.split("\r\n");
    expect(rows[0]!.startsWith("!TIMERHDR\t")).toBe(true);
    expect(rows[1]).toContain("Professional Excavating, Inc.");
    expect(rows[2]!.startsWith("!TIMEACT\t")).toBe(true);
    expect(rows[3]!.split("\t")).toEqual([
      "TIMEACT",
      "12/07/2026",
      "Smith Homes:Lot 14 Prairie View",
      "Sam Field",
      "Excavation",
      "Hourly Rate",
      "8:15",
      "",
      "Basement dig and backfill",
      "Y",
      "1",
    ]);
    expect(iif.endsWith("\r\n")).toBe(true);
  });

  it("skips zero-minute lines", () => {
    const iif = buildQbdTimeIif(
      [
        {
          date: "2026-12-07",
          customerJob: "A",
          employee: "B",
          serviceItem: "C",
          payrollItem: "D",
          minutes: 0,
        },
      ],
      { companyName: "X" },
    );
    expect(iif.split("\r\n").filter(Boolean)).toHaveLength(3);
  });
});

describe("payrollLinesFromEntries", () => {
  it("splits a shift into regular and overtime lines", () => {
    const tz = "America/Chicago";
    const days = [7, 8, 9, 10];
    const entries = days.map((d) => ({
      id: `e${d}`,
      userId: "u1",
      companyId: "pei",
      clockIn: new Date(Date.UTC(2026, 11, d, 13)).toISOString(), // 7 AM Central
      clockOut: new Date(Date.UTC(2026, 11, d, 25)).toISOString(), // 12 hours later
    }));
    const overtime = calculateWeeklyOvertime(entries, { mode: "per_employer", timeZone: tz, weekStartsOn: 0 });

    const lines = payrollLinesFromEntries(
      entries.map((e) => ({
        id: e.id,
        clockIn: e.clockIn,
        customerJob: "Boom Construction:Warehouse 3",
        employee: "Sam Field",
        serviceItem: "Site Prep",
      })),
      overtime,
      { regular: "Hourly Rate", overtime: "Overtime Rate" },
      tz,
    );

    const thursday = lines.filter((l) => l.date === "2026-12-10");
    expect(thursday).toEqual([
      expect.objectContaining({ payrollItem: "Hourly Rate", minutes: 240 }),
      expect.objectContaining({ payrollItem: "Overtime Rate", minutes: 480 }),
    ]);
    expect(lines.reduce((s, l) => s + l.minutes, 0)).toBe(48 * 60);
  });
});
