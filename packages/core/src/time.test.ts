import { describe, expect, it } from "vitest";
import {
  addDays,
  formatDecimalHours,
  formatHoursMinutes,
  utcToZonedTime,
  zonedTimeToUtc,
  localDate,
  weekdayOf,
  workedMinutes,
  workweekStart,
} from "./time";

describe("localDate", () => {
  it("uses the company time zone, not UTC", () => {
    // 11:30 PM Central on Dec 7 is already Dec 8 in UTC.
    expect(localDate("2026-12-08T05:30:00Z", "America/Chicago")).toBe("2026-12-07");
    // The same instant is still Dec 7 in Mountain time (west river SD).
    expect(localDate("2026-12-08T05:30:00Z", "America/Denver")).toBe("2026-12-07");
    expect(localDate("2026-12-08T07:30:00Z", "America/Denver")).toBe("2026-12-08");
  });

  it("rejects invalid dates", () => {
    expect(() => localDate("not a date", "America/Chicago")).toThrow();
  });
});

describe("workweekStart", () => {
  it("finds the Sunday that starts the week", () => {
    expect(weekdayOf("2026-12-06")).toBe(0);
    expect(workweekStart("2026-12-06", 0)).toBe("2026-12-06");
    expect(workweekStart("2026-12-12", 0)).toBe("2026-12-06");
    expect(workweekStart("2026-12-13", 0)).toBe("2026-12-13");
  });

  it("supports a Monday workweek", () => {
    expect(workweekStart("2026-12-06", 1)).toBe("2026-11-30");
    expect(workweekStart("2026-12-07", 1)).toBe("2026-12-07");
  });

  it("crosses month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(workweekStart("2027-01-01", 0)).toBe("2026-12-27");
  });
});

describe("workedMinutes", () => {
  it("subtracts the unpaid break", () => {
    expect(workedMinutes("2026-12-07T13:00:00Z", "2026-12-07T23:30:00Z", 30)).toBe(600);
  });

  it("handles shifts that cross midnight", () => {
    expect(workedMinutes("2026-12-07T22:00:00-06:00", "2026-12-08T02:00:00-06:00")).toBe(240);
  });

  it("rejects clock out before clock in, and oversized breaks", () => {
    expect(() => workedMinutes("2026-12-07T15:00:00Z", "2026-12-07T14:00:00Z")).toThrow();
    expect(() => workedMinutes("2026-12-07T14:00:00Z", "2026-12-07T15:00:00Z", 90)).toThrow();
    expect(() => workedMinutes("2026-12-07T14:00:00Z", "2026-12-07T15:00:00Z", -5)).toThrow();
  });
});

describe("formatting", () => {
  it("formats hours", () => {
    expect(formatHoursMinutes(495)).toBe("8:15");
    expect(formatHoursMinutes(5)).toBe("0:05");
    expect(formatDecimalHours(495)).toBe("8.25");
  });
});

describe("zonedTimeToUtc / utcToZonedTime", () => {
  it("converts Central standard time (winter, UTC-6)", () => {
    expect(zonedTimeToUtc("2026-12-01T07:00", "America/Chicago")).toBe("2026-12-01T13:00:00.000Z");
  });

  it("converts Central daylight time (summer, UTC-5)", () => {
    expect(zonedTimeToUtc("2026-07-01T07:00", "America/Chicago")).toBe("2026-07-01T12:00:00.000Z");
  });

  it("converts Mountain time (west river)", () => {
    expect(zonedTimeToUtc("2026-12-01T07:00", "America/Denver")).toBe("2026-12-01T14:00:00.000Z");
  });

  it("round-trips", () => {
    const utc = "2026-03-09T01:30:00.000Z";
    expect(zonedTimeToUtc(utcToZonedTime(utc, "America/Chicago"), "America/Chicago")).toBe(utc);
    expect(utcToZonedTime("2026-12-01T13:00:00Z", "America/Chicago")).toBe("2026-12-01T07:00");
  });

  it("rejects bad input", () => {
    expect(() => zonedTimeToUtc("12/01/2026 7:00", "America/Chicago")).toThrow();
  });
});
