import { describe, expect, it } from "vitest";
import { calculateWeeklyOvertime, summarizeByWeek, type OvertimeInputEntry } from "./overtime";

const CENTRAL = "America/Chicago";
const PEI = "company-pei";
const BOOM = "company-boom";

/** A shift on a December 2026 day, Central time. Week of Dec 6 (Sun) – Dec 12 (Sat). */
function shift(
  id: string,
  day: number,
  startHour: number,
  hours: number,
  companyId = PEI,
  userId = "user-1",
  breakMinutes = 0,
): OvertimeInputEntry {
  const start = new Date(Date.UTC(2026, 11, day, startHour + 6)); // CST = UTC-6
  const end = new Date(start.getTime() + (hours * 60 + breakMinutes) * 60_000);
  return {
    id,
    userId,
    companyId,
    clockIn: start.toISOString(),
    clockOut: end.toISOString(),
    breakMinutes,
  };
}

const perEmployer = { mode: "per_employer" as const, timeZone: CENTRAL, weekStartsOn: 0 as const };
const combined = { ...perEmployer, mode: "combined" as const };

describe("calculateWeeklyOvertime", () => {
  it("has no overtime at exactly 40 hours", () => {
    const entries = [7, 8, 9, 10, 11].map((d) => shift(`e${d}`, d, 7, 8));
    const results = calculateWeeklyOvertime(entries, perEmployer);
    expect(results.every((r) => r.overtimeMinutes === 0)).toBe(true);
    expect(results.reduce((s, r) => s + r.regularMinutes, 0)).toBe(2400);
  });

  it("splits the shift that crosses 40 hours", () => {
    // Three 10-hour days = 30 hours; a 12-hour Thursday crosses 40: 10 regular + 2 overtime.
    const entries = [
      shift("mon", 7, 7, 10),
      shift("tue", 8, 7, 10),
      shift("wed", 9, 7, 10),
      shift("thu", 10, 7, 12),
    ];
    const results = calculateWeeklyOvertime(entries, perEmployer);
    const thu = results.find((r) => r.entryId === "thu")!;
    expect(thu.regularMinutes).toBe(600);
    expect(thu.overtimeMinutes).toBe(120);
  });

  it("does not use daily overtime (South Dakota follows federal weekly rule)", () => {
    const results = calculateWeeklyOvertime([shift("long", 7, 6, 14)], perEmployer);
    expect(results[0]).toMatchObject({ regularMinutes: 840, overtimeMinutes: 0 });
  });

  it("starts a new count each workweek", () => {
    const entries = [
      ...[6, 7, 8, 9, 10].map((d) => shift(`w1-${d}`, d, 7, 9)), // 45h in week of Dec 6
      shift("w2-mon", 14, 7, 9), // next week
    ];
    const results = calculateWeeklyOvertime(entries, perEmployer);
    expect(results.find((r) => r.entryId === "w1-10")!.overtimeMinutes).toBe(300);
    expect(results.find((r) => r.entryId === "w2-mon")).toMatchObject({
      workweekStart: "2026-12-13",
      overtimeMinutes: 0,
    });
  });

  it("puts a Saturday night shift in the week it started", () => {
    // Starts Sat Dec 12 at 8 PM, ends Sun Dec 13 at 2 AM: belongs to week of Dec 6.
    const results = calculateWeeklyOvertime([shift("sat-night", 12, 20, 6)], perEmployer);
    expect(results[0]!.workweekStart).toBe("2026-12-06");
  });

  it("is not affected by input order", () => {
    const entries = [shift("a", 7, 7, 12), shift("b", 8, 7, 12), shift("c", 9, 7, 12), shift("d", 10, 7, 12)];
    const forward = calculateWeeklyOvertime(entries, perEmployer);
    const backward = calculateWeeklyOvertime([...entries].reverse(), perEmployer);
    const byId = (rs: typeof forward) => Object.fromEntries(rs.map((r) => [r.entryId, r.overtimeMinutes]));
    expect(byId(backward)).toEqual(byId(forward));
    expect(byId(forward)).toEqual({ a: 0, b: 0, c: 0, d: 480 });
  });

  it("subtracts breaks before counting toward 40", () => {
    const entries = [7, 8, 9, 10, 11].map((d) => shift(`e${d}`, d, 7, 8, PEI, "user-1", 30));
    const results = calculateWeeklyOvertime(entries, perEmployer);
    expect(results.reduce((s, r) => s + r.workedMinutes, 0)).toBe(2400);
    expect(results.reduce((s, r) => s + r.overtimeMinutes, 0)).toBe(0);
  });

  it("ignores shifts that are still clocked in", () => {
    const open: OvertimeInputEntry = { ...shift("open", 7, 7, 8), clockOut: null };
    expect(calculateWeeklyOvertime([open], perEmployer)).toEqual([]);
  });

  describe("someone who works for both PEI and Boom", () => {
    // 30 hours for PEI Mon–Wed, then 20 hours for Boom Thu–Fri = 50 hours total.
    const entries = [
      shift("pei-mon", 7, 7, 10, PEI),
      shift("pei-tue", 8, 7, 10, PEI),
      shift("pei-wed", 9, 7, 10, PEI),
      shift("boom-thu", 10, 7, 10, BOOM),
      shift("boom-fri", 11, 7, 10, BOOM),
    ];

    it("per_employer: neither company reaches 40, so no overtime", () => {
      const results = calculateWeeklyOvertime(entries, perEmployer);
      expect(results.reduce((s, r) => s + r.overtimeMinutes, 0)).toBe(0);
    });

    it("combined: the hours past 40 are overtime, on the later (Boom) shifts", () => {
      const results = calculateWeeklyOvertime(entries, combined);
      expect(results.find((r) => r.entryId === "boom-thu")!.overtimeMinutes).toBe(0);
      expect(results.find((r) => r.entryId === "boom-fri")!.overtimeMinutes).toBe(600);

      const summary = summarizeByWeek(entries, results);
      expect(summary).toEqual([
        expect.objectContaining({ companyId: BOOM, regularMinutes: 600, overtimeMinutes: 600 }),
        expect.objectContaining({ companyId: PEI, regularMinutes: 1800, overtimeMinutes: 0 }),
      ]);
    });
  });
});
