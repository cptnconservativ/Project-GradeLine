import { describe, expect, it } from "vitest";
import { timesheetFlags, type FlagInputEntry } from "./timesheet";

const site = { latitude: 43.4812, longitude: -96.7894, radiusMeters: 400 };
const onSite = { latitude: 43.4815, longitude: -96.789 };
const farAway = { latitude: 43.5981, longitude: -96.7162 }; // ~14 km

const base: FlagInputEntry = {
  clockIn: "2026-12-01T13:00:00Z",
  clockOut: "2026-12-01T23:00:00Z",
  breakMinutes: 30,
  costCodeId: "cc-1",
  clockInLocation: onSite,
  clockOutLocation: onSite,
  site,
};

const kinds = (entry: FlagInputEntry, now?: Date) => timesheetFlags(entry, now).map((f) => f.flag);

describe("timesheetFlags", () => {
  it("has no flags for a normal on-site day", () => {
    expect(kinds(base)).toEqual([]);
  });

  it("flags punches made with no signal", () => {
    expect(timesheetFlags({ ...base, clockInOffline: true })).toEqual([
      { flag: "offline", message: "Clock-in made with no signal (time from the phone's clock)" },
    ]);
    expect(timesheetFlags({ ...base, clockInOffline: true, clockOutOffline: true })[0]!.message).toContain("Clock-in and clock-out");
  });

  it("marks shifts the office added, instead of GPS warnings", () => {
    expect(kinds({ ...base, enteredByOffice: true, clockInLocation: null, clockOutLocation: null })).toEqual(["office_entry"]);
    expect(kinds({ ...base, enteredByOffice: true, costCodeId: null })).toEqual(["no_cost_code", "office_entry"]);
  });

  it("flags a missing cost code", () => {
    expect(kinds({ ...base, costCodeId: null })).toEqual(["no_cost_code"]);
  });

  it("flags shifts over 12 worked hours", () => {
    expect(kinds({ ...base, clockOut: "2026-12-02T02:00:00Z", breakMinutes: 0 })).toEqual(["long_shift"]);
    // 13 hours minus a 60 minute break is exactly 12: not flagged.
    expect(kinds({ ...base, clockOut: "2026-12-02T02:00:00Z", breakMinutes: 60 })).toEqual([]);
  });

  it("flags someone who probably forgot to clock out", () => {
    const open = { ...base, clockOut: null, clockOutLocation: null };
    expect(kinds(open, new Date("2026-12-01T20:00:00Z"))).toEqual([]);
    expect(kinds(open, new Date("2026-12-02T04:00:00Z"))).toEqual(["still_open"]);
  });

  it("flags off-site punches with the distance", () => {
    const flags = timesheetFlags({ ...base, clockInLocation: farAway, clockOutLocation: farAway });
    expect(flags.map((f) => f.flag)).toEqual(["off_site_in", "off_site_out"]);
    expect(flags[0]?.message).toMatch(/Clocked in \d+(\.\d)? mi from the job/);
  });

  it("flags a missing GPS stamp, but not on Shop / Yard jobs", () => {
    expect(kinds({ ...base, clockInLocation: null })).toEqual(["no_location"]);
    expect(kinds({ ...base, clockInLocation: null, site: null, isOverheadJob: true })).toEqual([]);
  });

  it("doesn't flag location when the job has no map pin", () => {
    expect(kinds({ ...base, site: null, clockInLocation: farAway })).toEqual([]);
  });
});
